"""The Wikibase -> RDF projection, shared by the updater and the bulk exporter.

Both paths MUST emit the same triples for the same entity: a rebuilt index that
disagrees with what the updater would have written is a silent corruption that only
surfaces as a query returning the wrong answer months later. Keeping one
implementation is the cheapest guarantee available.

Namespaces are rooted on the deployment's own concept URI rather than on
`wikidata.org`, because this store is not Wikidata and a URI that claims otherwise is
a provenance lie waiting to be exported.
"""

from __future__ import annotations

import hashlib
import json
import os
from typing import Any

CONCEPT_URI = os.environ.get("WIKIBASE_CONCEPT_URI", "http://localhost:8181").rstrip("/")

# The Wikidata-shaped namespace family, rooted on this deployment.
NS_ENTITY = f"{CONCEPT_URI}/entity/"
NS_STATEMENT = f"{CONCEPT_URI}/entity/statement/"
NS_REFERENCE = f"{CONCEPT_URI}/reference/"
NS_VALUE = f"{CONCEPT_URI}/value/"
NS_DIRECT = f"{CONCEPT_URI}/prop/direct/"
NS_PROP = f"{CONCEPT_URI}/prop/"
NS_STATEMENT_PROP = f"{CONCEPT_URI}/prop/statement/"
NS_STATEMENT_VALUE = f"{CONCEPT_URI}/prop/statement/value/"
NS_QUALIFIER = f"{CONCEPT_URI}/prop/qualifier/"
NS_REFERENCE_PROP = f"{CONCEPT_URI}/prop/reference/"

WB = "http://wikiba.se/ontology#"
PROV_DERIVED = "http://www.w3.org/ns/prov#wasDerivedFrom"
RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label"
SCHEMA_DESCRIPTION = "http://schema.org/description"
SKOS_ALT_LABEL = "http://www.w3.org/2004/02/skos/core#altLabel"
XSD = "http://www.w3.org/2001/XMLSchema#"
GEO_WKT = "http://www.opengis.net/ont/geosparql#wktLiteral"

RANK_IRI = {
    "preferred": f"{WB}PreferredRank",
    "normal": f"{WB}NormalRank",
    "deprecated": f"{WB}DeprecatedRank",
}


def iri(value: str) -> str:
    return f"<{value}>"


def literal(value: str, language: str | None = None, datatype: str | None = None) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r")
    suffix = f"@{language}" if language else f"^^<{datatype}>" if datatype else ""
    return f'"{escaped}"{suffix}'


def statement_iri(statement_id: str) -> str:
    """`Q5$AB-CD` -> the Wikidata-style statement node URI (`$` is not URI-safe)."""
    return NS_STATEMENT + statement_id.replace("$", "-")


def value_node_iri(*parts: str) -> str:
    digest = hashlib.sha1("\u0000".join(parts).encode()).hexdigest()
    return NS_VALUE + digest


def xsd_moment(moment: str) -> str:
    """`+1492-00-00T00:00:00Z` -> `+1492-01-01T00:00:00Z`.

    Wikibase encodes a year-precision date with month and day `00`, which is not a
    legal `xsd:dateTime`. Measured against QLever, the unmunged form silently loses
    its datatype (it lands as a plain string, so every temporal `FILTER` misses it),
    and the same value is sometimes coerced to `xsd:gYear` instead — two different
    wrong answers for one convention. Wikidata's own RDF munger does this rewrite for
    the same reason.
    """
    head, separator, tail = moment.partition("T")
    sign = "-" if head.startswith("-") else ""
    year, _, rest = head.lstrip("+-").partition("-")
    month, _, day = rest.partition("-")
    return f"{sign}{year}-{month if month != '00' else '01'}-{day if day != '00' else '01'}{separator}{tail}"


def simple_term(datavalue: dict[str, Any]) -> str | None:
    """The one RDF term a snak projects into `wdt:`/`ps:`/`pq:`/`pr:` position."""
    datatype = datavalue.get("type")
    raw = datavalue.get("value")
    if datatype == "wikibase-entityid" and isinstance(raw, dict):
        entity_id = raw.get("id")
        return iri(NS_ENTITY + entity_id) if entity_id else None
    if datatype == "quantity" and isinstance(raw, dict):
        amount = str(raw.get("amount", "")).lstrip("+")
        return literal(amount, datatype=f"{XSD}decimal") if amount else None
    if datatype == "time" and isinstance(raw, dict):
        moment = str(raw.get("time", ""))
        return literal(xsd_moment(moment), datatype=f"{XSD}dateTime") if moment else None
    if datatype == "globecoordinate" and isinstance(raw, dict):
        latitude, longitude = raw.get("latitude"), raw.get("longitude")
        if latitude is None or longitude is None:
            return None
        return literal(f"Point({longitude} {latitude})", datatype=GEO_WKT)
    if datatype == "monolingualtext" and isinstance(raw, dict):
        return literal(str(raw.get("text", "")), language=str(raw.get("language", "en")))
    if isinstance(raw, str):
        return literal(raw)
    return None


def snak_term(snak: dict[str, Any]) -> str | None:
    if snak.get("snaktype") != "value":
        return None
    return simple_term(snak.get("datavalue", {}))


def value_node_triples(subject: str, property_id: str, snak: dict[str, Any]) -> list[str]:
    """Coordinates get a value node so latitude/longitude stay numerically filterable.

    A `geo:wktLiteral` is the faithful truthy projection but is opaque to a plain
    numeric `FILTER`, so the atlas's bounding-box question would be unanswerable
    without this. Wikidata solves it the same way (`wikibase:geoLatitude`).
    """
    if snak.get("snaktype") != "value":
        return []
    datavalue = snak.get("datavalue", {})
    if datavalue.get("type") != "globecoordinate":
        return []
    raw = datavalue.get("value", {})
    latitude, longitude = raw.get("latitude"), raw.get("longitude")
    if latitude is None or longitude is None:
        return []
    node = iri(value_node_iri("coord", str(latitude), str(longitude)))
    return [
        f"{subject} {iri(NS_STATEMENT_VALUE + property_id)} {node} .",
        f"{node} {iri(WB + 'geoLatitude')} {literal(str(latitude), datatype=f'{XSD}double')} .",
        f"{node} {iri(WB + 'geoLongitude')} {literal(str(longitude), datatype=f'{XSD}double')} .",
    ]


def reference_triples(statement: str, reference: dict[str, Any]) -> list[str]:
    """Reference blocks are content-addressed, exactly as Wikibase hashes them."""
    reference_hash = reference.get("hash") or hashlib.sha1(json.dumps(reference, sort_keys=True).encode()).hexdigest()
    node = iri(NS_REFERENCE + reference_hash)
    triples = [f"{statement} {iri(PROV_DERIVED)} {node} ."]
    for property_id, snaks in reference.get("snaks", {}).items():
        for snak in snaks:
            term = snak_term(snak)
            if term:
                triples.append(f"{node} {iri(NS_REFERENCE_PROP + property_id)} {term} .")
    return triples


def best_rank(claims: list[dict[str, Any]]) -> str:
    """Wikibase's truthy rule: preferred if any is preferred, else normal. Never deprecated."""
    return "preferred" if any(claim.get("rank") == "preferred" for claim in claims) else "normal"


def entity_triples(entity: dict[str, Any]) -> list[str]:
    entity_id = entity["id"]
    subject = iri(NS_ENTITY + entity_id)
    triples: list[str] = []
    for field, predicate in (("labels", RDFS_LABEL), ("descriptions", SCHEMA_DESCRIPTION)):
        for language, text in entity.get(field, {}).items():
            triples.append(f"{subject} {iri(predicate)} {literal(text['value'], language)} .")
    for language, aliases in entity.get("aliases", {}).items():
        for alias in aliases:
            triples.append(f"{subject} {iri(SKOS_ALT_LABEL)} {literal(alias['value'], language)} .")

    for property_id, claims in entity.get("claims", {}).items():
        truthy_rank = best_rank(claims)
        for claim in claims:
            statement_id = claim.get("id")
            if not statement_id:
                continue
            statement = iri(statement_iri(statement_id))
            rank = claim.get("rank", "normal")
            mainsnak = claim.get("mainsnak", {})
            term = snak_term(mainsnak)

            triples.append(f"{subject} {iri(NS_PROP + property_id)} {statement} .")
            triples.append(f"{statement} {iri(WB + 'rank')} {iri(RANK_IRI.get(rank, RANK_IRI['normal']))} .")
            if term:
                triples.append(f"{statement} {iri(NS_STATEMENT_PROP + property_id)} {term} .")
                # Truthy triples carry only the best-ranked claims, so a deprecated
                # claim stays queryable through `p:` without polluting `wdt:`.
                if rank == truthy_rank:
                    triples.append(f"{subject} {iri(NS_DIRECT + property_id)} {term} .")
            triples.extend(value_node_triples(statement, property_id, mainsnak))

            for qualifier_property, snaks in claim.get("qualifiers", {}).items():
                for snak in snaks:
                    qualifier_term = snak_term(snak)
                    if qualifier_term:
                        triples.append(f"{statement} {iri(NS_QUALIFIER + qualifier_property)} {qualifier_term} .")
            for reference in claim.get("references", []):
                triples.extend(reference_triples(statement, reference))
    return triples
