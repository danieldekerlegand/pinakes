#!/usr/bin/env bash
# The US-3 proof, end to end, from a cold checkout:
#
#   ./infra/measure-wikibase-us3.sh
#
# Bootstraps the property ontology `contracts/wikibase-mapping.json` declares onto a
# FRESH instance, proves the bootstrap is reproducible and idempotent, instantiates the
# deliberately hard slice, and queries every case back through the committed `.rq`
# fixtures. Results land in the gitignored build/wikibase-us3/*.json, which
# docs/explanation/wikibase-property-ontology-us3.md reports.
#
# The reproducibility claim is checked twice, deliberately. `--self-test` proves it
# offline against three independent in-memory instances (and is what the merge gate runs,
# through scripts/wikibase-bootstrap.test.ts, since the gate has no Docker); the two live
# bootstraps below prove the same thing against real MediaWiki, whose label uniqueness,
# id minting and description limits the in-memory stand-in only models.
#
# Prerequisites: docker, uv, node. The canonical export is built if it is missing.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f infra/wikibase-compose.yml)
out=build/wikibase-us3
python_run=(uv run --all-packages python)
mkdir -p "$out"

if [ ! -d build/corpus/nodes ]; then
  echo "building the canonical export"
  npx tsx scripts/export-for-engine.ts
fi

wait_healthy() {
  until "${compose[@]}" ps --format '{{.Service}}={{.Health}}' | grep -q 'wikibase=healthy'; do sleep 5; done
}

echo "── the bootstrap is reproducible offline ──"
"${python_run[@]}" infra/wikibase-bootstrap-ontology.py --self-test > "$out/bootstrap-self-test.json"
python3 -c "
import json
v = json.load(open('$out/bootstrap-self-test.json'))
print(f\"  two empty instances equivalent: {v['equivalent']} ({v['plan']['properties']} properties, {v['plan']['items']} class items)\")
print(f\"  two fresh instances reach the same ids: {v['identicalIdsFreshPair']}\")
print(f\"  an instance that already minted entities does not: {v['identicalIdsOffsetPair']} (equivalence is defined on the shape, never the ids)\")
print(f\"  offline fingerprint: {v['plan']['fingerprint']}\")
print(f\"  warm re-run created: {v['warmRerun']['created']}\")
"

echo "── first empty instance ──"
"${compose[@]}" down -v >/dev/null 2>&1 || true
"${compose[@]}" up -d --build >/dev/null
wait_healthy
"${python_run[@]}" infra/wikibase-bootstrap-ontology.py --out "$out/ontology-first.json"

echo "── second empty instance ──"
"${compose[@]}" down -v >/dev/null 2>&1 || true
"${compose[@]}" up -d --build >/dev/null
wait_healthy
"${python_run[@]}" infra/wikibase-bootstrap-ontology.py --out "$out/ontology.json"

echo "── the two live bootstraps agree ──"
python3 - "$out/ontology-first.json" "$out/ontology.json" > "$out/bootstrap-equivalence.json" <<'PY'
import json, sys
first, second = (json.load(open(path)) for path in sys.argv[1:3])
verdict = {
    "fingerprint": first["fingerprint"],
    "equivalent": first["fingerprint"] == second["fingerprint"],
    "matchesContract": first["fingerprint"] == first["plannedFingerprint"],
    "identicalIds": first["properties"] == second["properties"] and first["items"] == second["items"],
    "properties": len(second["properties"]),
    "items": len(second["items"]),
}
print(json.dumps(verdict, indent=2))
if not (verdict["equivalent"] and verdict["matchesContract"]):
    raise SystemExit("the two bootstraps disagree, or the instance does not hold what the contract declares")
PY
cat "$out/bootstrap-equivalence.json"

echo "── the bootstrap is idempotent on a warm instance ──"
"${python_run[@]}" infra/wikibase-bootstrap-ontology.py --out "$out/ontology-rerun.json"
python3 - "$out/ontology.json" "$out/ontology-rerun.json" <<'PY'
import json, sys
warm, rerun = (json.load(open(path)) for path in sys.argv[1:3])
assert rerun["created"] == {"properties": 0, "items": 0}, rerun["created"]
assert rerun["properties"] == warm["properties"] and rerun["items"] == warm["items"]
print(f"  re-run created {rerun['created']} and returned the same ids")
PY

echo "── instantiate the hard slice and query it back ──"
"${python_run[@]}" infra/wikibase-hard-slice.py --timeout "${PROJECTION_TIMEOUT:-300}"

echo
echo "── summary ──"
"${python_run[@]}" - <<'PY'
import json
from pathlib import Path
out = Path("build/wikibase-us3")
slice_report = json.loads((out / "hard-slice.json").read_text())
print(f"ontology fingerprint : {slice_report['ontologyFingerprint']}")
print(f"projection           : {slice_report['projection']}")
print(f"entities / statements: {len(slice_report['loaded']['entities'])} / {slice_report['loaded']['statements']}")
for case in slice_report["cases"]:
    print(f"{'PASS' if case['passed'] else 'FAIL'}  {case['case']}")
print("hard slice:", "PASS" if slice_report["passed"] else "FAIL")
PY
