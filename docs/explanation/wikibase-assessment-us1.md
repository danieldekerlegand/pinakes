# Wikibase assessment — US-1

> **Status:** Current · **Updated:** 2026-08-17 · **Owner:** pinakes

> **Run date:** 2026-08-17 · **Command:** `./infra/measure-wikibase.sh`
> **Scope:** cold local Docker deployment, one write/read smoke path, and updater backlog.

## Result

The deployment is a reproducible four-service stack under
[`infra/wikibase-compose.yml`](../../infra/wikibase-compose.yml). It is intentionally an
assessment deployment, not a production sizing claim. The measured run below is the
baseline for US-2 and the go/fallback decision in US-3.

| Measurement | Observed value |
|---|---:|
| Cold start (`compose up --build` to QLever running, fresh volumes) | **6.658 s** |
| Repeat start with images/volumes present | **3.043 s** |
| Write → MediaWiki API read | **0.058 s** |
| Write → QLever SPARQL visibility | **2.079 s** |
| Updater stopped write → API read | **0.058 s** |
| Updater restart → QLever visibility | **0.022 s** |
| Steady-state memory (`docker stats --no-stream`) | db **170.6 MiB**; Wikibase **268 MiB**; QLever **36.55 MiB**; updater **17.32 MiB** |
| Persistent disk (image + service volume) | db **102.6 MB + 189.6 MB**; Wikibase **612.7 MB + 6.6 kB**; QLever **218.8 MB + 60.1 kB**; updater **43.1 MB + 12 B** |

The first cold-start sample was taken after the image pull and initial volume creation; the
repeat sample demonstrates the warm local path. The write sample created `Q5`; the backlog
sample stopped the updater, created `Q6`, confirmed the MediaWiki read, restarted the
updater, and observed Q6 through SPARQL. Persistent disk is split into Docker image bytes
and the service-specific named-volume usage reported by `docker system df -v`; unrelated
Docker volumes and build cache are excluded.

On Apple Silicon, Wikibase Suite 7.1.0 has an amd64-only manifest, so Compose declares
`platform: linux/amd64` and Docker Desktop runs that one service under emulation. MariaDB,
QLever, and the updater remain native arm64 on this workstation. That is an observed
operational cost, not hidden behind a portability claim.

## Query-service choice and pipeline

This is the **QLever-era** path, not the Blazegraph-era WDQS image:

1. MediaWiki/Wikibase stores the write in MariaDB and emits a RecentChanges row.
2. `updater` polls the local MediaWiki API, resumes from `/state/recentchanges.json`, fetches
   the complete entity, and sends an idempotent `DELETE WHERE` + `INSERT DATA` update to QLever.
3. QLever serves SPARQL and persists update files with `--persist-updates`.
4. If the updater is stopped, new writes remain in MariaDB/RecentChanges. Restarting it
   consumes the backlog from its checkpoint. If QLever's persisted index diverges from
   MariaDB, rebuild QLever from a fresh RDF export; do not repair it in place.

The implementation is intentionally small and local-only. It proves the operational
boundary needed by pinakes (API write, statement projection, updater lag, restart backlog)
without claiming to be Wikimedia's production RDF mutation consumer.

## Evidence and upgrade path

- [QLever v0.5.48 release](https://github.com/ad-freiburg/QLever/releases/tag/v0.5.48)
- [QLever update protocol](https://docs.qlever.dev/update/)
- [QLever index rebuild guidance](https://docs.qlever.dev/rebuild-index/)
- [Wikimedia QLever migration development infrastructure](https://wikitech.wikimedia.org/wiki/Wikidata_Query_Service/Migration/Development_Infrastructure)
- [Wikimedia backend replacement recommendation](https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/WDQS_backend_update/Backend_Replacement)
- [Legacy full-graph endpoint decommission record](https://phabricator.wikimedia.org/T411410)

The legacy Blazegraph full-graph endpoint was announced for sunset in December 2025 and
was no longer an acceptable base for this assessment. QLever is the selected query engine
for the local path. An upgrade changes the QLever commit digest only after rerunning the
cold-start, API/SPARQL lag, memory, disk, and updater-backlog measurements; a QLever
upgrade that changes its update or export behavior also requires a new US-2 comparison.
