#!/usr/bin/env bash
# Rebuild the QLever index from an RDF dump of the live store, and time it.
#
# QLever applies SPARQL UPDATE as a delta layer over an immutable index, so a store
# built entirely by the updater answers queries against index + N deltas. Its own
# documentation names a full rebuild as the remedy. US-2 measures whether that remedy
# is worth what it costs, so `infra/wikibase-benchmark-reads.py` can be run either side
# of this script and the two numbers compared.
#
# The updater keeps its RecentChanges checkpoint across the rebuild: the dump is taken
# from the same triples the checkpoint describes, so nothing has to be replayed.
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f infra/wikibase-compose.yml)
out=build/wikibase-us2
dump="$out/store.nt"
endpoint="http://localhost:7019?access-token=pinakes-local"

mkdir -p "$out"
# Exported from WIKIBASE, not from QLever: a rebuild exists to recover from a query
# service that has diverged, and dumping the diverged store would just re-enshrine it.
echo "exporting Wikibase to $dump"
dump_start=$(python3 -c 'import time; print(time.monotonic())')
python3 infra/wikibase-export-rdf.py --out "$dump" >/dev/null
dump_end=$(python3 -c 'import time; print(time.monotonic())')
triples=$(wc -l < "$dump" | tr -d ' ')
echo "exported $triples triples"

echo "rebuilding the index"
rebuild_start=$(python3 -c 'import time; print(time.monotonic())')
"${compose[@]}" rm -sf qlever >/dev/null
docker volume rm pinakes-wikibase_qlever-index >/dev/null
QLEVER_SEED="$PWD/$dump" "${compose[@]}" up -d qlever >/dev/null
count_triples() {
  curl --silent --fail -H 'Content-Type: application/sparql-query' \
    -H 'Accept: application/sparql-results+json' \
    --data 'SELECT (COUNT(*) AS ?c) WHERE { ?s ?p ?o }' "$endpoint" 2>/dev/null \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["results"]["bindings"][0]["c"]["value"])' 2>/dev/null || echo 0
}
# Wait for the REBUILT count, not merely for the port to answer: an index built from a
# missing seed serves an empty store instantly, which would otherwise read as a very
# fast rebuild and a very fast benchmark.
until [ "$(count_triples)" -ge "$triples" ]; do sleep 2; done
rebuild_end=$(python3 -c 'import time; print(time.monotonic())')

after=$(count_triples)
if [ "$after" -lt "$triples" ]; then
  echo "error: rebuilt index holds $after triples, dump had $triples" >&2
  exit 1
fi

python3 - "$dump_start" "$dump_end" "$rebuild_start" "$rebuild_end" "$triples" "$after" > "$out/rebuild-metrics.json" <<'PY'
import json, sys
dump_start, dump_end, rebuild_start, rebuild_end = (float(value) for value in sys.argv[1:5])
print(json.dumps({
    "exported_triples": int(sys.argv[5]),
    "triples_after_rebuild": int(sys.argv[6]),
    "export_seconds": round(dump_end - dump_start, 3),
    "rebuild_seconds": round(rebuild_end - rebuild_start, 3),
    "total_seconds": round(rebuild_end - dump_start, 3),
}, indent=2))
PY
cat "$out/rebuild-metrics.json"
