#!/usr/bin/env bash
# The US-2 measurement, end to end, from a cold checkout:
#
#   ./infra/measure-wikibase-us2.sh
#
# Stands the four-service stack up on fresh volumes, loads a representative corpus
# slice, and measures import throughput, updater projection lag, read latency against
# QLever / Neo4j / DuckDB, and the statement/qualifier/reference/rank model on a case
# the TSV schema handles badly. Everything lands in build/wikibase-us2/*.json, which
# is what docs/explanation/wikibase-assessment-us2.md reports.
#
# Reads are benchmarked TWICE — once against the index the updater built incrementally
# and once after rebuilding it from a bulk RDF export — because the two differ by
# almost an order of magnitude on the join-heavy query and a decision taken on either
# number alone would be taken on half the evidence.
#
# Prerequisites: docker, a populated Neo4j (`npm run graph:up`) for the comparison,
# and the canonical export at build/corpus.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f infra/wikibase-compose.yml)
out=build/wikibase-us2
python_run=(uv run --all-packages python)
mkdir -p "$out"

if [ ! -d build/corpus/nodes ]; then
  echo "building the canonical export"
  npx tsx scripts/export-for-engine.ts
fi

echo "── cold start ──"
"${compose[@]}" down -v >/dev/null 2>&1 || true
start_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
"${compose[@]}" up -d --build >/dev/null
until "${compose[@]}" ps --format '{{.Service}}={{.Health}}' | grep -q 'wikibase=healthy'; do sleep 5; done
cold_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
python3 - "$start_ns" "$cold_ns" > "$out/cold-start.json" <<'PY'
import json, sys
print(json.dumps({"cold_start_seconds": round((int(sys.argv[2]) - int(sys.argv[1])) / 1_000_000_000, 3)}, indent=2))
PY
cat "$out/cold-start.json"

echo "── load the corpus slice ──"
"${python_run[@]}" infra/wikibase-load-slice.py --workers "${LOAD_WORKERS:-4}"

echo "── wait for the updater to project it ──"
"${python_run[@]}" infra/wikibase-wait-drain.py --label "bulk-import"

echo "── statement / qualifier / reference / rank model ──"
"${python_run[@]}" infra/wikibase-statement-model.py
"${python_run[@]}" infra/wikibase-wait-drain.py --label "statement-model" --out "$out/updater-drain-statements.json"

echo "── reads against the incrementally built index ──"
"${python_run[@]}" infra/wikibase-benchmark-reads.py --repeats "${BENCH_REPEATS:-5}"
cp "$out/read-benchmarks.json" "$out/read-benchmarks-delta.json"

echo "── rebuild the index from a bulk RDF export ──"
./infra/wikibase-rebuild-qlever.sh

echo "── reads against the rebuilt index ──"
"${python_run[@]}" infra/wikibase-benchmark-reads.py --repeats "${BENCH_REPEATS:-5}"
cp "$out/read-benchmarks.json" "$out/read-benchmarks-rebuilt.json"

echo "── footprint after load ──"
docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' \
  $("${compose[@]}" ps -q db wikibase qlever updater) | tee "$out/footprint.txt"
docker system df -v | sed -n '/Local Volumes space usage:/,/Build cache/p' \
  | grep -E 'pinakes-wikibase|VOLUME NAME' | tee -a "$out/footprint.txt"

echo
echo "── summary ──"
"${python_run[@]}" - <<'PY'
import json
from pathlib import Path
out = Path("build/wikibase-us2")
def load(name):
    path = out / name
    return json.loads(path.read_text()) if path.exists() else {}
load_metrics, drain, rebuild = load("load-metrics.json"), load("updater-drain.json"), load("rebuild-metrics.json")
model = load("statement-model.json")
print(f"import          {load_metrics.get('nodes')} items + {load_metrics.get('edges')} edges, "
      f"{load_metrics.get('statements')} statements in {load_metrics.get('wall_clock_seconds')}s "
      f"({load_metrics.get('items_per_second')} items/s, {load_metrics.get('statements_per_second')} statements/s)")
print(f"updater drain   {drain.get('changes_drained')} changes in {drain.get('drain_seconds')}s "
      f"({drain.get('changes_per_second')} changes/s, {drain.get('triples_per_second')} triples/s)")
print(f"rebuild         {rebuild.get('exported_triples')} triples in {rebuild.get('total_seconds')}s "
      f"(export {rebuild.get('export_seconds')}s + index {rebuild.get('rebuild_seconds')}s)")
print(f"statement model {model.get('distinct_claims_in_full_model')} competing claims retained, "
      f"{len(model.get('truthy_answers', []))} truthy answer")
for question, engines in load("read-benchmarks-rebuilt.json").get("results", {}).items():
    timings = "  ".join(f"{engine}={value['median_ms']}ms" for engine, value in engines.items())
    print(f"read {question:24} {timings}")
PY
