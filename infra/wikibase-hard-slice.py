"""Instantiate the property ontology on the hard slice and query it back (121 US-3).

The easy rows prove nothing. `contracts/wikibase-mapping.json` → `hardSlice` names the
four shapes the TSV schema handles worst — a language with competing classifications
from two sources at different ranks, a fact scoped in time AND place, a cross-domain
lineage edge, and a statement whose only warrant is a share-alike licence — and this
script writes exactly those into the chief/120 stack and reads each one back through the
committed `.rq` fixtures in `contracts/wikibase-queries/`.

Two things it deliberately does NOT do:

  * it does not build its own ontology. The property and class ids come from
    `build/wikibase-us3/ontology.json`, which `infra/wikibase-bootstrap-ontology.py`
    derived from the contract. A loader that minted properties as it went would be a
    loader whose queries only work on the machine that ran it.
  * it does not invent corpus data. Every statement is a row of `build/corpus` unless
    the contract marks it `"origin": "synthetic"`, which it does only where the corpus
    provably cannot supply the case (`hardSlice.syntheticPolicy`). Nothing here is ever
    written back to `data/source/lexicons`.

Run (after the bootstrap, from the repo root):
  uv run --all-packages python infra/wikibase-hard-slice.py
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pinakes_engine.schema.license_gate import admission_for  # noqa: E402

from wikibase_client import (  # noqa: E402
    CALENDAR_GREGORIAN,
    DEFAULT_CONCEPT,
    DEFAULT_SPARQL,
    Wikibase,
    claim,
    coordinate_value,
    item_value,
    quantity_value,
    sparql_rows,
    string_value,
    year_value,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = REPO_ROOT / "contracts"
CORPUS = REPO_ROOT / "build" / "corpus"
OUT_DIR = REPO_ROOT / "build" / "wikibase-us3"
ONTOLOGY = OUT_DIR / "ontology.json"
ARTIFACT = OUT_DIR / "hard-slice.json"

#: `retrieved_at` for the synthetic reference blocks: the day this slice was designed.
#: A fabricated retrieval date would be a provenance lie, and a `now()` would make the
#: run unreproducible, so it is a constant that says what it is.
SYNTHETIC_RETRIEVED = "2026-08-19T00:00:00Z"


# ── the corpus side ──────────────────────────────────────────────────────────


def read_tsv(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle, delimiter="\t"))


def corpus_nodes() -> dict[str, dict[str, str]]:
    return {
        row["csid:ID"]: row
        for path in sorted((CORPUS / "nodes").glob("*.tsv"))
        for row in read_tsv(path)
    }


def corpus_edges() -> list[dict[str, str]]:
    return [row for path in sorted((CORPUS / "edges").glob("*.tsv")) for row in read_tsv(path)]


def node_type(csid: str) -> str:
    parts = csid.split(":")
    return parts[1] if len(parts) > 2 else "entity"


def number(text: str | None) -> float | None:
    try:
        return float(text)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def day_value(moment: str) -> dict[str, Any]:
    """`2026-07-08T11:44:14.709Z` -> a day-precision Wikibase time snak.

    The mapping declares `retrieved` as a `time` property, not a string, so the
    retrieval date is a temporal value the store can order and filter — which is the
    whole reason to model provenance as snaks rather than as text. Day precision
    because that is the precision an acquisition timestamp actually carries here.
    """
    date = moment.strip()[:10]
    return {
        "type": "time",
        "value": {
            "time": f"+{date}T00:00:00Z",
            "timezone": 0,
            "before": 0,
            "after": 0,
            "precision": 11,
            "calendarmodel": CALENDAR_GREGORIAN,
        },
    }


# ── reference blocks ─────────────────────────────────────────────────────────


def licence_tier(spdx: str) -> str:
    """The 117 stored tier for an SPDX id, from the engine's own admission gate.

    Imported rather than mirrored: `license_gate.admission_for` is the authority
    (`licenceModel.origin`), and a second copy of the SPDX table here would be a second
    place for it to be wrong.
    """
    return admission_for(spdx).tier


def reference_block(
    ids: dict[str, Any],
    *,
    stated_in: str = "",
    source_query: str = "",
    url: str = "",
    retrieved: str = "",
    confidence: float | None = None,
    confidence_class: str = "",
    spdx: str = "",
) -> dict[str, list[dict[str, Any]]]:
    """The provenance quartet as one reference block, plus the 117 licence tier.

    The tier is a reference snak because a licence belongs to the SOURCE, not to the
    claim (`licenceModel.positionRationale`) — which is exactly what makes a statement
    with two sources selectable under the freer one.
    """
    properties = ids["properties"]
    block: dict[str, list[dict[str, Any]]] = {}
    if stated_in:
        block[properties["stated-in"]] = [string_value(stated_in)]
    if source_query:
        block[properties["source-query"]] = [string_value(source_query)]
    if url:
        block[properties["reference-url"]] = [string_value(url)]
    if retrieved:
        block[properties["retrieved"]] = [day_value(retrieved)]
    if confidence is not None:
        block[properties["confidence"]] = [quantity_value(confidence)]
    if confidence_class:
        block[properties["confidence-class"]] = [
            item_value(ids["items"][f"confidence-class:{confidence_class}"])
        ]
    block[properties["licence"]] = [string_value(spdx or "unstamped")]
    block[properties["licence-tier"]] = [
        item_value(ids["items"][f"licence-tier:{licence_tier(spdx)}"])
    ]
    return block


def row_reference(ids: dict[str, Any], row: dict[str, str]) -> dict[str, list[dict[str, Any]]]:
    """The reference block a canonical row's own provenance columns project."""
    return reference_block(
        ids,
        stated_in=row.get("source", ""),
        source_query=row.get("source_query", ""),
        url=row.get("source_url", ""),
        retrieved=row.get("retrieved_at", ""),
        confidence=number(row.get("confidence:float", "")),
        spdx=row.get("license", ""),
    )


def synthetic_reference(
    ids: dict[str, Any], spec: dict[str, str], rubric: dict[str, Any]
) -> dict[str, list[dict[str, Any]]]:
    """A reference block the contract declares, with its confidence read from the rubric."""
    confidence_class = spec.get("confidenceClass", "")
    prior = rubric["classes"][confidence_class]["prior"] if confidence_class else None
    return reference_block(
        ids,
        stated_in=spec["statedIn"],
        url=spec.get("referenceUrl", ""),
        retrieved=SYNTHETIC_RETRIEVED,
        confidence=prior,
        confidence_class=confidence_class,
        spdx=spec["licence"],
    )


# ── writing the slice ────────────────────────────────────────────────────────


def identity_claims(
    ids: dict[str, Any],
    csid: str,
    row: dict[str, str],
    reference: list[dict[str, list[dict[str, Any]]]],
) -> list[dict[str, Any]]:
    """The anchor statement with its qualifiers, plus the identity statements.

    `instance of <class item>` is the anchor (`anchorStatement`): a node row has no
    single fact for its dimension columns to qualify, so the mapping designates one and
    hangs time and place on it. The identity statements share the anchor's reference
    block (`identity.resolution.referenceRule`) — unreferenced they would be refused at
    import, and a permissive-core export would then be unresolvable by its own key.
    """
    properties, items = ids["properties"], ids["items"]

    qualifiers: dict[str, list[dict[str, Any]]] = {}
    for column, key in (("time_start:int", "start-time"), ("time_end:int", "end-time")):
        value = number(row.get(column, ""))
        if value is not None:
            qualifiers[properties[key]] = [year_value(int(value))]
    latitude, longitude = number(row.get("lat:float", "")), number(row.get("lon:float", ""))
    # (0, 0) is the corpus's "no coordinate recorded" sentinel, not Null Island.
    if latitude is not None and longitude is not None and (latitude, longitude) != (0.0, 0.0):
        qualifiers[properties["coordinate-location"]] = [coordinate_value(latitude, longitude)]

    claims = [
        claim(
            properties["instance-of"],
            item_value(items[f"node-type:{node_type(csid)}"]),
            qualifiers=qualifiers or None,
            references=reference,
        ),
        claim(properties["csid"], string_value(csid), references=reference),
    ]
    for column, key in (("wikidata_qid", "wikidata-qid"), ("pinakes_id", "pinakes-id")):
        if row.get(column):
            claims.append(claim(properties[key], string_value(row[column]), references=reference))
    return claims


def edge_statement(
    ids: dict[str, Any],
    spec: dict[str, Any],
    row: dict[str, str],
    target: str,
    extra_references: list[dict[str, list[dict[str, Any]]]],
) -> dict[str, Any]:
    """One canonical edge, as a ranked statement on its start entity."""
    properties = ids["properties"]
    qualifiers: dict[str, list[dict[str, Any]]] = {}
    for column, key in (("time_start:int", "start-time"), ("time_end:int", "end-time")):
        value = number(row.get(column, ""))
        if value is not None:
            qualifiers[properties[key]] = [year_value(int(value))]
    weight = number(row.get("weight:float", ""))
    if weight is not None:
        qualifiers[properties["weight"]] = [quantity_value(weight)]
    # The edge's OWN identity, so two lexicon rows asserting one relation stay two claims.
    if row.get("pinakes_id"):
        qualifiers[properties["pinakes-id"]] = [string_value(row["pinakes_id"])]

    return claim(
        properties[spec["property"]],
        item_value(target),
        qualifiers=qualifiers or None,
        references=[row_reference(ids, row), *extra_references],
        rank=spec["rank"],
    )


def find_edge(edges: list[dict[str, str]], spec: dict[str, Any]) -> dict[str, str]:
    for row in edges:
        if row[":START_ID"] != spec["start"] or row[":END_ID"] != spec["end"]:
            continue
        if row[":TYPE"] != spec["edgeToken"]:
            continue
        if spec.get("pinakesId") and row.get("pinakes_id") != spec["pinakesId"]:
            continue
        return row
    raise SystemExit(f"hard-slice: no canonical edge for {spec['id']} — is build/corpus stale?")


def load_slice(
    wikibase: Wikibase, ids: dict[str, Any], mapping: dict[str, Any], rubric: dict[str, Any]
) -> dict[str, Any]:
    """Write the whole slice, in two passes, idempotently.

    Pass one creates the entities so every edge has a target to point at; pass two
    replaces each entity's content with its complete claim list (`clear`), so re-running
    the loader against a warm instance produces the same store rather than a second copy
    of every statement. `wbeditentity` merges by default, and a load that appends is a
    load whose second run quietly invalidates every count this slice reports.
    """
    spec = mapping["hardSlice"]
    nodes, edges = corpus_nodes(), corpus_edges()

    entity_map: dict[str, str] = {}
    for entity in spec["entities"]:
        csid = entity["csid"]
        row = nodes.get(csid)
        if entity["origin"] == "corpus" and row is None:
            raise SystemExit(f"hard-slice: {csid} is not in build/corpus — regenerate the export")
        label = ((row or {}).get("name") or entity.get("label") or csid)[:250]
        existing = wikibase.search_entity(label, "item")
        entity_map[csid] = existing or wikibase.edit_entity(
            {"labels": {"en": {"language": "en", "value": label}}}, new="item"
        )["id"]

    # A synthetic reference block that attaches to an existing statement rather than
    # introducing one — the "rescued by a freer source" case.
    extra_references: dict[str, list[dict[str, list[dict[str, Any]]]]] = {}
    for statement in spec["syntheticStatements"]:
        if "attachesTo" in statement:
            extra_references.setdefault(statement["attachesTo"], []).append(
                synthetic_reference(ids, statement["reference"], rubric)
            )

    claims_by_entity: dict[str, list[dict[str, Any]]] = {}
    written: list[dict[str, Any]] = []
    for entity in spec["entities"]:
        csid = entity["csid"]
        if entity["origin"] == "synthetic":
            # No corpus row, so no provenance of its own: it borrows the reference of
            # the statement that introduces it. An unreferenced identity statement would
            # be refused at import and the entity would then be unresolvable by its key.
            introducer = next(s for s in spec["syntheticStatements"] if s.get("value") == csid)
            reference = synthetic_reference(ids, introducer["reference"], rubric)
            claims_by_entity[csid] = identity_claims(ids, csid, {}, [reference])
        else:
            claims_by_entity[csid] = identity_claims(
                ids, csid, nodes[csid], [row_reference(ids, nodes[csid])]
            )

    for edge_spec in spec["corpusEdges"]:
        row = find_edge(edges, edge_spec)
        claims_by_entity[edge_spec["start"]].append(
            edge_statement(
                ids,
                edge_spec,
                row,
                entity_map[edge_spec["end"]],
                extra_references.get(edge_spec["id"], []),
            )
        )
        written.append(
            {
                "id": edge_spec["id"],
                "origin": "corpus",
                "rank": edge_spec["rank"],
                "references": 1 + len(extra_references.get(edge_spec["id"], [])),
            }
        )

    for statement in spec["syntheticStatements"]:
        if "attachesTo" in statement:
            written.append(
                {"id": statement["id"], "origin": "synthetic", "kind": "reference-block"}
            )
            continue
        claims_by_entity[statement["subject"]].append(
            claim(
                ids["properties"][statement["property"]],
                item_value(entity_map[statement["value"]]),
                references=[synthetic_reference(ids, statement["reference"], rubric)],
                rank=statement["rank"],
            )
        )
        written.append(
            {"id": statement["id"], "origin": "synthetic", "rank": statement["rank"], "references": 1}
        )

    statements = 0
    for entity in spec["entities"]:
        csid = entity["csid"]
        row = nodes.get(csid, {})
        wikibase.edit_entity(
            {
                "labels": {"en": {"language": "en", "value": ((row.get("name") or entity.get("label") or csid))[:250]}},
                "descriptions": {
                    "en": {
                        "language": "en",
                        "value": (
                            row.get("description")
                            or entity.get("description")
                            or f"{node_type(csid).replace('-', ' ')} in the pinakes corpus"
                        )[:250],
                    }
                },
                "claims": claims_by_entity[csid],
            },
            entity_id=entity_map[csid],
            clear=True,
        )
        statements += len(claims_by_entity[csid])

    return {"entities": entity_map, "statements": statements, "hardStatements": written}


# ── reading it back ──────────────────────────────────────────────────────────


def prefixes(concept: str) -> str:
    base = concept.rstrip("/")
    return "\n".join(
        [
            f"PREFIX wd: <{base}/entity/>",
            f"PREFIX wdt: <{base}/prop/direct/>",
            f"PREFIX p: <{base}/prop/>",
            f"PREFIX ps: <{base}/prop/statement/>",
            f"PREFIX pq: <{base}/prop/qualifier/>",
            f"PREFIX pr: <{base}/prop/reference/>",
            "PREFIX wikibase: <http://wikiba.se/ontology#>",
            "PREFIX prov: <http://www.w3.org/ns/prov#>",
            "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>",
        ]
    )


def render(template: str, ids: dict[str, Any], bindings: dict[str, str]) -> str:
    """The Python side of `renderWikibaseQuery` (scripts/wikibase-roundtrip.ts).

    Both substitute the same three placeholder forms into the same committed files. A
    placeholder that does not resolve raises here rather than returning an empty result
    set on the live instance, which is the failure mode a renamed property would have.
    """
    out = template.replace("{{PREFIXES}}", prefixes(ids["concept"]))
    for kind, table in (("P", ids["properties"]), ("Q", ids["items"]), ("V", bindings)):
        for key, value in table.items():
            out = out.replace(f"{{{{{kind}:{key}}}}}", value)
    if "{{" in out:
        unresolved = out[out.index("{{") : out.index("}}") + 2]
        raise SystemExit(f"hard-slice: unresolved placeholder {unresolved}")
    return out


def check(expect: dict[str, Any], rows: list[dict[str, Any]], ids: dict[str, Any]) -> list[str]:
    """Compare a result set against the contract's expectation. Failures, not exceptions."""
    failures: list[str] = []
    values = lambda var: [row[var]["value"] for row in rows if var in row]  # noqa: E731

    if "rows" in expect and len(rows) != expect["rows"]:
        failures.append(f"expected {expect['rows']} rows, got {len(rows)}")
    for var, count in expect.get("distinct", {}).items():
        seen = len(set(values(var)))
        if seen != count:
            failures.append(f"expected {count} distinct ?{var}, got {seen}")
    for want in expect.get("contains", []):
        needle = want["value"] if "value" in want else ids["items"][want["item"]]
        if not any(needle in value for value in values(want["var"])):
            failures.append(f"no ?{want['var']} contains {needle!r}")
    for want in expect.get("excludes", []):
        needle = want["value"] if "value" in want else ids["items"][want["item"]]
        if any(needle in value for value in values(want["var"])):
            failures.append(f"?{want['var']} unexpectedly contains {needle!r}")
    return failures


def run_cases(ids: dict[str, Any], mapping: dict[str, Any], endpoint: str) -> list[dict[str, Any]]:
    results = []
    for case in mapping["hardSlice"]["cases"]:
        queries = []
        for spec in case["queries"]:
            template = (REPO_ROOT / spec["query"]).read_text(encoding="utf-8")
            query = render(template, ids, spec.get("bindings", {}))
            rows = sparql_rows(query, endpoint=endpoint)
            failures = check(spec["expect"], rows, ids)
            queries.append(
                {
                    "query": spec["query"],
                    "bindings": spec.get("bindings", {}),
                    "rows": len(rows),
                    "results": [
                        {var: binding["value"] for var, binding in row.items()} for row in rows[:10]
                    ],
                    "failures": failures,
                    "passed": not failures,
                }
            )
        results.append(
            {
                "case": case["key"],
                "criterion": case["criterion"],
                "queries": queries,
                "passed": all(query["passed"] for query in queries),
            }
        )
    return results


def wait_for_projection(ids: dict[str, Any], endpoint: str, timeout: float) -> dict[str, Any]:
    """Block until the updater has projected the slice, then fall back to a reindex.

    Completion is a QUERY answering, not a triple count settling: the updater pauses on
    QLever retries and a count-based wait calls that finished. If the backlog is too
    slow, `wikibase-rebuild-qlever.sh` rebuilds the index from a bulk export, which
    chief/120 measured at fifty times the updater's throughput.
    """
    probe = (
        f"{prefixes(ids['concept'])}\nSELECT (COUNT(*) AS ?n) WHERE {{ "
        f"?s <{ids['concept'].rstrip('/')}/prop/direct/{ids['properties']['csid']}> ?csid }}"
    )
    started = time.monotonic()
    while time.monotonic() - started < timeout:
        rows = sparql_rows(probe, endpoint=endpoint)
        if rows and int(rows[0]["n"]["value"]) >= 6:
            return {"path": "updater", "seconds": round(time.monotonic() - started, 2)}
        time.sleep(2)
    subprocess.run([str(REPO_ROOT / "infra" / "wikibase-rebuild-qlever.sh")], check=True)
    return {"path": "reindex", "seconds": round(time.monotonic() - started, 2)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default=None)
    parser.add_argument("--concept", default=DEFAULT_CONCEPT)
    parser.add_argument("--sparql", default=DEFAULT_SPARQL)
    parser.add_argument("--ontology", default=str(ONTOLOGY))
    parser.add_argument("--out", default=str(ARTIFACT))
    parser.add_argument("--timeout", type=float, default=180.0, help="seconds to wait for projection")
    parser.add_argument("--query-only", action="store_true", help="skip the writes, just re-check")
    args = parser.parse_args()

    ontology_path = Path(args.ontology)
    if not ontology_path.exists():
        raise SystemExit(f"hard-slice: no {ontology_path} — run infra/wikibase-bootstrap-ontology.py first")
    ids = json.loads(ontology_path.read_text(encoding="utf-8"))
    mapping = json.loads((CONTRACTS / "wikibase-mapping.json").read_text(encoding="utf-8"))
    rubric = json.loads((CONTRACTS / "confidence-rubric.json").read_text(encoding="utf-8"))

    loaded: dict[str, Any] = {}
    projection: dict[str, Any] = {}
    if not args.query_only:
        if not (CORPUS / "nodes").is_dir():
            raise SystemExit("hard-slice: no build/corpus — run npx tsx scripts/export-for-engine.ts")
        wikibase = Wikibase(**({"api": args.api} if args.api else {}), concept=args.concept)
        wikibase.login()
        loaded = load_slice(wikibase, ids, mapping, rubric)
        projection = wait_for_projection(ids, args.sparql, args.timeout)

    cases = run_cases(ids, mapping, args.sparql)
    report = {
        "mappingVersion": mapping["version"],
        "ontologyFingerprint": ids.get("fingerprint", ""),
        "loaded": loaded,
        "projection": projection,
        "cases": cases,
        "passed": all(case["passed"] for case in cases),
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for case in cases:
        mark = "ok  " if case["passed"] else "FAIL"
        print(f"{mark} {case['case']}")
        for query in case["queries"]:
            print(f"       {Path(query['query']).name}: {query['rows']} rows")
            for failure in query["failures"]:
                print(f"         ! {failure}")
    print(f"hard-slice: {'PASS' if report['passed'] else 'FAIL'} → {out}")
    sys.exit(0 if report["passed"] else 1)


if __name__ == "__main__":
    main()
