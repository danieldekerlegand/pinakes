# Derived read-index rebuild

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

Neo4j and DuckDB are disposable projections of the Wikibase store. The rebuild input is
an updater snapshot, not `data/source/lexicons/` or any other TSV. A snapshot is JSON
with an `entities` array; each entity has `csid` and `statements`, and each statement
has `property`, `value`, optional `rank`, `qualifiers`, and `references`.

From the repository root, rebuild both indexes from an empty output directory with:

```bash
uv run --all-packages pinakes_engine rebuild-indexes path/to/wikibase-snapshot.json --out build/read-indexes
```

The command writes:

- `neo4j/nodes.tsv` and `neo4j/edges.tsv`, suitable for the existing Neo4j bulk-import
  tooling;
- `duckdb/index.duckdb`, containing `nodes`, `statements`, `active_statements`,
  `nodes_by_label`, and `edges_by_type`; and
- `rebuild-report.json`, including wall-clock seconds, byte sizes, counts, and the
  content fingerprint.

The projection is deterministic: entities and statements are sorted by stable keys,
and value-node ids are derived from `(property, value)`. `wall_seconds` is deliberately
measurement only and is excluded from the fingerprint. The fingerprint covers the
`nodes_by_label` and `edges_by_type` counts, which are the comparison boundary for two
rebuilds from one store state.

## Statement projection rule

Every Wikibase statement becomes a `STATEMENT` relationship with `property`, `rank`,
JSON-encoded `qualifiers`, and JSON-encoded `references` properties. The same fields
are columns in DuckDB. `active_statements` excludes only `rank = 'deprecated'`; the
original `statements` table retains it for audit and reconciliation. Consequently a
deprecated claim cannot silently become an equal active edge, while existing read queries
can select active or all statement-level data explicitly.

A rebuild replaces the output index artifacts. Recovery from corruption is therefore
drop-and-rebuild from the updater's snapshot; do not repair an index in place.

## Authority and operations

The Wikibase store (and its updater checkpoint) is authoritative. Neo4j and DuckDB are
**derived read-indexes**: they are disposable caches of the store, not write targets or
sources for curation. The only operational writer is `rebuild-indexes`; the legacy
TSV-to-Neo4j and vector-index helpers are library components of the rebuild/import toolchain,
not application write paths. API routes and the browser have read-only access to these
projections. The write-path guard is deliberately simple and reviewable:

```bash
git grep -n -E 'duckdb\.connect|session\.run\([^)]*(CREATE|MERGE|INSERT|DELETE)' -- services/api \
  | grep -v 'duckdb\.connect(":memory:")'
```

It must return no matches (the in-memory analytics reader is intentionally exempt). Any new index mutation belongs in `derived_indexes.py` and must
be covered by the rebuild tests below; a curation or API mutation must go through Wikibase.

### Scheduled and on-demand rebuilds

The scheduled job should first drain the Wikibase updater, record the resulting checkpoint,
and export a snapshot at that checkpoint. It then runs the rebuild into a new disposable
location and publishes the resulting `rebuild-report.json` only after the count and
fingerprint checks pass:

```bash
uv run --all-packages pinakes_engine rebuild-indexes \
  build/wikibase/snapshot.json --out build/read-indexes.next
```

For an on-demand rebuild, use the same command with a fresh snapshot. Compare the report's
`entities`, `statements`, `node_count`, `edge_count`, byte sizes, and fingerprint with the
previous report before switching readers to the new directory. Do not point the rebuild at
`data/source/lexicons/`; TSV remains the pre-cutover source for the canonical export, not
the post-import read-index input.

A stale-index check compares the index report's snapshot checkpoint (stored by the job
alongside the snapshot) with the Wikibase updater's newest applied change. A non-zero
checkpoint gap means the index is stale; if the updater is lagging, report both facts
separately rather than rebuilding from an older snapshot and calling the index current.
Wait for the updater to catch up, or explicitly label the rebuild as bounded to the recorded
checkpoint. Never infer freshness from Neo4j/DuckDB timestamps alone.

If either projection is corrupt or its fingerprint/counts do not match the snapshot report,
stop serving that projection, discard the entire disposable output directory, and rebuild
from the last known-good store snapshot. Do not repair rows, run incremental writes, or
export the damaged index back into Wikibase. A rebuild is the recovery procedure.
