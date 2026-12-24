# `infra/` — deployment and local-orchestration config

Part of the target repo skeleton from
[`docs/archive/UNIFIED-PROJECT-PLAN.md` §4](../docs/archive/UNIFIED-PROJECT-PLAN.md). Filled in by
pinakes:20 US-3.

## Purpose

Compose files, Dockerfiles, and deploy config — pulled off the root so the root
holds README, LICENSE, the uv workspace manifest, and `.gitignore` and nothing
else structural.

## Contents

| File | Note |
|---|---|
| `docker-compose.yml` | the `pinakes_engine` sidecar + a `graph`-profiled Neo4j; service renamed `culturescrape` → `pinakes_engine` with the engine (US-1) |
| `engine.Dockerfile` | the sidecar image: the engine's standalone explorer, built and health-checked by the `engine-image` workflow |

## Two things that bite after the move

- **Always invoke compose from the repo root with an explicit `-f`:**
  `docker compose -f infra/docker-compose.yml …`. Both npm scripts (`sidecar:up`,
  `sidecar:down`) and `scripts/dev-full.sh` do. `${PWD}` inside the file must be the
  repo root — the `neo4j` service bind-mounts the checkout **at its own absolute host
  path** so the `file://<abs-path>` LOAD CSV URLs `pinakes_engine to-neo4j` emits
  resolve inside the container. A `cd infra && docker compose up` mounts the wrong tree.
- **The project name is pinned** (`name: pinakes`). Compose otherwise derives it from
  the compose file's directory, so moving the file here would have silently renamed the
  project to `infra` and orphaned the existing `neo4j-data` volume.

`engine.Dockerfile`'s build **context is `../engine`**, not this directory — the repo
root would drag `node_modules/` into the build, and the image's `COPY` paths are
package-relative. The Dockerfile is read by the client rather than from the context,
so naming it from outside is fine.

## Wikibase assessment stack (US-1)

`wikibase-compose.yml` is a separate, four-service assessment deployment:

| Service | Role | Pinned image/version |
|---|---|---|
| `wikibase` | MediaWiki + Wikibase API | Wikibase Suite 7.1.0 (MediaWiki 1.45.4) |
| `db` | MariaDB backing store | MariaDB 11.4.8 |
| `qlever` | SPARQL query service | QLever `commit-347cd13` (2026-07-24), not Blazegraph |
| `updater` | RecentChanges → QLever SPARQL UPDATE bridge | Python 3.13.7-slim, locally built |

The updater's RDF projection lives in `wikibase_rdf.py`, **shared** with
`wikibase-export-rdf.py`. Both paths must emit the same triples for the same entity:
a rebuilt index that disagrees with what the updater would have written is a silent
corruption that only surfaces later as a query returning the wrong answer.

All image references use immutable manifest digests; the Wikibase image is pinned to its amd64
platform because the 7.1.0 registry manifest has no arm64 variant. The QLever
image is deliberately a commit tag because its registry did not publish a semver tag for
v0.5.48 at assessment time. The versions and registry digests were checked on 2026-08-17.

From a cold checkout, run:

```bash
./infra/measure-wikibase.sh
```

The command builds the updater, starts the stack, creates an item through
`wbeditentity`, reads it back through `wbgetentities`, waits for the updater, and reads the
same label through QLever's SPARQL endpoint. It also reports cold-start time, container
memory, volume mounts, write-to-SPARQL lag, and the lag after stopping the updater, writing a
second item, and restarting it. Local credentials are intentionally development-only and
must not be reused outside localhost.

### Query-service decision and update path

This deployment is the QLever-era path: MediaWiki writes to MariaDB and records a
RecentChanges event; `updater` polls that API, fetches the complete entity, and submits an
idempotent `DELETE WHERE` + `INSERT DATA` SPARQL update to QLever. QLever persists update
files, so an updater restart replays the RecentChanges backlog from its checkpoint. A full
QLever index rebuild remains the recovery path when the index and MariaDB diverge.

The legacy Blazegraph WDQS endpoint was sunset after December 2025. The recorded evidence
and upgrade path are in `docs/explanation/wikibase-assessment-us1.md`: QLever's update protocol
and Wikimedia's QLever migration infrastructure are the normative references. Upgrading
this stack means updating the QLever commit digest and rerunning `measure-wikibase.sh`
before changing the pinned deployment.

## US-2 — corpus slice, read benchmarks, and the statement model

```bash
./infra/measure-wikibase-us2.sh
```

One command, from a cold checkout: fresh volumes, load a representative corpus slice,
measure import throughput and updater lag, benchmark the atlas's read patterns against
QLever / Neo4j / DuckDB, exercise the statement model, and rebuild the index from a
bulk RDF export. Results land in the gitignored `build/wikibase-us2/*.json`; the
report is [`docs/explanation/wikibase-assessment-us2.md`](../docs/explanation/wikibase-assessment-us2.md).

| File | Role |
|---|---|
| `wikibase_client.py` | stdlib-only MediaWiki/Wikibase API client, snak builders, SPARQL helper |
| `wikibase_rdf.py` | the Wikibase → RDF projection, shared by the updater and the exporter |
| `wikibase-load-slice.py` | loads the slice from `build/corpus`, records items/statements per second |
| `wikibase-wait-drain.py` | blocks until the updater's checkpoint reaches the newest change, and times it |
| `wikibase-benchmark-reads.py` | the three atlas read patterns × three engines, over one pinned slice |
| `wikibase-statement-model.py` | the competing-claims case: qualifiers, references and ranks |
| `wikibase-export-rdf.py` | bulk N-Triples export of the whole store |
| `wikibase-rebuild-qlever.sh` | export + reindex, the documented remedy for a delta-heavy index |

Three things that bite here specifically:

- **The slice is taken from `build/corpus`, not from the raw TSVs.** That is what makes
  the read benchmark a comparison of engines rather than of two different datasets —
  Neo4j is loaded from the same canonical export. Run `npx tsx scripts/export-for-engine.ts`
  first (the measure script does it for you if `build/corpus` is missing).
- **Compose resolves a relative bind mount against `infra/`, not the repo root.** The
  `QLEVER_SEED` override is therefore `${PWD}`-anchored. A relative path silently
  becomes `infra/<path>`, and Docker mounts an empty directory rather than failing —
  which reads downstream as an extremely fast rebuild of an empty store.
- **Completion is the updater's checkpoint reaching the newest change id**, never "the
  triple count stopped rising". The updater pauses on QLever retries, and a
  count-based wait calls that finished.

## US-3 — the property ontology, bootstrapped and proved on a hard slice (chief/121)

```bash
./infra/measure-wikibase-us3.sh
```

One command, from a cold checkout: prove the bootstrap offline, bootstrap two FRESH
instances and compare them, prove a warm re-run is idempotent, instantiate the hard slice
`contracts/wikibase-mapping.json` → `hardSlice` declares, and read every case back through
the committed fixtures in `contracts/wikibase-queries/`. Results land in the gitignored
`build/wikibase-us3/*.json`; the report is
[`docs/explanation/wikibase-property-ontology-us3.md`](../docs/explanation/wikibase-property-ontology-us3.md).

| File | Role |
|---|---|
| `wikibase-bootstrap-ontology.py` | derives every property and class item from the contract; `--dry-run` prints the plan, `--self-test` proves reproducibility with no network |
| `wikibase-hard-slice.py` | writes the four hard cases and checks each committed query's result against the contract's expectation |

Three things that bite here specifically:

- **The ontology is DERIVED, never hand-made.** `wikibase-bootstrap-ontology.py` reads
  `contracts/wikibase-mapping.json`; a property added to the contract is created on the next
  run, and one created by hand in the UI is invisible to it. The equivalence check is a
  fingerprint of what the instance *holds* (read back through `wbgetentities`), not of the
  plan that was sent — a digest of the plan agrees with itself no matter what the store did.
- **`--self-test` is what the merge gate runs** (through `scripts/wikibase-bootstrap.test.ts`),
  because the gate has no Docker. It bootstraps three in-memory instances: two from empty,
  which must reach the same ids, and one that has already minted entities, which must not —
  and all three must reach the same fingerprint. The live run above proves the same against
  real MediaWiki, whose label uniqueness and 250-character description limit the in-memory
  stand-in only models.
- **`wikibase-hard-slice.py` needs `uv run --all-packages python`**, unlike the other scripts
  here: it imports `pinakes_engine.schema.license_gate.admission_for` rather than mirroring
  the SPDX → licence-tier table, because a second copy of that table is a second place for it
  to be wrong. It also writes with `clear=1` — `wbeditentity` merges by default, so a loader
  that did not say so would append a second copy of every statement on its second run.
