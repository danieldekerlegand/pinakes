"""Load a representative corpus slice into the assessment Wikibase and measure it (US-2).

The slice is taken from the **canonical export** (`build/corpus`, produced by
`scripts/export-for-engine.ts`), not from the raw TSVs, so the rows loaded here are
byte-identical to the rows Neo4j holds. That is what makes the US-2 read benchmark a
comparison of *engines* rather than a comparison of two different datasets.

Slice = every `language` and `language-family` node, plus the endpoint nodes of the
cross-domain cultural-lineage edges (`pinakes_id` `cl-*`, which reach into
`archaeological-culture`, `culture` and `place`), plus every canonical edge whose two
endpoints both land inside that node set.

Writes:
  build/wikibase-us2/entity-map.json    csid -> Q-id, so later scripts can address items
  build/wikibase-us2/load-metrics.json  the measured throughput this story reports
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pinakes_engine.schema.license_gate import admission_for  # noqa: E402
from wikibase_client import (  # noqa: E402
    ApiError,
    Ontology,
    Wikibase,
    claim,
    coordinate_value,
    item_value,
    quantity_value,
    string_value,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
CORPUS = REPO_ROOT / "build" / "corpus"
OUT_DIR = REPO_ROOT / "build" / "wikibase-us2"

#: Node types loaded whole. Everything else enters only as a lineage endpoint.
CORE_NODE_TYPES = ("language", "language-family")

#: The cross-domain lineage slice is identified by the lexicon its rows came from.
LINEAGE_PREFIX = "cl-"

#: label -> datatype. Created once, then reused by label on every re-run.
PROPERTIES: dict[str, str] = {
    "csid": "external-id",
    "pinakes id": "external-id",
    "instance of": "wikibase-item",
    "Wikidata QID": "external-id",
    "start year": "quantity",
    "end year": "quantity",
    "coordinate location": "globe-coordinate",
    "licence": "string",
    "confidence": "quantity",
    "stated in": "string",
    "reference URL": "url",
    "retrieved at": "string",
    "point in time": "time",
    "applies to place": "wikibase-item",
    "licence-tier": "wikibase-item",
}

#: Canonical edge `:TYPE` -> the property label that carries it.
EDGE_PROPERTIES: dict[str, str] = {
    "DESCENDS_FROM": "descends from",
    "SPLIT_FROM": "split from",
    "INFLUENCED_BY": "influenced by",
    "ABSORBED_INTO": "absorbed into",
    "BORROWED_FROM": "borrowed from",
    "COGNATE_WITH": "cognate with",
    "DERIVED_FROM": "derived from",
    "SYNCRETIZED_WITH": "syncretized with",
}


def read_tsv(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle, delimiter="\t"))


def node_type(csid: str) -> str:
    parts = csid.split(":")
    return parts[1] if len(parts) > 2 else "entity"


def build_slice(
    corpus: Path, *, full: bool = False
) -> tuple[dict[str, dict[str, str]], list[dict[str, str]]]:
    """Build either the assessment slice or the complete resolved export."""
    all_nodes: dict[str, dict[str, str]] = {}
    for path in sorted((corpus / "nodes").glob("*.tsv")):
        for row in read_tsv(path):
            all_nodes[row["csid:ID"]] = row

    all_edges: list[dict[str, str]] = []
    for path in sorted((corpus / "edges").glob("*.tsv")):
        all_edges.extend(read_tsv(path))

    if full:
        wanted = set(all_nodes)
    else:
        wanted = {csid for csid in all_nodes if node_type(csid) in CORE_NODE_TYPES}
        for edge in all_edges:
            if edge.get("pinakes_id", "").startswith(LINEAGE_PREFIX):
                wanted.update({edge[":START_ID"], edge[":END_ID"]})

    nodes = {csid: all_nodes[csid] for csid in sorted(wanted) if csid in all_nodes}
    edges = [
        edge
        for edge in all_edges
        if edge[":START_ID"] in nodes and edge[":END_ID"] in nodes and edge[":TYPE"] in EDGE_PROPERTIES
    ]
    return nodes, edges


def number(text: str) -> float | None:
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def reference_block(
    row: dict[str, str], properties: dict[str, str], ontology: Ontology
) -> list[dict[str, list[dict[str, Any]]]]:
    """The provenance quartet, as a Wikibase reference block rather than four columns.

    This is the modelling claim D4 makes, applied: provenance stops being row-level
    metadata and becomes a property *of the statement it supports*.
    """
    block: dict[str, list[dict[str, Any]]] = {}
    citation = row.get("source_query") or row.get("source")
    if citation:
        block[properties["stated in"]] = [string_value(citation)]
    if row.get("source_url"):
        block[properties["reference URL"]] = [string_value(row["source_url"])]
    if row.get("retrieved_at"):
        block[properties["retrieved at"]] = [string_value(row["retrieved_at"])]
    confidence = number(row.get("confidence:float", ""))
    if confidence is not None:
        block[properties["confidence"]] = [quantity_value(confidence)]
    # The tier was selected at admission (117) and is materialized on every reference.
    tier = admission_for(row.get("license", "")).tier
    tier_item = ontology.classes.get(f"licence-tier:{tier}")
    if tier_item is None:
        tier_item = ontology.ensure_class(f"licence-tier:{tier}")
    block[properties["licence-tier"]] = [item_value(tier_item)]
    return [block]


def item_payload(row: dict[str, str], ontology: Ontology, properties: dict[str, str]) -> tuple[dict[str, Any], int]:
    csid = row["csid:ID"]
    label = (row.get("name") or csid).strip()[:250] or csid
    description = (row.get("description") or "").strip()[:250]
    if not description:
        description = f"{node_type(csid).replace('-', ' ')} in the pinakes corpus"

    references = reference_block(row, properties, ontology)
    claims: dict[str, list[dict[str, Any]]] = {}

    def add(property_label: str, value: dict[str, Any]) -> None:
        claims.setdefault(properties[property_label], []).append(
            claim(properties[property_label], value, references=references)
        )

    add("csid", string_value(csid))
    add("instance of", item_value(ontology.ensure_class(node_type(csid))))
    if row.get("pinakes_id"):
        add("pinakes id", string_value(row["pinakes_id"]))
    if row.get("wikidata_qid"):
        add("Wikidata QID", string_value(row["wikidata_qid"]))
    if row.get("license"):
        add("licence", string_value(row["license"]))
    for column, property_label in (("time_start:int", "start year"), ("time_end:int", "end year")):
        value = number(row.get(column, ""))
        if value is not None:
            add(property_label, quantity_value(int(value)))
    confidence = number(row.get("confidence:float", ""))
    if confidence is not None:
        add("confidence", quantity_value(confidence))
    latitude, longitude = number(row.get("lat:float", "")), number(row.get("lon:float", ""))
    # (0, 0) is the corpus's "no coordinate recorded" sentinel, not Null Island.
    if latitude is not None and longitude is not None and (latitude, longitude) != (0.0, 0.0):
        add("coordinate location", coordinate_value(latitude, longitude))

    payload = {
        "labels": {"en": {"language": "en", "value": label}},
        "descriptions": {"en": {"language": "en", "value": description}},
        "claims": [statement for group in claims.values() for statement in group],
    }
    return payload, len(payload["claims"])


def edge_payload(
    edges: list[dict[str, str]],
    entity_map: dict[str, str],
    ontology: Ontology,
    properties: dict[str, str],
) -> tuple[dict[str, Any], int]:
    statements = []
    for edge in edges:
        property_id = properties[EDGE_PROPERTIES[edge[":TYPE"]]]
        qualifiers: dict[str, list[dict[str, Any]]] = {}
        for column, property_label in (("time_start:int", "start year"), ("time_end:int", "end year")):
            value = number(edge.get(column, ""))
            if value is not None:
                qualifiers.setdefault(properties[property_label], []).append(quantity_value(int(value)))
        confidence = number(edge.get("confidence:float", ""))
        if confidence is not None:
            qualifiers.setdefault(properties["confidence"], []).append(quantity_value(confidence))
        statements.append(
            claim(
                property_id,
                item_value(entity_map[edge[":END_ID"]]),
                qualifiers=qualifiers or None,
                references=reference_block(edge, properties, ontology) or None,
            )
        )
    return {"claims": statements}, len(statements)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus", type=Path, default=CORPUS)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--api", default=None, help="MediaWiki API URL.")
    parser.add_argument("--concept", default=None, help="Wikibase concept URI.")
    parser.add_argument("--workers", type=int, default=4, help="Concurrent API writers.")
    parser.add_argument("--limit", type=int, default=0, help="Cap the node count (smoke runs).")
    parser.add_argument("--full", action="store_true", help="Load every node and resolved edge in the export.")
    args = parser.parse_args()

    if not (args.corpus / "nodes").is_dir():
        raise SystemExit(f"no canonical export at {args.corpus} — run `npx tsx scripts/export-for-engine.ts` first")

    nodes, edges = build_slice(args.corpus, full=args.full)
    if args.limit:
        keep = set(list(nodes)[: args.limit])
        nodes = {csid: nodes[csid] for csid in keep}
        edges = [edge for edge in edges if edge[":START_ID"] in nodes and edge[":END_ID"] in nodes]
    print(f"slice: {len(nodes)} nodes, {len(edges)} edges", flush=True)

    client_kwargs = {}
    if args.api:
        client_kwargs["api"] = args.api
    if args.concept:
        client_kwargs["concept"] = args.concept
    wikibase = Wikibase(**client_kwargs)
    wikibase.login()
    ontology = Ontology(wikibase)
    for label, datatype in PROPERTIES.items():
        ontology.ensure_property(label, datatype)
    for label in EDGE_PROPERTIES.values():
        ontology.ensure_property(label, "wikibase-item")
    properties = ontology.properties
    for csid in nodes:
        ontology.ensure_class(node_type(csid))
    print(f"ontology: {len(properties)} properties, {len(ontology.classes)} class items", flush=True)

    entity_map: dict[str, str] = {}
    counters = {"item_statements": 0, "edge_statements": 0}
    lock = threading.Lock()

    def create(csid: str) -> None:
        payload, statement_count = item_payload(nodes[csid], ontology, properties)
        try:
            entity = wikibase.edit_entity(payload, new="item")
        except ApiError as exc:
            # Wikibase enforces (label, description) uniqueness per language; two corpus
            # rows can legitimately share both. Disambiguate with the csid, which cannot.
            if exc.code not in {"modification-failed", "failed-save"}:
                raise
            payload["descriptions"]["en"]["value"] = f"{payload['descriptions']['en']['value']} ({csid})"[:250]
            entity = wikibase.edit_entity(payload, new="item")
        with lock:
            entity_map[csid] = entity["id"]
            counters["item_statements"] += statement_count

    items_started = time.monotonic()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(create, nodes))
    items_elapsed = time.monotonic() - items_started
    print(f"items: {len(entity_map)} in {items_elapsed:.1f}s", flush=True)

    # Edges are a second pass because a statement cannot reference an item that does
    # not exist yet; grouping by subject keeps it to one edit per item, not per edge.
    by_subject: dict[str, list[dict[str, str]]] = {}
    for edge in edges:
        by_subject.setdefault(edge[":START_ID"], []).append(edge)

    def link(csid: str) -> None:
        payload, statement_count = edge_payload(
            by_subject[csid], entity_map, ontology, properties
        )
        wikibase.edit_entity(payload, entity_id=entity_map[csid])
        with lock:
            counters["edge_statements"] += statement_count

    edges_started = time.monotonic()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(link, by_subject))
    edges_elapsed = time.monotonic() - edges_started

    total_elapsed = items_elapsed + edges_elapsed
    total_statements = counters["item_statements"] + counters["edge_statements"]
    metrics = {
        "mode": "full" if args.full else "slice",
        "workers": args.workers,
        "nodes": len(entity_map),
        "nodes_by_type": {
            kind: sum(node_type(csid) == kind for csid in entity_map)
            for kind in sorted({node_type(csid) for csid in entity_map})
        },
        "edges": len(edges),
        "edges_by_type": {
            kind: sum(edge[":TYPE"] == kind for edge in edges)
            for kind in sorted({edge[":TYPE"] for edge in edges})
        },
        "edit_requests": len(entity_map) + len(by_subject),
        "statements": total_statements,
        "item_statements": counters["item_statements"],
        "edge_statements": counters["edge_statements"],
        "items_seconds": round(items_elapsed, 3),
        "edges_seconds": round(edges_elapsed, 3),
        "wall_clock_seconds": round(total_elapsed, 3),
        "items_per_second": round(len(entity_map) / items_elapsed, 2) if items_elapsed else None,
        "statements_per_second": round(total_statements / total_elapsed, 2) if total_elapsed else None,
        "edits_per_second": round((len(entity_map) + len(by_subject)) / total_elapsed, 2) if total_elapsed else None,
    }

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "entity-map.json").write_text(json.dumps(entity_map, indent=2, sort_keys=True) + "\n")
    (args.out / "property-map.json").write_text(json.dumps({"properties": properties, "classes": ontology.classes}, indent=2, sort_keys=True) + "\n")
    (args.out / "load-metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
