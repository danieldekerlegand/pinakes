"""Exercise statements + qualifiers + references + ranks on a case TSV handles badly (US-2).

The case is the **Proto-Indo-European homeland**, and it is not a hypothetical: the
corpus already fails on it, verifiably.

  * `data/source/lexicons/urheimat-hypotheses.tsv` carries four competing homeland
    hypotheses for Indo-European, each with its own place, time window, sources and
    scholarly consensus level.
  * `data/source/lexicons/families.tsv` gives each family exactly one `region` column,
    so it cannot hold four answers. The `indo_european` row's `region` is therefore
    **blank** — the corpus resolves the disagreement by dropping the fact.
  * The canonical export emits the hypotheses as nodes but **zero** edges connect any
    of them to the family they are hypotheses about. `competing_hypotheses` is a JSON
    array of ids inside a cell: a relation every reader has to re-parse by hand.

Wikibase models the same four claims as four ranked statements on one item, each
qualified by its time window and place and each carrying its own reference block. This
script writes them, waits for the updater, and proves three things with SPARQL:

  1. the truthy projection returns the *one* best-ranked answer, so a consumer that
     wants a single homeland still gets one — without the corpus deleting the rest;
  2. the full statement model returns all four with place, time, source and rank;
  3. the deprecated claims stay addressable rather than lost.

Run: python3 infra/wikibase-statement-model.py
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from wikibase_client import (  # noqa: E402
    DEFAULT_CONCEPT,
    Ontology,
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
LEXICONS = REPO_ROOT / "data" / "source" / "lexicons"
CORPUS = REPO_ROOT / "build" / "corpus"
OUT_DIR = REPO_ROOT / "build" / "wikibase-us2"

SUBJECT_CSID = "cs:language-family:indo_european"
FAMILY_ID = "indo-european"

#: Consensus level -> Wikibase rank. The corpus already records the level; ranks give
#: it somewhere to *mean* something instead of sitting in a column nobody reads.
def rank_for(consensus: float) -> str:
    if consensus >= 0.8:
        return "preferred"
    if consensus >= 0.3:
        return "normal"
    return "deprecated"


EXTRA_PROPERTIES = {
    "homeland": "globe-coordinate",
    "scholarly consensus": "quantity",
}


def read_hypotheses() -> list[dict[str, str]]:
    with (LEXICONS / "urheimat-hypotheses.tsv").open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    selected = [row for row in rows if row["language_family_id"] == FAMILY_ID]
    return sorted(selected, key=lambda row: -float(row["scholarly_consensus_level"] or 0))


def hypothesis_edges(corpus: Path) -> int:
    """How many canonical edges connect a hypothesis node to anything. Counted, not asserted."""
    total = 0
    for path in sorted((corpus / "edges").glob("*.tsv")):
        with path.open(newline="", encoding="utf-8") as handle:
            total += sum(
                1
                for row in csv.DictReader(handle, delimiter="\t")
                if "urheimat-hypothesis" in row[":START_ID"] or "urheimat-hypothesis" in row[":END_ID"]
            )
    return total


def family_region() -> str:
    """What `families.tsv` can say about the same fact — the counterfactual, read live."""
    with (LEXICONS / "families.tsv").open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            if row["id"] in {"indo_european", "indo_european__indo_european"}:
                return row.get("region", "")
    return ""


def prefixes(concept: str) -> str:
    return f"""PREFIX wd: <{concept}/entity/>
PREFIX wdt: <{concept}/prop/direct/>
PREFIX p: <{concept}/prop/>
PREFIX ps: <{concept}/prop/statement/>
PREFIX psv: <{concept}/prop/statement/value/>
PREFIX pq: <{concept}/prop/qualifier/>
PREFIX pr: <{concept}/prop/reference/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX prov: <http://www.w3.org/ns/prov#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--corpus", type=Path, default=CORPUS)
    parser.add_argument("--concept", default=DEFAULT_CONCEPT)
    parser.add_argument("--timeout", type=float, default=900)
    args = parser.parse_args()

    entity_map = json.loads((args.out / "entity-map.json").read_text())
    ontology_state = json.loads((args.out / "property-map.json").read_text())

    hypotheses = read_hypotheses()
    if not hypotheses:
        raise SystemExit("no Indo-European urheimat hypotheses found")

    wikibase = Wikibase(concept=args.concept)
    wikibase.login()
    ontology = Ontology(wikibase)
    ontology.properties.update(ontology_state["properties"])
    ontology.classes.update(ontology_state["classes"])
    for label, datatype in EXTRA_PROPERTIES.items():
        ontology.ensure_property(label, datatype)
    properties = ontology.properties

    subject = entity_map.get(SUBJECT_CSID)
    if subject is None:
        entity = wikibase.edit_entity(
            {
                "labels": {"en": {"language": "en", "value": "Indo-European"}},
                "descriptions": {"en": {"language": "en", "value": f"language family ({SUBJECT_CSID})"}},
                "claims": [claim(properties["csid"], string_value(SUBJECT_CSID))],
            },
            new="item",
        )
        subject = entity["id"]
        entity_map[SUBJECT_CSID] = subject
        (args.out / "entity-map.json").write_text(json.dumps(entity_map, indent=2, sort_keys=True) + "\n")

    # Place P is a real item, not a string in a cell: that is the whole difference.
    places: dict[str, str] = {}
    statements = []
    written = []
    for row in hypotheses:
        region = row["proposed_region"]
        if region not in places:
            label = f"pinakes place: {region}"
            existing = wikibase.search_entity(label, "item")
            if existing is None:
                existing = wikibase.edit_entity(
                    {
                        "labels": {"en": {"language": "en", "value": label}},
                        "descriptions": {"en": {"language": "en", "value": f"Proposed urheimat region {region}."}},
                    },
                    new="item",
                )["id"]
            places[region] = existing

        coordinates = json.loads(row["proposed_coordinates"])
        consensus = float(row["scholarly_consensus_level"])
        rank = rank_for(consensus)
        sources = json.loads(row["sources"])
        statements.append(
            claim(
                properties["homeland"],
                coordinate_value(coordinates["lat"], coordinates["lng"]),
                qualifiers={
                    properties["applies to place"]: [item_value(places[region])],
                    properties["point in time"]: [year_value(int(row["time_range_start"]))],
                    properties["start year"]: [quantity_value(int(row["time_range_start"]))],
                    properties["end year"]: [quantity_value(int(row["time_range_end"]))],
                    properties["scholarly consensus"]: [quantity_value(consensus)],
                },
                # One reference block per source: two scholars asserting the same claim
                # are two references on one statement, not two rows that have to be deduped.
                references=[{properties["stated in"]: [string_value(source)]} for source in sources],
                rank=rank,
            )
        )
        written.append(
            {
                "hypothesis": row["hypothesis_name"],
                "place": region,
                "coordinates": coordinates,
                "time_range": [int(row["time_range_start"]), int(row["time_range_end"])],
                "consensus": consensus,
                "rank": rank,
                "sources": sources,
            }
        )

    wikibase.edit_entity({"claims": statements}, entity_id=subject)
    print(f"wrote {len(statements)} ranked homeland statements to {subject}", flush=True)

    head = prefixes(args.concept)
    homeland, applies_to = properties["homeland"], properties["applies to place"]
    start_year, end_year = properties["start year"], properties["end year"]
    stated_in, consensus_property = properties["stated in"], properties["scholarly consensus"]

    truthy_query = head + f"SELECT ?coordinate WHERE {{ wd:{subject} wdt:{homeland} ?coordinate }}"
    full_query = head + f"""
SELECT ?rank ?coordinate ?placeLabel ?from ?to ?consensus ?source WHERE {{
  wd:{subject} p:{homeland} ?statement .
  ?statement ps:{homeland} ?coordinate ;
             wikibase:rank ?rank ;
             pq:{applies_to} ?place ;
             pq:{start_year} ?from ;
             pq:{end_year} ?to ;
             pq:{consensus_property} ?consensus .
  ?place rdfs:label ?placeLabel .
  ?statement prov:wasDerivedFrom ?reference .
  ?reference pr:{stated_in} ?source .
}} ORDER BY DESC(?consensus) ?source"""
    deprecated_query = head + f"""
SELECT ?placeLabel ?consensus WHERE {{
  wd:{subject} p:{homeland} ?statement .
  ?statement wikibase:rank wikibase:DeprecatedRank ;
             pq:{applies_to} ?place ;
             pq:{consensus_property} ?consensus .
  ?place rdfs:label ?placeLabel .
}}"""

    deadline = time.monotonic() + args.timeout
    while True:
        truthy = sparql_rows(truthy_query)
        full = sparql_rows(full_query)
        if truthy and full:
            break
        if time.monotonic() > deadline:
            raise SystemExit("statements did not reach QLever before the timeout")
        time.sleep(5)
    deprecated = sparql_rows(deprecated_query)

    def value(binding: dict[str, Any], name: str) -> Any:
        return binding[name]["value"] if name in binding else None

    result = {
        "subject": subject,
        "subject_csid": SUBJECT_CSID,
        "statements_written": written,
        "tsv_counterfactual": {
            "families_tsv_region_for_indo_european": family_region(),
            "hypothesis_rows_in_lexicon": len(hypotheses),
            "canonical_export_edges_linking_hypotheses_to_the_family": hypothesis_edges(args.corpus),
        },
        "truthy_answers": [value(binding, "coordinate") for binding in truthy],
        "full_statement_rows": [
            {
                "rank": value(binding, "rank").rsplit("#", 1)[-1],
                "coordinate": value(binding, "coordinate"),
                "place": value(binding, "placeLabel"),
                "from": value(binding, "from"),
                "to": value(binding, "to"),
                "consensus": value(binding, "consensus"),
                "source": value(binding, "source"),
            }
            for binding in full
        ],
        "deprecated_claims_still_addressable": [
            {"place": value(binding, "placeLabel"), "consensus": value(binding, "consensus")}
            for binding in deprecated
        ],
    }
    result["distinct_claims_in_full_model"] = len({row["place"] for row in result["full_statement_rows"]})

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "statement-model.json").write_text(json.dumps(result, indent=2) + "\n")

    print(f"truthy answers (best rank only): {len(result['truthy_answers'])}")
    print(f"full model rows (claim x reference): {len(result['full_statement_rows'])}")
    print(f"distinct competing claims retained: {result['distinct_claims_in_full_model']}")
    print(f"deprecated but still addressable: {len(result['deprecated_claims_still_addressable'])}")
    print(f"families.tsv region for indo_european: {family_region()!r}")


if __name__ == "__main__":
    main()
