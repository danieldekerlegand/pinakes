# Full-corpus Wikibase import

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

The corpus import is a two-pass operation: create/reconcile items by `csid`, then
reconcile statements once all item references exist. `Q<n>` is a deployment-local handle;
it is never used as a join key. The import plan is computed by
`infra/wikibase_import.py` and matches existing records by `csid` plus the complete
statement identity (property, value, and references).

## Run

Build the canonical export first, then run the live importer from the repository root:

```sh
npx tsx scripts/export-for-engine.ts
uv run --all-packages python infra/wikibase-import.py \
  --corpus build/corpus \
  --out build/wikibase-import \
  --checkpoint build/wikibase-import/checkpoint.json
```

The importer uses the MediaWiki API settings from `WIKIBASE_API`, `WIKIBASE_CONCEPT`,
`WIKIBASE_USER`, and `WIKIBASE_PASSWORD` (the local compose defaults are used when these
are absent). It writes the `csid` entity map and a checkpoint only after each successful
entity edit. Wikibase is the canonical write store; `data/source/lexicons/` is a generated,
reviewable projection. The store-to-TSV projection is explicit and integrity checked:

```sh
bun run wikibase:export -- build/wikibase-export/store-snapshot.json build/corpus
```

This writes deterministic TSVs plus `.wikibase-export.json`, which records a SHA-256 for
every generated file. Consumers must call the integrity check before reading the projection;
a missing, stale, or hand-edited TSV fails closed rather than becoming an unreviewed store
write. `build/corpus` can be regenerated at any time from the store snapshot.

## Resume and repeat

If the process is interrupted, re-run the same command. The checkpoint contains a SHA-256
digest of the canonical input and completed csids; a changed corpus is refused rather than
silently mixing two runs. A second run against the same corpus computes an empty plan and
performs no API edits, so it creates no duplicate statements or revision churn.

For a changed corpus, added rows are created and changed rows are updated. Rows absent
from the new corpus are retained and every remaining statement is assigned deprecated
rank. This is the rollback-friendly removal policy: the row and its provenance remain
addressable, and a later reappearance restores the normal statement.

## Verify

The hermetic proof does not require Docker or a running Wikibase:

```sh
uv run --all-packages pytest -q engine/tests/test_wikibase_import.py
```

It checks the no-op second run, an added/changed/removed fixture delta, and interruption
resume. A live run should additionally record the API revision range and entity/statement
counts in its output directory before proceeding to completeness verification in the next
migration story.

## Full-scale assessment run

With the 120 assessment stack healthy, run the complete canonical export without deleting
existing volumes:

```sh
./infra/measure-wikibase-full.sh
```

The command writes `build/wikibase-full/load-metrics.json`, `updater-drain.json`,
`rdf-export-metrics.json`, and `footprint.txt`. `load-metrics.json` includes entity and
statement counts by node/edge type, elapsed time, worker count, and throughput. The loader
runs nodes first and edges second so every item reference is resolvable. It writes the
entity map and measured artifacts only after the API phases complete; use the same output
directory to retain those artifacts when resuming an interrupted operational run.

Do not treat the updater as the bulk-import path. It is intentionally measured after the
write completes, and the `updater-drain.json` checkpoint-to-newest-change test is the
visibility lag to SPARQL. If that lag exceeds the timeout, stop the updater, preserve the
output directory and checkpoint, and rebuild QLever from `store.nt` using the deployment's
bulk-index procedure. Resume the updater only after the rebuilt endpoint is healthy.

## Rollback

A bad corpus run is rolled back by restoring the last known-good export and rerunning the
same command against the Wikibase instance, not by deleting pages from MariaDB. Missing
rows are retained at deprecated rank by the reconciliation policy, preserving their csid
and references for audit. If the query index is suspect, take it out of service, export or
restore the known-good store, rebuild the index, and verify with the completeness command
before re-enabling reads. Keep the API revision range and all files under the output
directory as the audit record.

Before the authority flip, rehearse the legacy escape hatch from a store snapshot. The
repeatable projection command is:

```sh
bun run wikibase:rollback -- build/wikibase-export/store-snapshot.json build/rollback-tsv
```

The snapshot is a JSON export of admitted entities (`csid`, node type, source lexicon,
row columns, and store statements). The command writes deterministic TSV files and a
`rollback-report.json`. Run the pre-migration path against that output by copying the
TSVs into an isolated lexicon directory and running `bun run convergence-qa` (or the
legacy build command used for the release), then compare the resulting manifest with the
known-good manifest. The rehearsal test is hermetic and uses a Wikibase-like fixture:

```sh
bun run test scripts/wikibase-rollback.test.ts
```

TSV can preserve csid identity (by the node type plus `wikidata_qid` or stable `id`),
all row-level provenance columns, and the stored licence tier. It cannot preserve
statement-level references, qualifiers, or ranks; those are explicitly reported as the
rollback cost and remain in the store audit snapshot. No store data is deleted during
rollback: the store can be restored and the derived indexes rebuilt after the legacy
projection has been validated.
