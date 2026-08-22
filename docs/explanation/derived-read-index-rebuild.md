# Derived read-index rebuild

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
