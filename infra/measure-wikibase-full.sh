#!/usr/bin/env bash
# Execute and measure the complete canonical export on the local Wikibase stack.
#
# The stack must already be running (use ./infra/measure-wikibase.sh for a fresh
# deployment). This command does not remove volumes: a stopped run can be resumed
# by rerunning the loader with its output directory and the updater checkpoint intact.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f infra/wikibase-compose.yml)
out="${WIKIBASE_FULL_OUT:-build/wikibase-full}"
python_run=(uv run --all-packages python)
mkdir -p "$out"

if [ ! -d build/corpus/nodes ]; then
  echo "building the canonical export"
  npx tsx scripts/export-for-engine.ts
fi

if ! "${compose[@]}" ps --format '{{.Service}}={{.Health}}' | grep -q 'wikibase=healthy'; then
  echo "Wikibase is not healthy; start infra/wikibase-compose.yml first" >&2
  exit 1
fi

start_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
"${python_run[@]}" infra/wikibase-load-slice.py --full --corpus build/corpus --out "$out" --workers "${LOAD_WORKERS:-4}"
end_ns=$(python3 -c 'import time; print(time.monotonic_ns())')

python3 - "$out/load-metrics.json" "$start_ns" "$end_ns" <<'PY'
import json, sys
path, start, end = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
metrics = json.loads(open(path).read())
metrics["wall_clock_including_process_seconds"] = round((end - start) / 1_000_000_000, 3)
open(path, "w").write(json.dumps(metrics, indent=2) + "\n")
PY

"${python_run[@]}" infra/wikibase-wait-drain.py --label full-corpus --out "$out/updater-drain.json"
"${python_run[@]}" infra/wikibase-export-rdf.py --out "$out/store.nt"

docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' \
  $("${compose[@]}" ps -q db wikibase qlever updater) | tee "$out/footprint.txt"
docker system df -v | sed -n '/Local Volumes space usage:/,/Build cache/p' \
  | grep -E 'pinakes-wikibase|VOLUME NAME' | tee -a "$out/footprint.txt"

echo "full-corpus measurements written to $out"
