"""Benchmark the atlas's real read patterns: QLever/SPARQL vs Neo4j vs DuckDB (US-2).

All three engines answer the **same three questions over the same slice**. The slice
is pinned by `build/wikibase-us2/entity-map.json`, so Neo4j (which holds the whole
6.8k-node corpus) and DuckDB (which reads the canonical export) are both restricted
to exactly the csids that were loaded into Wikibase. Row counts are reported next to
the timings precisely so a divergence shows up as a divergence rather than as a
suspiciously fast engine.

The three questions are the ones the atlas actually asks:

  ancestry   — the transitive `DESCENDS_FROM` closure over every language, which is
               what builds the genealogy tree, plus the single-entity traversal an
               entity page issues.
  geotime    — languages inside a bounding box whose start year falls in a window:
               the map view's primary filter.
  lineage    — the cross-domain lineage edges with their temporal qualifiers and both
               endpoints' types: the cross-domain join D4 says TSV models badly.

Run: uv run --all-packages python infra/wikibase-benchmark-reads.py
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))

from wikibase_client import DEFAULT_CONCEPT, sparql_rows  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parent.parent
CORPUS = REPO_ROOT / "build" / "corpus"
OUT_DIR = REPO_ROOT / "build" / "wikibase-us2"

NEO4J_URI = "bolt://localhost:7687"
NEO4J_AUTH = ("neo4j", "pinakes")

#: Europe-ish box × the window the atlas's default time slider opens on.
LAT_RANGE, LON_RANGE, YEAR_RANGE = (35.0, 60.0), (-10.0, 40.0), (-3000, 1500)

#: The canonical edge types carrying cross-domain cultural lineage.
LINEAGE_TYPES = ("SPLIT_FROM", "INFLUENCED_BY", "ABSORBED_INTO")

#: A single-entity ancestry start with the deepest chain the slice contains.
ANCESTRY_START = "cs:language-family:proto_italic"


def prefixes(concept: str) -> str:
    return f"""PREFIX wd: <{concept}/entity/>
PREFIX wdt: <{concept}/prop/direct/>
PREFIX p: <{concept}/prop/>
PREFIX ps: <{concept}/prop/statement/>
PREFIX psv: <{concept}/prop/statement/value/>
PREFIX pq: <{concept}/prop/qualifier/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
"""


def timed(run: Callable[[], int], repeats: int) -> dict[str, Any]:
    """One discarded warm-up, then `repeats` timed runs. Cold caches are not the question."""
    rows = run()
    samples = []
    for _ in range(repeats):
        started = time.perf_counter()
        rows = run()
        samples.append((time.perf_counter() - started) * 1000)
    return {
        "rows": rows,
        "median_ms": round(statistics.median(samples), 2),
        "min_ms": round(min(samples), 2),
        "max_ms": round(max(samples), 2),
    }


# ── QLever / SPARQL ──────────────────────────────────────────────────────────

def sparql_benchmarks(concept: str, properties: dict[str, str], classes: dict[str, str]) -> dict[str, Callable[[], int]]:
    head = prefixes(concept)
    descends = properties["descends from"]
    instance_of = properties["instance of"]
    language_class = classes["language"]
    start_year, end_year = properties["start year"], properties["end year"]
    coordinate = properties["coordinate location"]
    lineage = [properties["split from"], properties["influenced by"], properties["absorbed into"]]

    ancestry_all = head + f"""
SELECT ?language ?ancestor WHERE {{
  ?language wdt:{instance_of} wd:{language_class} .
  ?language wdt:{descends}+ ?ancestor .
}}"""

    ancestry_one = head + f"""
SELECT ?ancestor WHERE {{ ?start wdt:{properties['csid']} "{ANCESTRY_START}" . ?start wdt:{descends}+ ?ancestor . }}"""

    geotime = head + f"""
SELECT ?language ?label ?year ?lat ?lon WHERE {{
  ?language wdt:{instance_of} wd:{language_class} ;
            rdfs:label ?label ;
            wdt:{start_year} ?year ;
            p:{coordinate} ?statement .
  ?statement psv:{coordinate} ?value .
  ?value wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lon .
  FILTER(?lat >= {LAT_RANGE[0]} && ?lat <= {LAT_RANGE[1]})
  FILTER(?lon >= {LON_RANGE[0]} && ?lon <= {LON_RANGE[1]})
  FILTER(?year >= {YEAR_RANGE[0]} && ?year <= {YEAR_RANGE[1]})
}}"""

    lineage_union = "\n  UNION\n".join(
        f"  {{ ?source p:{prop} ?statement . ?statement ps:{prop} ?target . }}" for prop in lineage
    )
    # The type comes back as the class ITEM, matching what Cypher's `split(csid)` and
    # DuckDB's `split_part` return. Resolving that item to its label is a separate,
    # measured question below — folding it in here would compare a SPARQL query that
    # does two extra joins against two that do none.
    lineage_query = head + f"""
SELECT ?sourceLabel ?targetLabel ?sourceClass ?targetClass ?from ?to WHERE {{
{lineage_union}
  ?source rdfs:label ?sourceLabel ; wdt:{instance_of} ?sourceClass .
  ?target rdfs:label ?targetLabel ; wdt:{instance_of} ?targetClass .
  OPTIONAL {{ ?statement pq:{start_year} ?from }}
  OPTIONAL {{ ?statement pq:{end_year} ?to }}
}}"""

    # Same answer, but the 5-item class vocabulary resolved inside the query instead of
    # by the caller. Measured separately because it costs an order of magnitude and an
    # atlas would simply cache five labels.
    lineage_labelled = head + f"""
SELECT ?sourceLabel ?targetLabel ?sourceType ?targetType ?from ?to WHERE {{
{lineage_union}
  ?source rdfs:label ?sourceLabel ; wdt:{instance_of} ?sourceClass .
  ?target rdfs:label ?targetLabel ; wdt:{instance_of} ?targetClass .
  ?sourceClass rdfs:label ?sourceType .
  ?targetClass rdfs:label ?targetType .
  OPTIONAL {{ ?statement pq:{start_year} ?from }}
  OPTIONAL {{ ?statement pq:{end_year} ?to }}
}}"""

    return {
        "ancestry_closure": lambda: len(sparql_rows(ancestry_all)),
        "ancestry_single": lambda: len(sparql_rows(ancestry_one)),
        "geotime_filter": lambda: len(sparql_rows(geotime)),
        "lineage_join": lambda: len(sparql_rows(lineage_query)),
        "lineage_join_typelabel": lambda: len(sparql_rows(lineage_labelled)),
    }


# ── Neo4j ────────────────────────────────────────────────────────────────────

def neo4j_benchmarks(slice_csids: list[str]) -> tuple[dict[str, Callable[[], int]], Callable[[], None]]:
    from neo4j import GraphDatabase

    driver = GraphDatabase.driver(NEO4J_URI, auth=NEO4J_AUTH)
    languages = [csid for csid in slice_csids if csid.startswith("cs:language:")]

    def run(query: str, **params: Any) -> int:
        with driver.session() as session:
            return sum(1 for _ in session.run(query, **params))

    # DISTINCT everywhere: SPARQL property paths have set semantics, so a Cypher
    # variable-length match or a recursive CTE that counts one pair once per distinct
    # path would report more rows for the same answer.
    ancestry_all = """
    MATCH (language:Entity)-[:DESCENDS_FROM*1..20]->(ancestor:Entity)
    WHERE language.csid IN $languages AND ancestor.csid IN $slice
    RETURN DISTINCT language.csid AS language, ancestor.csid AS ancestor"""

    ancestry_one = """
    MATCH (start:Entity {csid: $start})-[:DESCENDS_FROM*1..20]->(ancestor:Entity)
    WHERE ancestor.csid IN $slice
    RETURN DISTINCT ancestor.csid AS ancestor"""

    geotime = """
    MATCH (language:Entity)
    WHERE language.csid IN $languages
      AND NOT (language.lat = 0.0 AND language.lon = 0.0)
      AND language.lat >= $latMin AND language.lat <= $latMax
      AND language.lon >= $lonMin AND language.lon <= $lonMax
      AND language.time_start >= $yearMin AND language.time_start <= $yearMax
    RETURN language.csid AS csid, language.name AS name, language.time_start AS year,
           language.lat AS lat, language.lon AS lon"""

    lineage = """
    MATCH (source:Entity)-[edge]->(target:Entity)
    WHERE type(edge) IN $types AND source.csid IN $slice AND target.csid IN $slice
    RETURN source.name AS sourceLabel, target.name AS targetLabel,
           split(source.csid, ':')[1] AS sourceType, split(target.csid, ':')[1] AS targetType,
           edge.time_start AS from, edge.time_end AS to"""

    benchmarks = {
        "ancestry_closure": lambda: run(ancestry_all, languages=languages, slice=slice_csids),
        "ancestry_single": lambda: run(ancestry_one, start=ANCESTRY_START, slice=slice_csids),
        "geotime_filter": lambda: run(
            geotime,
            languages=languages,
            latMin=LAT_RANGE[0], latMax=LAT_RANGE[1],
            lonMin=LON_RANGE[0], lonMax=LON_RANGE[1],
            yearMin=YEAR_RANGE[0], yearMax=YEAR_RANGE[1],
        ),
        "lineage_join": lambda: run(lineage, types=list(LINEAGE_TYPES), slice=slice_csids),
    }
    return benchmarks, driver.close


# ── DuckDB ───────────────────────────────────────────────────────────────────

def duckdb_benchmarks(corpus: Path, slice_csids: list[str]) -> dict[str, Callable[[], int]]:
    import duckdb

    connection = duckdb.connect(":memory:")
    connection.execute("CREATE TABLE slice (csid VARCHAR)")
    connection.executemany("INSERT INTO slice VALUES (?)", [(csid,) for csid in slice_csids])

    node_files = [str(path) for path in sorted((corpus / "nodes").glob("*.tsv"))]
    edge_files = [str(path) for path in sorted((corpus / "edges").glob("*.tsv"))]
    # `all_varchar` + `union_by_name` because the canonical export's typed headers
    # (`time_start:int`) are not SQL identifiers and the files differ in column order.
    connection.execute(
        "CREATE TABLE nodes AS SELECT * FROM read_csv(?, delim='\t', header=true, all_varchar=true, union_by_name=true)",
        [node_files],
    )
    connection.execute(
        "CREATE TABLE edges AS SELECT * FROM read_csv(?, delim='\t', header=true, all_varchar=true, union_by_name=true)",
        [edge_files],
    )
    connection.execute("""
        CREATE TABLE node AS
        SELECT "csid:ID" AS csid, name, TRY_CAST("time_start:int" AS BIGINT) AS time_start,
               TRY_CAST("lat:float" AS DOUBLE) AS lat, TRY_CAST("lon:float" AS DOUBLE) AS lon,
               split_part("csid:ID", ':', 2) AS kind
        FROM nodes WHERE "csid:ID" IN (SELECT csid FROM slice)""")
    connection.execute("""
        CREATE TABLE edge AS
        SELECT ":START_ID" AS source, ":END_ID" AS target, ":TYPE" AS type,
               TRY_CAST("time_start:int" AS BIGINT) AS time_start,
               TRY_CAST("time_end:int" AS BIGINT) AS time_end
        FROM edges
        WHERE ":START_ID" IN (SELECT csid FROM slice) AND ":END_ID" IN (SELECT csid FROM slice)""")

    def run(query: str, params: list[Any] | None = None) -> int:
        return len(connection.execute(query, params or []).fetchall())

    ancestry_all = """
    WITH RECURSIVE ancestry(root, node, depth) AS (
        SELECT e.source, e.target, 1 FROM edge e JOIN node n ON n.csid = e.source
        WHERE e.type = 'DESCENDS_FROM' AND n.kind = 'language'
      UNION
        SELECT a.root, e.target, a.depth + 1 FROM ancestry a JOIN edge e ON e.source = a.node
        WHERE e.type = 'DESCENDS_FROM' AND a.depth < 20
    )
    SELECT DISTINCT root, node FROM ancestry"""

    ancestry_one = """
    WITH RECURSIVE ancestry(node, depth) AS (
        SELECT e.target, 1 FROM edge e WHERE e.type = 'DESCENDS_FROM' AND e.source = ?
      UNION
        SELECT e.target, a.depth + 1 FROM ancestry a JOIN edge e ON e.source = a.node
        WHERE e.type = 'DESCENDS_FROM' AND a.depth < 20
    )
    SELECT DISTINCT node FROM ancestry"""

    geotime = """
    SELECT csid, name, time_start, lat, lon FROM node
    WHERE kind = 'language' AND NOT (lat = 0.0 AND lon = 0.0)
      AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND time_start BETWEEN ? AND ?"""

    lineage = """
    SELECT source_node.name, target_node.name, source_node.kind, target_node.kind, e.time_start, e.time_end
    FROM edge e
    JOIN node source_node ON source_node.csid = e.source
    JOIN node target_node ON target_node.csid = e.target
    WHERE e.type IN ('SPLIT_FROM', 'INFLUENCED_BY', 'ABSORBED_INTO')"""

    return {
        "ancestry_closure": lambda: run(ancestry_all),
        "ancestry_single": lambda: run(ancestry_one, [ANCESTRY_START]),
        "geotime_filter": lambda: run(geotime, [*LAT_RANGE, *LON_RANGE, *YEAR_RANGE]),
        "lineage_join": lambda: run(lineage),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus", type=Path, default=CORPUS)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--repeats", type=int, default=5)
    parser.add_argument("--concept", default=DEFAULT_CONCEPT)
    args = parser.parse_args()

    entity_map = json.loads((args.out / "entity-map.json").read_text())
    ontology = json.loads((args.out / "property-map.json").read_text())
    slice_csids = sorted(entity_map)

    engines: dict[str, dict[str, Callable[[], int]]] = {
        "qlever": sparql_benchmarks(args.concept, ontology["properties"], ontology["classes"]),
    }
    closers: list[Callable[[], None]] = []
    neo4j_engine, close = neo4j_benchmarks(slice_csids)
    engines["neo4j"] = neo4j_engine
    closers.append(close)
    engines["duckdb"] = duckdb_benchmarks(args.corpus, slice_csids)

    results: dict[str, dict[str, Any]] = {}
    questions = ("ancestry_closure", "ancestry_single", "geotime_filter", "lineage_join", "lineage_join_typelabel")
    for question in questions:
        results[question] = {}
        for engine, benchmarks in engines.items():
            if question not in benchmarks:
                continue
            measurement = timed(benchmarks[question], args.repeats)
            results[question][engine] = measurement
            print(f"{question:18} {engine:8} {measurement['median_ms']:9.2f} ms  rows={measurement['rows']}", flush=True)

    for close in closers:
        close()

    payload = {
        "slice_nodes": len(slice_csids),
        "repeats": args.repeats,
        "bounding_box": {"lat": LAT_RANGE, "lon": LON_RANGE, "year": YEAR_RANGE},
        "ancestry_start": ANCESTRY_START,
        "results": results,
    }
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "read-benchmarks.json").write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(payload["results"], indent=2))


if __name__ == "__main__":
    main()
