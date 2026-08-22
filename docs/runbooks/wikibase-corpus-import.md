# Full-corpus Wikibase import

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
entity edit. The source remains `data/source/lexicons/`; `build/corpus` is a generated
input and can be rebuilt at any time.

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
