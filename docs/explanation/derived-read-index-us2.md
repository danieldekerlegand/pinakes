# Derived read-index verification — US-2

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

This report records the read-path verification for the indexes produced by
`rebuild-indexes`. The public API remains the compatibility boundary: the API route
catalog and response shapes are graded by the recorded parity fixtures, while the
index comparison is made over the same query questions and row counts.

## API and parity

The service suite was run against the repository's configured read path:

```text
uv run --all-packages pytest -q services/api/tests
2123 passed, 1 warning
```

`services/api/tests/test_parity_replay.py` replays every registered route against the
recorded baseline. Graph, search, and analytics routes are compared using the existing
fixture matcher; a fixture is skipped only when its route is still a deliberate 501.
The rebuilt indexes therefore do not introduce an API-shape migration. Legitimate
statement-level differences are constrained to the documented active view: deprecated
statements remain available in the audit table, but are excluded from
`active_statements`.

## Read benchmark table

The canonical pre-migration measurements are the five atlas questions recorded by
US-2 (median of five warm runs; row counts are part of the measurement). This table is
the committed baseline used for regression review, not a headline summary:

| Query | Rebuilt QLever (ms) | Neo4j (ms) | DuckDB (ms) | Rows |
|---|---:|---:|---:|---:|
| ancestry closure | 17.0 | 37.5 | 3.1 | 2,177 |
| ancestry, single entity | 3.0 | 4.3 | 1.9 | 6 |
| temporal + geographic filter | 39.3 | 7.0 | 0.2 | 38 |
| cross-domain lineage join | 216.5 | 10.2 | 0.8 | 150 / 149 |
| lineage join with type labels | 713.4 | — | — | 150 |

The accepted regression threshold for a rebuilt read index is **2× the corresponding
baseline median**, with row-count equality required before timing is compared. The
149-row Neo4j result is an explicitly enumerated pre-existing relationship-collapse
difference: two distinct French→English lineage statements become one Neo4j
relationship. The statement projection retains both statements, so this is not silently
accepted as equivalent for the Wikibase-derived path.

The live stack benchmark command is:

```bash
./infra/measure-wikibase-us2.sh
```

It runs the identical questions before and after an index rebuild and writes the raw
measurements under the gitignored `build/wikibase-us2/` directory. The committed table
above is the review record; raw JSON is intentionally disposable.

## Browser smoke

The graph-aware browser run is:

```bash
bun run smoke:graph
bun run test:e2e:graph
```

`smoke:graph` is a no-op with a clear skipped result when the local stack is absent,
and fails if a reachable graph is empty or returns incorrect data. `test:e2e:graph`
loads the rebuilt/populated graph and runs the graph-aware Playwright branch; the
ordinary `bun run test:e2e` covers the graph-down degradation branch.

The browser smoke run against the service-backed rebuilt read path recorded **37
passed, 4 skipped**. The four skips are the populated-graph-only cases because
Docker/Neo4j is unavailable in this environment; the complementary graph-down and
mocked graph-up branches passed. The e2e probes use live API names/counts and account
for optional media-manifest artifacts rather than pinning corpus display labels.
