"""Everything the corpus says about one record, for its own page.

Every lexicon row carries the same kinds of cell: text, years, lists, a place, the ids
of other records, and where it all came from. So one reading serves every kind of
record, and a new column shows up without a change here. The ids are followed in both
directions: a record also lists the ones that name it.

Nothing is filled in. A cell with no value is left out, an id that no record has is
given as the text it is, and a record with no source says so by having none.
"""

from __future__ import annotations

import json
import re
import threading
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from pinakes_contracts.lexicon_mapping import document as lexicon_mapping

from pinakes.analytics.quality import license_tier_of
from pinakes.analytics.tsv import cell, read_tsv
from pinakes.lexicons.entity import ENTITY_DOMAINS, stable_entity_id

Row = dict[str, str]


@dataclass(frozen=True, slots=True)
class Kind:
    label: str
    plural: str
    file: str
    name: str = "name"


KINDS: dict[str, Kind] = {
    "language": Kind("Language", "Languages", "languages.tsv"),
    "language-family": Kind("Language family", "Language families", "families.tsv"),
    "civilization": Kind("Civilization", "Civilizations", "civilizations.tsv"),
    "culture-profile": Kind("Culture", "Cultures", "culture-profiles.tsv"),
    "archaeological-culture": Kind(
        "Archaeological culture",
        "Archaeological cultures",
        "archaeological-cultures.tsv",
    ),
    "archaeological-site": Kind(
        "Archaeological site", "Archaeological sites", "archaeological-sites.tsv"
    ),
    "settlement": Kind("Settlement", "Settlements", "settlements.tsv"),
    "deity": Kind("Deity", "Deities", "deities.tsv"),
    "religion": Kind("Religion", "Religions", "religions.tsv"),
    "myth-motif": Kind("Myth motif", "Myth motifs", "myth-motifs.tsv"),
    "cuisine": Kind("Cuisine", "Cuisines", "cuisines.tsv"),
    "cuisine-item": Kind("Dish", "Dishes", "cuisine-items.tsv"),
    "cooking-technique": Kind(
        "Cooking technique", "Cooking techniques", "cooking-techniques.tsv"
    ),
    "foodway-event": Kind("Foodway", "Foodways", "foodway-events.tsv"),
    "trade-good": Kind("Trade good", "Trade goods", "trade-goods.tsv"),
    "trade-route": Kind("Trade route", "Trade routes", "trade-routes.tsv"),
    "migration-route": Kind("Migration", "Migrations", "migration-routes.tsv"),
    "writing-system": Kind("Writing system", "Writing systems", "writing-systems.tsv"),
    "literary-tradition": Kind(
        "Literary tradition", "Literary traditions", "literary-traditions.tsv"
    ),
    "literary-work": Kind(
        "Literary work", "Literary works", "literary-works.tsv", "title"
    ),
    "music-tradition": Kind(
        "Music tradition", "Music traditions", "music-traditions.tsv"
    ),
    "musical-instrument": Kind(
        "Musical instrument", "Musical instruments", "musical-instruments.tsv"
    ),
    "dance-tradition": Kind(
        "Dance tradition", "Dance traditions", "dance-traditions.tsv"
    ),
    "art-tradition": Kind("Art tradition", "Art traditions", "art-traditions.tsv"),
    "architectural-style": Kind(
        "Architectural style", "Architectural styles", "architectural-styles.tsv"
    ),
    "kinship-system": Kind(
        "Kinship system", "Kinship systems", "kinship-systems.tsv", "system_type"
    ),
    "innovation": Kind("Innovation", "Innovations", "innovations.tsv"),
    "haplogroup": Kind("Haplogroup", "Haplogroups", "haplogroups.tsv"),
    "battle": Kind("Battle", "Battles", "battles.tsv"),
    "urheimat-hypothesis": Kind(
        "Homeland hypothesis",
        "Homeland hypotheses",
        "urheimat-hypotheses.tsv",
        "hypothesis_name",
    ),
}

#: What the rows of `migration-routes.tsv` that are no migration are called. The table
#: holds every kind of journey, and a trade route is not people moving house.
ROUTE_KINDS = {
    "trade": "Trade route",
    "maritime": "Sea route",
    "conquest": "Conquest",
    "invasion": "Invasion",
    "colonization": "Colonization",
}

#: The columns whose cells are ids of another kind of record.
REFERENCES: dict[str, str] = {
    "language_id": "language",
    "language_ids": "language",
    "associated_language_ids": "language",
    "associated_languages": "language",
    "parent_language_id": "language",
    "family_id": "language-family",
    "language_family_id": "language-family",
    "associated_language_family_ids": "language-family",
    "civilization_id": "civilization",
    "associated_civilization_ids": "civilization",
    "associated_civilizations": "civilization",
    "culture_id": "archaeological-culture",
    "associated_culture_ids": "archaeological-culture",
    "archaeological_culture_id": "archaeological-culture",
    "predecessor_culture_ids": "archaeological-culture",
    "successor_culture_ids": "archaeological-culture",
    "culture_profile_ids": "culture-profile",
    "notable_settlements": "settlement",
    "associated_religion_ids": "religion",
    "syncretism_links": "deity",
    "associated_deity_ids": "deity",
    "deity_pantheon": "deity",
    "cuisine_id": "cuisine",
    "associated_cuisine_id": "cuisine",
    "trade_routes": "trade-route",
    "traded_goods": "trade-good",
    "associated_route_id": "migration-route",
    "writing_system": "writing-system",
    "writing_systems": "writing-system",
    "parent_system_id": "writing-system",
    "associated_writing_system_ids": "writing-system",
    "tradition_id": "literary-tradition",
    "associated_literary_tradition_ids": "literary-tradition",
    "associated_tradition_ids": "music-tradition",
    "related_traditions": "music-tradition",
    "associated_music_tradition_ids": "music-tradition",
    "instruments": "musical-instrument",
    "associated_art_tradition_ids": "art-tradition",
    "associated_architectural_style_ids": "architectural-style",
    "haplogroup_ids": "haplogroup",
    "probable_haplogroups": "haplogroup",
    "related_innovations": "innovation",
    "diffusion_path": "culture-profile",
    "competing_hypotheses": "urheimat-hypothesis",
}

#: `parent_id` names a record of the row's own kind.
OWN_PARENT = "parent_id"

#: What a link is called where the kind of record it leads to does not say it.
RELATIONS = {
    "predecessor_culture_ids": "Came after",
    "successor_culture_ids": "Followed by",
    "syncretism_links": "Comparable deities",
    "deity_pantheon": "Pantheon",
    "related_traditions": "Related traditions",
    "related_innovations": "Related innovations",
    "notable_settlements": "Notable settlements",
    "parent_language_id": "Parent language",
    "parent_system_id": "Derived from",
    "probable_haplogroups": "Probable haplogroups",
    "diffusion_path": "Spread through",
    "competing_hypotheses": "Other proposals",
}
#: The links back along those, where the way back means something else.
WAYS_BACK = {
    "parent_id": "Branches",
    "parent_language_id": "Daughter languages",
    "parent_system_id": "Scripts derived from it",
    "syncretism_links": "Comparable deities",
    "related_traditions": "Related traditions",
    "related_innovations": "Related innovations",
    "competing_hypotheses": "Other proposals",
    # Both ends of a succession are written down, each on its own side.
    "predecessor_culture_ids": "Followed by",
    "successor_culture_ids": "Came after",
}
HEADINGS = {
    "abandoned_year": "Left empty in",
    "alternate_names": "Also called",
    "associated_language_changes": "What it did to languages",
    "atu_index": "Number in the index of folk motifs",
    "belligerents": "Who fought",
    "building_types": "Buildings",
    "burial_practices": "Burials",
    "casualties_estimate": "Dead and wounded",
    "category": "Kind",
    "character_count": "Number of signs",
    "consequences": "What came of it",
    "construction_materials": "Made of",
    "controlling_powers": "Held by",
    "costumes": "Dress",
    "cultural_impact": "What it changed",
    "cultural_significance": "What it is for",
    "dance_type": "Kind",
    "date_published": "Published",
    "descent_rule": "Descent",
    "destination_region": "Reached",
    "direction": "Written",
    "domain": "Watches over",
    "economic_impact": "What it did",
    "economic_significance": "Why it mattered",
    "endangerment_status": "Endangerment",
    "example_narratives": "Where it is told",
    "examples": "Where it is told",
    "excavation_status": "How much has been dug",
    "findings": "What was found",
    "food_item": "Food",
    "food_type": "Kind",
    "genre": "Kind",
    "genre_focus": "Kinds of writing",
    "geographic_distribution": "Told in",
    "geographic_origin": "First found in",
    "glottocode": "Code in Glottolog",
    "haplogroup_type": "Passed down by",
    "influences": "Influenced by",
    "instrument_family": "Kind",
    "is_active": "Still in use",
    "iso639_1": "Two-letter code (ISO 639-1)",
    "iso639_2": "Three-letter code (ISO 639)",
    "key_cities": "Cities",
    "key_features": "Known by",
    "key_movements": "Movements",
    "key_proponents": "Put forward by",
    "key_themes": "Themes",
    "material_culture_traits": "What they left",
    "mechanism": "How it traveled",
    "modern_name": "Name today",
    "motif_type": "Kind",
    "native_speakers": "First-language speakers",
    "notable_authors": "Authors",
    "notable_examples": "Examples",
    "notable_features": "Known for",
    "origin_region": "Where it began",
    "original_script": "Written in",
    "pantheon": "Mythology",
    "peak_population": "Most people it had",
    "playing_technique": "Played",
    "political_structure": "Kind of state",
    "population": "People",
    "population_estimate": "People, roughly",
    "pottery_style": "Pottery",
    "probable_language_family": "Family of its language, probably",
    "proposed_region": "Homeland",
    "region_of_origin": "Where it began",
    "religion_type": "Kind",
    "residence_rule": "Where a couple lives",
    "rhythmic_patterns": "Rhythms",
    "ritual_practices": "Practices",
    "route_type": "By",
    "sample_characters": "A few of its signs",
    "scholarly_consensus_level": "What scholars make of it",
    "significance": "Why it matters",
    "site_type": "Kind",
    "social_organization": "Kind of society",
    "style_period": "Period",
    "subsistence_pattern": "Lived by",
    "subsistence_type": "Way of life",
    "taxonomic_level": "Kind",
    "technology_level": "Main material for tools",
    "terminology": "Words for kin",
    "total_speakers": "Speakers",
    "type": "Kind",
    "unicode_block": "Section of Unicode",
    "urbanism_level": "Largest kind of settlement",
    "war_name": "War",
}
#: The parts of a cell that holds several things, each told as a fact of its own.
PARTS = {
    "supporting_evidence": {
        "linguistic": "Evidence from words",
        "archaeological": "Evidence from digs",
        "genetic": "Evidence from genes",
    },
}
#: What a share of scholars, from 0 to 1, comes to.
CONSENSUS = (
    (0.8, "most accept it"),
    (0.6, "many accept it"),
    (0.4, "they are divided"),
    (0.0, "few accept it"),
)
#: What a cell's code stands for.
CODES = {
    "true": "yes",
    "false": "no",
    "LTR": "left to right",
    "RTL": "right to left",
    "TTB": "top to bottom",
    "Y-chromosome": "fathers",
    "mtDNA": "mothers",
}
#: A cell that says only that there is nothing to say
NOTHING = re.compile(r"-|unknown( burial practices)?", re.IGNORECASE)

YEARS = {
    "time_origin": "start",
    "time_period_start": "start",
    "time_range_start": "start",
    "start_date": "start",
    "origin_date": "start",
    "founded_year": "start",
    "year_invented": "start",
    "time_depth": "start",
    "date_composed": "start",
    "date": "start",
    "time_end": "end",
    "time_period_end": "end",
    "time_range_end": "end",
    "end_date": "end",
    "abandoned_year": "end",
}

PLACES = (
    "coordinates",
    "origin_coordinates",
    "proposed_coordinates",
    "destination_coordinates",
)
SHAPES = ("boundary_geometry", "proposed_boundary", "waypoints")
SUMMARIES = ("description", "summary_description")
PROVENANCE = {
    "sources",
    "source_url",
    "retrieved_at",
    "confidence",
    "license",
    "wikidata_qid",
    "curation_status",
}
#: How a lineage reads, from its source to its target. The canonical names, such as
#: `split-from` and `influenced-by`, are told the other way.
VERBS = {
    "evolved-into": "became",
    "gave-rise-to": "gave rise to",
    "influenced": "influenced",
    "associated-with": "is associated with",
    "possibly-associated": "may be associated with",
    "preceded-by": "came before",
}

#: What a line of descent joins. A script or a cuisine called "Latin" is not the
#: language.
DESCENDING = {
    "language",
    "language-family",
    "civilization",
    "culture-profile",
    "archaeological-culture",
}
#: "-6000 to present", as the trade goods write their years
PERIOD = re.compile(r"(-?\d+) to (-?\d+|present)")
#: How a cell's source was reached, which tells a reader nothing about the source
REACHED = re.compile(
    r" \((?:via Wikidata P\d+|exact-label reconciliation[^)]*)\)"
    r"|; glottocode joined via .*| \(glottocode joined via .*\)"
)

#: Cells that arrange the corpus and say nothing about the record.
PLUMBING = {
    "id",
    "chronological_order",
    "image_gallery_tags",
    # A site's rank among sites, on a scale nobody wrote down
    "importance",
    "latitude",
    "longitude",
    "classification",
    "is_dialect",
    "is_historical_variant",
    "time_period_label",
}

MAX_LINKS = 200

#: The kinds whose tables list some records twice, under one name at one place.
DOUBLED = ("settlement", "archaeological-site", "battle")
#: How far apart, in degrees, two such rows may put the one place.
SAME_PLACE = 0.3


def _slug(text: str) -> str:
    return re.sub(r"[\W_]+", "-", text.lower()).strip("-")


def _bare(text: str) -> str:
    """The lineages say "Yamnaya Culture" where the record itself says "Yamnaya"."""
    return re.sub(r"-(culture|civilization)$", "", _slug(text))


def _value(text: str) -> Any:
    """A cell read as JSON where it is JSON, else its text; ``None`` when blank."""
    text = text.strip()
    if text in {"", "null", "[]", "{}"}:
        return None
    if text[0] in "[{":
        try:
            return json.loads(text)
        except ValueError:
            return text
    return text


def _items(text: str) -> list[Any]:
    value = _value(text)
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _number(text: Any) -> float | None:
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def _year(text: str) -> int | None:
    number = _number(text)
    return None if number is None else int(number)


def _place(row: Row) -> dict[str, float] | None:
    lat, lng = _number(row.get("latitude")), _number(row.get("longitude"))
    for column in PLACES:
        if lat is not None and lng is not None:
            break
        value = _value(row.get(column, ""))
        if isinstance(value, dict):
            lat, lng = _number(value.get("lat")), _number(value.get("lng"))
        elif isinstance(value, list) and len(value) == 2:
            # The foodways are written the way GeoJSON is, longitude first.
            first, second = _number(value[0]), _number(value[1])
            lat, lng = (
                (second, first) if "destination_coordinates" in row else (first, second)
            )
    # 0, 0 is how the corpus writes a place nobody recorded.
    if lat is None or lng is None or (lat == 0 and lng == 0):
        return None
    return {"lat": lat, "lng": lng}


def _shape(row: Row) -> Any:
    for column in SHAPES:
        value = _value(row.get(column, ""))
        if isinstance(value, dict) and value.get("coordinates"):
            return value
    return None


def _years(row: Row) -> dict[str, int | None]:
    years: dict[str, int | None] = {"start": None, "end": None}
    for column, side in YEARS.items():
        if years[side] is None:
            years[side] = _year(row.get(column, ""))
    return years


def _plain(item: Any) -> str:
    if isinstance(item, dict):
        if "name" in item:
            return str(item["name"])
        return ", ".join(
            f"{_plain(key)}: {_plain(value)}" for key, value in item.items()
        )
    if isinstance(item, list):
        return ", ".join(_plain(part) for part in item)
    text = str(item)
    if re.fullmatch(r"[a-z]+(_[a-z]+)+", text):
        return text.replace("_", " ")
    return CODES.get(text, text)


def _told(column: str, item: Any) -> str:
    """A cell's item as a reader would say it, where its column decides how."""
    if isinstance(item, dict) and {"culture", "narrative"} <= item.keys():
        return f"{item['culture']}: {item['narrative']}"
    text = re.sub(r"^[Uu]nknown \(", "not known (", _plain(item))
    if column == "casualties_estimate":
        about = re.sub(r"^~", "about ", text)
        return re.sub(r"\d{5,}", lambda number: f"{int(number[0]):,}", about)
    if column == "scholarly_consensus_level" and (level := _number(text)) is not None:
        return next(words for least, words in CONSENSUS if level >= least)
    return text


def _spoken(target: str, reference: str) -> str:
    """An id nothing answers to, as words: ``ancient-greek`` is Ancient Greek.

    A short word is a language's code, but ``ea`` among the deities is Ea.
    """
    if target != "language" and re.fullmatch(r"[a-z]+", reference):
        return reference.title()
    if not re.fullmatch(r"[a-z0-9_-]*[a-z]{4}[a-z0-9_-]*", reference):
        return reference
    return re.sub(r"[-_]+", " ", reference).title()


def _heading(column: str) -> str:
    if column in HEADINGS:
        return HEADINGS[column]
    words = re.sub(r"^associated_|_ids?$", "", column).replace("_", " ")
    return words[:1].upper() + words[1:]


def _confidence(text: str) -> float | None:
    """On a scale of 0 to 1. The older tables write it out of a hundred."""
    number = _number(text)
    if number is None:
        return None
    return round(number / 100 if number > 1 else number, 4)


def provenance(row: Row) -> dict[str, Any]:
    url = row.get("source_url", "").strip()
    licence = row.get("license", "").strip()
    return {
        "sources": [
            REACHED.sub("", _plain(item)) for item in _items(row.get("sources", ""))
        ],
        "sourceUrl": url if url.startswith(("https://", "http://")) else None,
        "retrievedAt": row.get("retrieved_at", "").strip()[:10] or None,
        "confidence": _confidence(row.get("confidence", "")),
        "license": licence or None,
        "licenseTier": license_tier_of(licence),
        "wikidataQid": row.get("wikidata_qid", "").strip() or None,
    }


def _graph_kinds() -> dict[str, list[str]]:
    """Each node type of the shared graph, with the kinds of record exported as it."""
    files = lexicon_mapping()["files"]
    exported = {entry["file"]: entry.get("node") for entry in files}
    kinds: dict[str, list[str]] = defaultdict(list)
    for domain, kind in KINDS.items():
        if node_type := exported.get(kind.file):
            kinds[node_type].append(domain)
    return dict(kinds)


_GRAPH_KINDS = _graph_kinds()


class Records:
    """Every record of every kind, by id, with the links between them."""

    def __init__(self, lexicons: Path) -> None:
        self._rows: dict[str, dict[str, Row]] = {}
        self._by_name: dict[str, dict[str, str | None]] = {}
        for domain, kind in KINDS.items():
            rows = {row["id"]: row for row in _table(lexicons, kind.file)}
            self._rows[domain] = rows
            named: dict[str, list[str]] = defaultdict(list)
            for identifier, row in rows.items():
                named[_slug(row.get(kind.name, ""))].append(identifier)
            self._by_name[domain] = {
                name: _the_one(identifiers) for name, identifiers in named.items()
            }
        self._by_qid = {
            (domain, qid): identifier
            for domain, rows in self._rows.items()
            for identifier, row in rows.items()
            if (qid := row.get("wikidata_qid", "").strip())
        }
        self._first = {
            (domain, other): first
            for domain in DOUBLED
            for first, others in self._doubles(domain)
            for other in others
        }
        self._incoming: dict[tuple[str, str], list[tuple[str, str, str]]] = (
            defaultdict(list)
        )
        for domain, rows in self._rows.items():
            for identifier, row in rows.items():
                for column, target, found, _ in self._references(domain, row):
                    if found and (target, found) != (domain, identifier):
                        self._incoming[target, found].append(
                            (domain, identifier, column)
                        )
        self._lineages = _table(lexicons, "cultural-lineages.tsv")
        self._boundaries: dict[tuple[str, str], list[Row]] = defaultdict(list)
        for row in _table(lexicons, "civilization-boundaries.tsv"):
            self._boundaries["civilization", row["civilization_id"]].append(row)
        for row in _table(lexicons, "language-range-polygons.tsv"):
            self._boundaries["language", row["language_id"]].append(row)

    def _doubles(self, domain: str) -> Iterator[tuple[str, list[str]]]:
        """Rows of one name at one place: the fullest of them, and the others."""
        named: dict[str, list[str]] = defaultdict(list)
        for identifier, row in self._rows[domain].items():
            named[_slug(row.get(KINDS[domain].name, ""))].append(identifier)
        for identifiers in named.values():
            left = sorted(
                identifiers,
                key=lambda each: -sum(
                    _value(text) is not None
                    for text in self._rows[domain][each].values()
                ),
            )
            while left:
                first, *rest = left
                place = _place(self._rows[domain][first])
                same = [
                    each
                    for each in rest
                    if place and _near(place, _place(self._rows[domain][each]))
                ]
                if same:
                    yield first, same
                left = [each for each in rest if each not in same]

    def first(self, domain: str, identifier: str) -> str:
        """The record to list for this one, where the corpus has one thing twice."""
        return self._first.get((domain, identifier), identifier)

    def all(self) -> Iterator[tuple[str, str]]:
        """Every record of every kind."""
        for domain, rows in self._rows.items():
            for identifier in rows:
                yield domain, identifier

    def years(self, domain: str, identifier: str) -> dict[str, int | None]:
        """When it began and ended. A battle did both in its one year."""
        row = self._rows[domain][identifier]
        years = _years(row)
        if period := PERIOD.fullmatch(row.get("time_period", "").strip()):
            years = {"start": int(period[1]), "end": _year(period[2])}
        return years | {"end": years["start"]} if domain == "battle" else years

    def place(self, domain: str, identifier: str) -> dict[str, float] | None:
        return _place(self._rows[domain][identifier])

    def text(self, domain: str, identifier: str, column: str) -> str:
        """A cell as words, "" where it is blank or the kind has no such column."""
        items = _items(self._rows[domain][identifier].get(column, ""))
        return ", ".join(_plain(item) for item in items)

    def outlines(
        self, domain: str, identifier: str
    ) -> list[tuple[int | None, int | None, dict[str, Any]]]:
        """The areas or paths it is drawn with, each with the years it is for."""
        row = self._rows[domain][identifier]
        years = _years(row)
        drawn = [
            (
                _year(area.get("time_period_start", "")),
                _year(area.get("time_period_end", "")),
                _value(area.get("geometry", "")),
            )
            for area in self._boundaries.get((domain, identifier), [])
        ]
        drawn.append((years["start"], years["end"], _shape(row)))
        return [each for each in drawn if isinstance(each[2], dict)]

    def _references(
        self, domain: str, row: Row
    ) -> Iterator[tuple[str, str, str | None, str]]:
        """``(column, kind, id or None, the cell's own text)`` for each id in a row."""
        for column, text in row.items():
            target = domain if column == OWN_PARENT else REFERENCES.get(column)
            if target is None:
                continue
            for item in _items(text):
                if isinstance(item, str):
                    yield column, target, self.find(target, item), item

    def find(self, domain: str, reference: str) -> str | None:
        """The id a reference means: itself, or that of the one record so named."""
        if reference in self._rows[domain]:
            return reference
        return self._by_name[domain].get(_slug(reference))

    def of_csid(self, csid: str) -> tuple[str, str] | None:
        """The record a shared-graph id stands for: ``cs:place:rome`` is a settlement.

        The graph keeps several tables under one type and names a node by its QID or
        by the row's own id, so each table exported as that type is asked for both.
        """
        _, _, rest = csid.partition(":")
        kind, _, local = rest.partition(":")
        for domain in _GRAPH_KINDS.get(kind, ()):
            if local in self._rows[domain]:
                return domain, local
            if (found := self._by_qid.get((domain, local))) is not None:
                return domain, found
        return None

    def name(self, domain: str, identifier: str) -> str:
        return (
            self._rows[domain][identifier].get(KINDS[domain].name, "").strip()
            or identifier
        )

    def _link(self, domain: str, identifier: str) -> dict[str, Any]:
        return {
            "domain": domain,
            "id": identifier,
            "name": self.name(domain, identifier),
        }

    def describe(self, domain: str, identifier: str) -> dict[str, Any] | None:
        row = self._rows[domain].get(identifier)
        if row is None:
            return None
        kind = KINDS[domain]
        years = self.years(domain, identifier)
        summary = next((row[c] for c in SUMMARIES if row.get(c, "").strip()), None)
        facts = []
        shown = {
            "name",
            "title",
            "native_name",
            kind.name,
            OWN_PARENT,
            *PLACES,
            *SHAPES,
            *SUMMARIES,
        }
        for column, text in row.items():
            if column in shown | PROVENANCE | PLUMBING or column in REFERENCES:
                continue
            if column in YEARS and _year(text) is not None:
                continue
            if column == "time_period" and PERIOD.fullmatch(text.strip()):
                continue
            if (parts := PARTS.get(column)) and isinstance(found := _value(text), dict):
                facts += [
                    {"label": label, "values": [_plain(each) for each in found[part]]}
                    for part, label in parts.items()
                    if found.get(part)
                ]
                continue
            values = [
                said
                for item in _items(text)
                if not NOTHING.fullmatch(said := _told(column, item))
            ]
            if len(values) == 1 and column in {"region", "countries"}:
                values = [part.strip() for part in values[0].split(";")]
            if values:
                facts.append({"label": _heading(column), "values": values})

        links: dict[str, dict[tuple[str | None, str], dict[str, Any]]] = {}

        def add(label: str, item: dict[str, Any]) -> None:
            key = (item["domain"], item["id"] or item["name"])
            links.setdefault(label, {}).setdefault(key, item)

        for column, target, found, text in self._references(domain, row):
            parent = f"Parent {kind.label.lower()}"
            label = parent if column == OWN_PARENT else RELATIONS.get(column)
            add(
                label or KINDS[target].plural,
                self._link(target, found)
                if found
                else {"domain": None, "id": None, "name": _spoken(target, text)},
            )
        for source, source_id, column in self._incoming[domain, identifier]:
            # A kind named after two of its columns would say which only by chance.
            label = WAYS_BACK.get(column) if source == domain else None
            add(label or KINDS[source].plural, self._link(source, source_id))
        for other in self._rows[domain]:
            if other != identifier and self.first(domain, other) == self.first(
                domain, identifier
            ):
                add("Recorded twice", self._link(domain, other))
        singular = {each.plural: each.label for each in KINDS.values()}
        groups = [
            {
                "label": singular.get(label, label) if len(items) == 1 else label,
                "items": sorted(items.values(), key=lambda item: str(item["name"]))[
                    :MAX_LINKS
                ],
                "total": len(items),
            }
            for label, items in links.items()
        ]

        shape = _shape(row)
        areas = []
        for area in self._boundaries.get((domain, identifier), []):
            geometry = _value(area.get("geometry", ""))
            if isinstance(geometry, dict):
                areas.append(
                    {
                        "label": area.get("time_period_label") or None,
                        "start": _year(area.get("time_period_start", "")),
                        "end": _year(area.get("time_period_end", "")),
                        "geometry": geometry,
                        "provenance": provenance(area),
                    }
                )
        if shape:
            areas.append(
                {
                    "label": None,
                    "start": years["start"],
                    "end": years["end"],
                    "geometry": shape,
                    "provenance": provenance(row),
                }
            )
        return {
            "domain": domain,
            "kind": ROUTE_KINDS.get(row.get("route_type", "").strip(), kind.label)
            if domain == "migration-route"
            else kind.label,
            "id": identifier,
            "stableId": stable_entity_id(domain, identifier)
            if domain in ENTITY_DOMAINS
            else None,
            "name": self.name(domain, identifier),
            "nativeName": row.get("native_name", "").strip() or None,
            "summary": summary,
            "years": years,
            "place": _place(row),
            "areas": areas,
            "facts": facts,
            "links": groups,
            "lineage": self._lineage(identifier, self.name(domain, identifier))
            if domain in DESCENDING
            else [],
            "provenance": provenance(row),
        }

    def _lineage(self, identifier: str, name: str) -> list[dict[str, Any]]:
        """The descents and influences that name this record, by id or by its name."""
        own = {_bare(identifier), _bare(name)}
        found = []
        for row in self._lineages:
            ends = [
                {
                    "name": row[f"{end}_name"],
                    "link": None
                    if own & {_bare(row[f"{end}_name"]), _bare(row[f"{end}_id"])}
                    else self._anywhere(row[f"{end}_id"], row[f"{end}_name"]),
                    "self": bool(
                        own & {_bare(row[f"{end}_name"]), _bare(row[f"{end}_id"])}
                    ),
                }
                for end in ("source", "target")
            ]
            if not any(end["self"] for end in ends):
                continue
            relation = row["relationship_type"]
            if relation not in VERBS:
                ends.reverse()
            found.append(
                {
                    "subject": ends[0],
                    "verb": VERBS.get(relation, relation.replace("-", " ")),
                    "object": ends[1],
                    "start": _year(row.get("time_start", "")),
                    "end": _year(row.get("time_end", "")),
                    "description": row.get("description", "").strip() or None,
                    "provenance": provenance(row),
                }
            )
        return found

    def _anywhere(self, reference: str, name: str) -> dict[str, Any] | None:
        """The one record of any kind that a lineage's end means."""
        for text in (reference, name):
            hits = [
                (d, found)
                for d in ("civilization", "archaeological-culture", "language")
                if (found := self.find(d, text) or self.find(d, _bare(text)))
            ]
            if len(hits) == 1:
                return self._link(*hits[0])
        return None


def _near(one: dict[str, float], other: dict[str, float] | None) -> bool:
    return other is not None and all(
        abs(one[each] - other[each]) < SAME_PLACE for each in ("lat", "lng")
    )


def _the_one(identifiers: list[str]) -> str | None:
    """The record a shared name means: ``lat`` over its variant ``lat-classical``.

    Any other two records of one name are not told apart by it, so it means neither.
    """
    first = min(identifiers, key=len)
    rest = (each for each in identifiers if each != first)
    return first if all(each.startswith(f"{first}-") for each in rest) else None


def _table(lexicons: Path, file: str) -> list[Row]:
    parsed = read_tsv(lexicons, file)
    if parsed is None:
        return []
    header, rows = parsed
    return [
        {column: cell(row, i) for i, column in enumerate(header)}
        for row in rows
        if cell(row, 0)
    ]


_building = threading.Lock()


def records(lexicons: Path) -> Records:
    """The records as the files now stand."""
    stamp = tuple(
        (file.name, file.stat().st_mtime_ns, file.stat().st_size)
        for file in sorted(Path(lexicons).glob("*.tsv"))
    )
    with _building:
        return _build(Path(lexicons), stamp)


@lru_cache(maxsize=2)
def _build(lexicons: Path, _stamp: tuple[tuple[str, int, int], ...]) -> Records:
    return Records(lexicons)
