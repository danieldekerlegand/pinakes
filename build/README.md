# `build/` — regenerable outputs (gitignored)

Part of the target repo skeleton from
[`docs/archive/UNIFIED-PROJECT-PLAN.md` §4](../docs/archive/UNIFIED-PROJECT-PLAN.md).

## Purpose

Every artifact a pipeline can rebuild from committed inputs. Nothing here is a
source of truth, so nothing here is versioned: the directory is **gitignored** and
only this README is tracked (`.gitignore` carries a `!/build/README.md` negation
to keep the placeholder visible).

DVC used to version some of these trees; it was stranded and has been removed —
see [`docs/archive/artifact-versioning.md`](../docs/archive/artifact-versioning.md) for the
one-command path to re-enable artifact versioning later against a *cloud* remote.

## What lands here

| Path | Was | Note |
|---|---|---|
| `build/corpus/` | `export/culturescrape/` | the canonical node/edge TSV export — landed here by 105 US-1 |
| `build/out/` | `engine/out/` | full Datalog/Neo4j rebuild output — still written to `engine/out/` today |

`build/corpus/` is the *single* export location: `scripts/export-for-engine.ts` writes
`nodes/` + `edges/` + `manifest.json` there, the derived reports
(`convergence/`, `reconciliation/`, `entity-grounding/`, `insimul-grounding/`,
`writeback/`) hang off it, and `pinakes_engine publish-corpus` packages it. The old
top-level `export/` tree is gone — nothing writes there.
