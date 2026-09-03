# Runtime analytical index (DuckDB over the TSVs)

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

_Story: US-001 (tasklist 13 — platform & infrastructure)._

> **Corrected 2026-09-03.** This document described the Express implementation
> (`server/services/analytical-index.ts`), which the 80-cutover deleted; the live index
> is the Python port at `services/api/src/pinakes/analytics/index.py`. Every module path,
> symbol name and route below has been repointed at the code that exists. **Two behaviours
> the old text asserted are not in the port and are no longer claimed here**: there is no
> startup warm-up (nothing calls the builder before the first request), and nothing wires
> `close_analytical_index()` into a shutdown handler — only the tests call it. **One
> consumer claim was wrong**: faceted global search does *not* read this index. It computes
> its facets in pure Python over the result set (`pinakes.search.global_search.compute_facets`);
> the index's only callers are the two `/api/analytics/*` routes. Verified by inspection on
> 2026-09-03.

pinakes keeps `data/source/lexicons/*.tsv` as the **single source of truth** (loaded by
`pinakes.lexicons.storage`). Heavy *tabular* work — facet counts, `GROUP BY`
aggregates, ad-hoc analytical SQL — used to mean re-parsing files and looping in
Python on every request. The **analytical index** (`pinakes.analytics.index`,
`services/api/src/pinakes/analytics/index.py`) is a runtime, in-memory **DuckDB**
mirror of those TSVs that answers that class of query in one indexed pass.

It is **derived and read-only**: it never writes back to the TSVs and is not on
the TSV write path. Dropping it changes nothing about the data — only query speed.

## Division of labour

| Query kind                                   | Backend                                            |
| -------------------------------------------- | -------------------------------------------------- |
| tabular / aggregate (faceting, counts, sums) | **this DuckDB index**                              |
| graph / correlation (neighborhoods, paths)   | **Neo4j** (`pinakes.engine.graph`)                 |
| CPU-domain (linguistic distance, etymology)  | **Python** (`pinakes.distance`, in-process)        |

See `docs/explanation/engine-integration.md` for the broader system-of-record split.

## How the mirror stays faithful to the TSVs

DuckDB reads each TSV **byte-faithfully**, matching the way
`pinakes.analytics.tsv` parses one (a plain `split("\t")`):

- `delim='\t'`, `header=true` — one table per file, columns from the header row.
- `all_varchar=true` — every column is `VARCHAR`, so index cells compare `==` to
  the raw string cells the in-memory loaders use (no type coercion drift).
- `quote='', escape=''` — quoting/escaping disabled; a cell containing `"` is kept
  literally, exactly as `split("\t")` would.
- `nullstr` = an impossible sentinel (`NULL_SENTINEL`) — so **empty cells stay `""`,
  never `NULL`**.

Table names are the sanitized file base name: `language-ranges.tsv` →
`language_ranges` (`table_name_for_file`). This is the only place a filename touches
SQL; column names are validated against the table's real header before use.

## Incremental rebuilds

The index tracks each table's source-file **mtime + size**. `AnalyticalIndex.refresh()` re-syncs
the index with the directory:

- a **new** `*.tsv` → its table is built (`rebuilt`);
- a **changed** `*.tsv` (mtime or size differs) → its table is rebuilt in place
  via `CREATE OR REPLACE TABLE` — only that one table, not the whole corpus;
- a **removed** `*.tsv` → its table is dropped (`dropped`);
- an **unchanged** file → skipped (no DuckDB work).

`refresh()` returns a `RefreshResult` (`rebuilt`, `dropped`) so callers can log/react. It
is cheap enough to call on demand (e.g. after a scraper writes a TSV, or on a timer) to
pick up edits without restarting the server.

> Cache-invalidation rule of thumb: whatever writes a `data/source/lexicons/*.tsv` should call
> `get_analytical_index(lexicons_dir()).refresh()` afterwards, or the index serves the
> previous snapshot until the next refresh / restart.

## Lifecycle

- **Startup: nothing warms it.** The first `/api/analytics/*` request pays the build cost.
  The Express version warmed the singleton after `listen()`; the Python service has no
  equivalent hook, so that cost was moved rather than removed.
- **Singleton:** `get_analytical_index(lexicons)` builds once per lexicons directory and
  caches; concurrent first-callers share the built index.
- **Shutdown: not wired.** `close_analytical_index()` exists and releases the DuckDB
  connection, but only `services/api/tests/test_analytical_index.py` calls it. Process
  exit reclaims the in-memory database, so this is untidy rather than a leak.

## HTTP surface (`/api/analytics/*`)

Served by `services/api/src/pinakes/routers/analytics.py`:

- `GET /api/analytics/tables` — indexed tables with columns + row counts (`describe()`).
- `GET /api/analytics/facets/{table}/{column}` — facet counts (distinct value → row
  count, ordered by count desc). Unknown table/column → `404`.

**These two routes are the index's only consumers.** Faceted global search (US-005) does
not use it: `pinakes.search.global_search` computes `entityType`/`source` facets in pure
Python over the result set it just built.

## Testing

`services/api/tests/test_analytical_index.py` builds an index over a temp-dir fixture
corpus and asserts **query parity**: every facet/aggregate result is checked
against an independent pure-Python reference that re-parses the same TSV the way
`pinakes.analytics.tsv` does. Tests also cover blank-cell handling, ordering, parameter
binding, and incremental refresh (add / change / remove a file). DuckDB runs fully
in-memory — no network, no on-disk database.
