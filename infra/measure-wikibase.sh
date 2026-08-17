#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f infra/wikibase-compose.yml)
start_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
"${compose[@]}" up -d --build
until "${compose[@]}" ps --status running --services | awk '$1 == "qlever" { found = 1 } END { exit !found }'; do sleep 2; done
cold_ns=$(python3 -c 'import time; print(time.monotonic_ns())')
printf 'cold_start_seconds=%s\n' "$(python3 - "$start_ns" "$cold_ns" <<'PY'
import sys
print(f'{(int(sys.argv[2])-int(sys.argv[1]))/1_000_000_000:.3f}')
PY
)"

printf 'steady_state_stats:\n'
docker stats --no-stream --format '{{.Name}} memory={{.MemUsage}} cpu={{.CPUPerc}}' $("${compose[@]}" ps -q db wikibase qlever updater)
printf 'disk_stats:\n'
"${compose[@]}" ps -q | xargs docker inspect --format '{{.Name}} mounts={{range .Mounts}}{{.Name}}:{{.Destination}} {{end}}'
docker system df -v | sed -n '/Local Volumes space usage:/,/Build cache usage:/p'

first=$(python3 infra/wikibase-smoke.py --label "Pinakes US-1 measured write")
printf 'write_measurement=%s\n' "$first"

"${compose[@]}" stop updater >/dev/null
backlog=$(python3 infra/wikibase-smoke.py --label "Pinakes US-1 updater backlog" --api-only)
printf 'stopped_updater_write=%s\n' "$backlog"
"${compose[@]}" start updater >/dev/null
backlog_id=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["entity"])' "$backlog")
printf 'restart_measurement=%s\n' "$(python3 infra/wikibase-smoke.py --wait-id "$backlog_id")"
