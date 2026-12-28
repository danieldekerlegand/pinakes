"""Search by question: *"What languages were spoken in Mesopotamia in 3000 BCE?"*

A question is read as up to four parts: a kind of record, a place, a year, and what is
left, which is taken for a name. It is a keyword reader, not a model:

* the first kind whose word appears is the one meant, in the order of
  ``ENTITY_TYPE_KEYWORDS``;
* a place is one of ``KNOWN_LOCATIONS``, else any settlement, site or civilization of
  that name. A place nobody knows gives no answer, and the answer says which it was;
* a year leaves out the records that lay outside it, and those with no date, of which
  nothing can be said.

Places and years come from :mod:`pinakes.lexicons.record`, which is what the records'
own pages show.

:func:`what_was_here` is the map-click entry point (`/api/search/spatial`): the
same search with a synthetic parse holding the clicked coordinates.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from pinakes.analytics.jsmath import to_fixed
from pinakes.lexicons.record import KINDS, Records, records
from pinakes.search.index import Document, search_index
from pinakes.search.spans import format_year, span

Record = dict[str, Any]
Point = dict[str, float]

#: Default search radius for a parsed query, in km.
DEFAULT_RADIUS_KM = 500

#: The regions that are much wider than that, and how far they reach from the middle.
REACH_KM = {
    "africa": 4200, "americas": 8000, "north america": 3800, "south america": 4000,
    "europe": 2500, "siberia": 3000, "oceania": 5500, "polynesia": 4500,
    "australia": 2200, "china": 2200, "india": 1700, "central asia": 1700,
    "southeast asia": 2300, "far east": 2300, "middle east": 1900, "steppe": 3000,
    "sahara": 2300, "sub-saharan africa": 3500, "west africa": 1800,
    "east africa": 1700, "north africa": 2500, "south africa": 1100,
    "western europe": 1300, "eastern europe": 1500, "northern europe": 1300,
    "southern europe": 1700, "mediterranean": 2000, "silk road": 3000,
    "near east": 1300, "persia": 1000, "arabia": 1300, "andes": 2200,
    "mesoamerica": 1000, "scandinavia": 1000, "anatolia": 700, "egypt": 700,
}  # fmt: skip

#: Default radius for a map-click "what was here?" query, in km.
CLICK_RADIUS_KM = 200

#: The cap on a spatial result page. `totalCount` still reports the whole set.
RESULT_LIMIT = 50

#: How far from the year asked for a battle may be, when none was fought in it.
NEAR_YEARS = 50

#: What a question that names no kind is about.
LOCATED = (
    "language",
    "civilization",
    "battle",
    "religion",
    "music-tradition",
    "cuisine",
    "art-tradition",
    "trade-good",
    "archaeological-site",
    "settlement",
)

#: Well-known location names mapped to approximate coordinates.
KNOWN_LOCATIONS: dict[str, dict[str, float]] = {
    "mesopotamia": {"lat": 33.3, "lng": 44.4},
    "fertile crescent": {"lat": 33.0, "lng": 42.0},
    "egypt": {"lat": 26.8, "lng": 30.8},
    "nile valley": {"lat": 25.0, "lng": 32.9},
    "levant": {"lat": 33.0, "lng": 36.0},
    "anatolia": {"lat": 39.0, "lng": 35.0},
    "persia": {"lat": 32.4, "lng": 53.7},
    "india": {"lat": 20.6, "lng": 78.9},
    "indus valley": {"lat": 27.0, "lng": 68.0},
    "china": {"lat": 35.9, "lng": 104.2},
    "yellow river": {"lat": 35.0, "lng": 110.0},
    "japan": {"lat": 36.2, "lng": 138.3},
    "korea": {"lat": 35.9, "lng": 127.8},
    "europe": {"lat": 48.0, "lng": 10.0},
    "western europe": {"lat": 48.0, "lng": 3.0},
    "eastern europe": {"lat": 50.0, "lng": 30.0},
    "northern europe": {"lat": 60.0, "lng": 15.0},
    "scandinavia": {"lat": 62.0, "lng": 15.0},
    "southern europe": {"lat": 40.0, "lng": 15.0},
    "mediterranean": {"lat": 36.0, "lng": 18.0},
    "balkans": {"lat": 42.0, "lng": 22.0},
    "iberia": {"lat": 40.0, "lng": -4.0},
    "britain": {"lat": 53.0, "lng": -2.0},
    "france": {"lat": 46.6, "lng": 2.2},
    "germany": {"lat": 51.2, "lng": 10.4},
    "italy": {"lat": 41.9, "lng": 12.6},
    "greece": {"lat": 39.1, "lng": 21.8},
    "rome": {"lat": 41.9, "lng": 12.5},
    "athens": {"lat": 37.98, "lng": 23.73},
    "central asia": {"lat": 42.0, "lng": 65.0},
    "steppe": {"lat": 48.0, "lng": 68.0},
    "silk road": {"lat": 40.0, "lng": 65.0},
    "africa": {"lat": 0, "lng": 25.0},
    "west africa": {"lat": 10.0, "lng": -5.0},
    "east africa": {"lat": -2.0, "lng": 37.0},
    "north africa": {"lat": 30.0, "lng": 10.0},
    "south africa": {"lat": -30.0, "lng": 25.0},
    "sahara": {"lat": 23.0, "lng": 12.0},
    "sub-saharan africa": {"lat": 5.0, "lng": 20.0},
    "southeast asia": {"lat": 10.0, "lng": 107.0},
    "middle east": {"lat": 29.0, "lng": 42.0},
    "near east": {"lat": 33.0, "lng": 40.0},
    "far east": {"lat": 35.0, "lng": 120.0},
    "americas": {"lat": 15.0, "lng": -90.0},
    "north america": {"lat": 45.0, "lng": -100.0},
    "south america": {"lat": -15.0, "lng": -60.0},
    "mesoamerica": {"lat": 17.0, "lng": -92.0},
    "andes": {"lat": -15.0, "lng": -72.0},
    "oceania": {"lat": -25.0, "lng": 140.0},
    "polynesia": {"lat": -15.0, "lng": -150.0},
    "australia": {"lat": -25.0, "lng": 134.0},
    "caucasus": {"lat": 42.3, "lng": 44.3},
    "siberia": {"lat": 60.0, "lng": 100.0},
    "arabia": {"lat": 23.0, "lng": 45.0},
    "babylon": {"lat": 32.5, "lng": 44.4},
    "jerusalem": {"lat": 31.77, "lng": 35.23},
    "constantinople": {"lat": 41.01, "lng": 28.98},
    "istanbul": {"lat": 41.01, "lng": 28.98},
}

#: Entity-type keywords, in the order they are tried. The first hit wins.
ENTITY_TYPE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "trade-route": ("trade route", "trade routes"),
    "writing-system": ("script", "scripts", "writing system", "writing systems"),
    "language": ("language", "languages", "tongue", "tongues", "spoken", "speak"),
    "civilization": (
        "civilization",
        "civilizations",
        "culture",
        "cultures",
        "empire",
        "empires",
        "kingdom",
        "kingdoms",
    ),
    "battle": ("battle", "battles", "war", "wars", "conflict", "conflicts", "fought"),
    "migration-route": (
        "migration",
        "migrations",
        "route",
        "routes",
        "movement",
        "movements",
    ),
    "religion": (
        "religion",
        "religions",
        "faith",
        "faiths",
        "worship",
        "worshipped",
        "belief",
    ),
    "music-tradition": (
        "music",
        "musical",
        "song",
        "songs",
        "instrument",
        "instruments",
    ),
    "cuisine": ("cuisine", "cuisines", "food", "foods", "dish", "dishes", "cooking"),
    "art-tradition": ("art", "arts", "artistic", "painting", "sculpture"),
    "trade-good": (
        "trade",
        "traded",
        "goods",
        "commodity",
        "commodities",
        "commerce",
    ),
    "archaeological-site": (
        "archaeological",
        "archaeology",
        "site",
        "sites",
        "ruins",
        "excavation",
        "dig",
    ),
    "settlement": ("city", "cities", "town", "towns", "settlement", "settlements"),
    "deity": ("god", "gods", "goddess", "goddesses", "deity", "deities"),
    "literary-work": ("book", "books", "epic", "epics", "poem", "poems"),
    "innovation": ("invention", "inventions", "invented", "innovations"),
}

_BCE = re.compile(r"(\d{1,5})\s*(?:bce|bc|b\.c\.e?\.?)(?!\w)", re.IGNORECASE)
_CE = re.compile(r"(\d{1,5})\s*(?:ce|ad|a\.d\.?)(?!\w)", re.IGNORECASE)
_AD = re.compile(r"\bad\s*(\d{1,4})\b", re.IGNORECASE)
_CENTURY = re.compile(
    r"\b(\d{1,2})(?:st|nd|rd|th)\s+century\b(\s*(?:bce|bc|b\.c))?", re.IGNORECASE
)
_FOUR_DIGIT = re.compile(r"\b(\d{4})\b")
_COORD_PAIR = re.compile(r"(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)")

_WHERE = re.compile(
    r"\b(?:in|near|around|at|from|by|of)\s+(?:the\s+)?"
    r"(?P<place>[^\W\d][^\d?,;]*?)"
    r"(?=\s+(?:in|near|around|at|from|during|before|after|by|about)\b|\s*[\d?,;]|\s*$)",
    re.IGNORECASE,
)
#: What follows "in" and is a time.
_AN_AGE = re.compile(
    r"\b(?:age|ages|century|centuries|era|period|times?|year|antiquity|history|world)$",
    re.IGNORECASE,
)
#: Words of a question that say nothing of what it asks for.
_ASKING = frozenset(
    """a about an and any anywhere are around at be been before by could did do does
    during exist existed exists find first for from give had has have how i in is it
    list located long many me most much near of old on or originate originated people
    peoples show some tell than that the their them there these they this to use used
    was were what when where which who whom whose why with year years made make
    founded built come came live lived wrote written write
    spoke speaks spoken speak worshipped fought happened happen go going see know
    century bce bc ce ad there""".split()
)


def parse_year(text: str) -> int | None:
    """``"3000 BCE"`` → ``-3000``; ``"500 CE"`` → ``500``; a bare 4-digit year.

    A century is its middle year. A standalone four-digit number only counts when it
    is in ``[100, 2100]``, so a coordinate or a population never reads as a date.
    """
    if century := _CENTURY.search(text):
        middle = int(century.group(1)) * 100 - 50
        return -middle if century.group(2) else middle
    bce = _BCE.search(text)
    if bce:
        return -int(bce.group(1))
    common = _CE.search(text) or _AD.search(text)
    if common:
        return int(common.group(1))
    year = _FOUR_DIGIT.search(text)
    if year:
        value = int(year.group(1))
        if 100 <= value <= 2100:
            return value
    return None


def parse_coordinates(text: str) -> dict[str, float] | None:
    """``"35.5, 44.2"`` → ``{"lat": 35.5, "lng": 44.2}``, when both are in range."""
    match = _COORD_PAIR.search(text)
    if not match:
        return None
    latitude = float(match.group(1))
    longitude = float(match.group(2))
    if -90 <= latitude <= 90 and -180 <= longitude <= 180:
        return {"lat": latitude, "lng": longitude}
    return None


def _says(text: str, words: str) -> bool:
    """Whether the text has these words, whole: "art" is not in "party"."""
    return re.search(rf"\b{re.escape(words)}\b", text, re.IGNORECASE) is not None


def parse_location_name(text: str) -> tuple[str, Point] | None:
    """The longest :data:`KNOWN_LOCATIONS` name the query contains, and its point.

    Longest-first so *"south africa"* is not read as *"africa"*.
    """
    for name in sorted(KNOWN_LOCATIONS, key=len, reverse=True):
        if _says(text, name):
            return name, KNOWN_LOCATIONS[name]
    return None


def detect_entity_type(text: str) -> str | None:
    """The first entity type whose keyword list the query hits, else ``None``."""
    for entity_type, keywords in ENTITY_TYPE_KEYWORDS.items():
        if any(_says(text, keyword) for keyword in keywords):
            return entity_type
    return None


def _place_on_record(name: str, known: Records) -> Point | None:
    """Where a settlement, a site or a civilization of this name lay."""
    for kind in ("settlement", "archaeological-site", "civilization"):
        if (found := known.find(kind, name)) and (point := _point(known, kind, found)):
            return point
    return None


def parse_natural_language_query(query: str) -> dict[str, Any]:
    """Parse a query into its structured components.

    An explicit coordinate pair beats a named location; the location's point is
    the fallback.
    """
    trimmed = query.strip()
    if not trimmed:
        return {
            "raw": "",
            "entityType": None,
            "locationName": None,
            "coordinates": None,
            "year": None,
            "radiusKm": DEFAULT_RADIUS_KM,
        }

    location = parse_location_name(trimmed)
    coordinates = parse_coordinates(trimmed)
    name = location[0] if location else None
    return {
        "raw": trimmed,
        "entityType": detect_entity_type(trimmed),
        "locationName": name,
        "coordinates": coordinates or (location[1] if location else None),
        "year": parse_year(trimmed),
        "radiusKm": DEFAULT_RADIUS_KM
        if coordinates
        else REACH_KM.get(name or "", DEFAULT_RADIUS_KM),
    }


def _subject(text: str, parsed: Record, *, kinds_too: bool = True) -> str:
    """What the question names besides a place and a year: "Zeus" in "Who was Zeus?".

    ``""`` when only the kind of record is left: "battles" are asked for, not named.
    """
    for pattern in (_COORD_PAIR, _CENTURY, _BCE, _CE, _AD, _FOUR_DIGIT):
        text = pattern.sub(" ", text)
    if place := parsed["locationName"]:
        text = re.sub(rf"\b{re.escape(place)}\b", " ", text, flags=re.IGNORECASE)
    kinds = {w for words in ENTITY_TYPE_KEYWORDS.values() for w in words}
    words = [
        word
        for word in re.findall(r"[^\W\d_][\w'’-]*", text)
        if word.lower() not in _ASKING
    ]
    meant = [word for word in words if word.lower() not in kinds]
    return " ".join((words if kinds_too else meant) if meant else ())


def answer(query: str, lexicons: Path) -> dict[str, Any]:
    """The records a question asks for."""
    parsed = parse_natural_language_query(query)
    text = parsed["raw"]
    if not text:
        return {"results": [], "query": parsed, "totalCount": 0}
    known = records(lexicons)
    index = search_index(lexicons)

    def names_something(words: str) -> bool:
        return any(relevance >= NAMED for _, relevance in index.search(words)[:1])

    for match in _WHERE.finditer(text) if not parsed["coordinates"] else ():
        place = match["place"].strip()
        if _AN_AGE.search(place) or place.lower() in _ASKING:
            continue
        # "The Battle of Hastings" is one name, and is not somewhere near Hastings
        whole = names_something(_subject(text, parsed))
        point = None if whole else _place_on_record(place, known)
        if point is None:
            rest = text.replace(match[0], " ")
            if whole or match[0].lower().startswith("of"):
                continue
            if names_something(_subject(rest, parsed)):
                text = rest
                continue
            unknown = parsed | {"unknownPlace": place}
            return {"results": [], "query": unknown, "totalCount": 0}
        parsed |= {"locationName": place, "coordinates": point}
        break

    subject = _subject(text, parsed)
    if not subject:
        return spatial_search(parsed, lexicons)
    hits = [
        (document, relevance)
        for document, relevance in index.search(subject)
        if document.entity_type in KINDS
    ]
    # "Epic of Gilgamesh": the other epics are no answer
    about = index.search(_subject(text, parsed, kinds_too=False))
    allowed = {(document.entity_type, document.id) for document, _ in about}
    hits = [hit for hit in hits if (hit[0].entity_type, hit[0].id) in allowed]
    # A name matched whole; then what only resembles it is no answer
    if hits and hits[0][1] >= NAMED:
        hits = [hit for hit in hits if hit[1] >= NAMED]
    kind = parsed["entityType"]
    if any(document.entity_type == kind for document, _ in hits):
        hits = [hit for hit in hits if hit[0].entity_type == kind]
    named = [document for document, _ in hits]
    located = parsed["coordinates"] is not None or parsed["year"] is not None
    found = list(_placed(parsed, named, known))
    if located and not found:
        if not (named and hits[0][1] >= NAMED):
            return spatial_search(parsed, lexicons)
        # Asked for by name: there it is, with its own years and place to read
        found = list(_placed(parsed | _ANYWHERE, named, known))
    return {
        "results": found[:RESULT_LIMIT],
        "query": parsed,
        "totalCount": len(found),
    }


#: The relevance from which a hit has every word asked for in its name.
NAMED = 0.7
_ANYWHERE: Record = {"coordinates": None, "year": None}


# ── Spatial search ───────────────────────────────────────────────────────────


def haversine_km(
    lat1: float, lng1: float, lat2: float, lng2: float
) -> float:
    """Great-circle distance between two points, in km (R = 6371).

    Spelled operation for operation as the TypeScript spelled it — ``(x * pi) /
    180`` rather than :func:`math.radians`, ``sin(x) * sin(x)`` rather than
    ``sin(x) ** 2``, and the same left-to-right association on the four-factor
    product. Every one of those is a different rounding, and the difference is
    visible: a `distanceKm` in a recorded response is a full-precision double.
    """
    radius = 6371
    d_lat = ((lat2 - lat1) * math.pi) / 180
    d_lng = ((lng2 - lng1) * math.pi) / 180
    a = math.sin(d_lat / 2) * math.sin(d_lat / 2) + math.cos(
        (lat1 * math.pi) / 180
    ) * math.cos((lat2 * math.pi) / 180) * math.sin(d_lng / 2) * math.sin(d_lng / 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return radius * c


def in_time_range(year: int | None, start: int | None, end: int | None) -> bool:
    """Whether *year* falls in the range. **A query with no year matches all.**"""
    if year is None:
        return True
    if start is None and end is None:
        return False
    return (start is None or start <= year) and (end is None or year <= end)


def _vertices(shape: Any) -> Iterator[tuple[float, float]]:
    """Every ``(longitude, latitude)`` of a geometry's coordinates."""
    if len(shape) >= 2 and all(isinstance(each, (int, float)) for each in shape[:2]):
        yield float(shape[0]), float(shape[1])
        return
    for part in shape:
        yield from _vertices(part)


def _rings(geometry: Record) -> list[Any]:
    """The outer edges of an area. A path has none."""
    if geometry["type"] == "Polygon":
        return list(geometry["coordinates"][:1])
    if geometry["type"] == "MultiPolygon":
        return [polygon[0] for polygon in geometry["coordinates"]]
    return []


def _holds(ring: list[list[float]], point: Point) -> bool:
    inside = False
    for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:] + ring[:1], strict=True):
        if (y1 > point["lat"]) != (y2 > point["lat"]) and point["lng"] < (
            (x2 - x1) * (point["lat"] - y1) / (y2 - y1) + x1
        ):
            inside = not inside
    return inside


def _point(known: Records, kind: str, identifier: str) -> Point | None:
    """Where a record is: its own place, or the middle of its first outline."""
    if point := known.place(kind, identifier):
        return point
    for _, _, geometry in known.outlines(kind, identifier):
        corners = list(_vertices(geometry["coordinates"]))
        return {
            "lat": sum(lat for _, lat in corners) / len(corners),
            "lng": sum(lng for lng, _ in corners) / len(corners),
        }
    return None


def _distance(
    origin: Point, year: int | None, known: Records, kind: str, identifier: str
) -> float | None:
    """How far off it lay: 0 inside its outline of that year, else to the nearest edge.

    A language's outline is left aside: its point is where it is said to be spoken.
    """
    point = known.place(kind, identifier)
    spots = [(point["lng"], point["lat"])] if point else []
    if kind != "language":
        outlines = known.outlines(kind, identifier)
        dated = [each for each in outlines if in_time_range(year, each[0], each[1])]
        for _, _, geometry in dated or outlines:
            if any(_holds(ring, origin) for ring in _rings(geometry)):
                return 0.0
            spots.extend(_vertices(geometry["coordinates"]))
    if not spots:
        return None
    return min(haversine_km(origin["lat"], origin["lng"], y, x) for x, y in spots)


def _placed(
    query: Record, documents: Iterable[Document], known: Records
) -> Iterator[Record]:
    """Those of the documents that lay near the place and in the year asked for."""
    origin, year = query.get("coordinates"), query.get("year")
    for document in documents:
        kind, identifier = document.entity_type, document.id
        years = known.years(kind, identifier)
        spread = query.get("spread", 0) if kind == "battle" else 0
        if not in_time_range(year, *years.values()) and not (
            spread
            and years["start"] is not None
            and abs(years["start"] - (year or 0)) <= spread
        ):
            continue
        distance = None
        if origin:
            distance = _distance(origin, year, known, kind, identifier)
            if distance is None or distance > query.get("radiusKm", DEFAULT_RADIUS_KM):
                continue
        yield {
            "entityType": kind,
            "id": identifier,
            "displayName": document.names[0],
            "description": document.description,
            "distanceKm": distance,
            "coordinates": _point(known, kind, identifier),
            "timePeriod": span(**years),
        }


def spatial_search(query: Record, lexicons: Path) -> dict[str, Any]:
    """Run a parsed query over the records that have a place.

    A parse with **nothing** in it — no coordinates, no place, no year and no
    entity type — short-circuits to empty rather than returning the whole corpus.
    """
    if not (
        query.get("coordinates")
        or query.get("locationName")
        or query.get("year")
        or query.get("entityType")
    ):
        return {"results": [], "query": query, "totalCount": 0}

    kind = query.get("entityType")
    kinds = (kind,) if kind else LOCATED
    known = records(lexicons)
    documents = [
        document
        for document in search_index(lexicons).documents
        if document.entity_type in kinds
    ]
    results = list(_placed(query, documents, known))
    if not results and kind == "battle":
        results = list(_placed(query | {"spread": NEAR_YEARS}, documents, known))
    # Nearest first; entries with no distance sink below every entry that has
    # one, and are then ordered by name.
    results.sort(key=_distance_sort_key)
    return {
        "results": results[:RESULT_LIMIT],
        "query": query,
        "totalCount": len(results),
    }


def _distance_sort_key(result: Record) -> tuple[int, float, str]:
    """``(has-no-distance, distance, name)`` — the comparator, as a key."""
    distance = result.get("distanceKm")
    if distance is None:
        return (1, 0.0, str(result.get("displayName") or ""))
    return (0, float(distance), str(result.get("displayName") or ""))


def what_was_here(
    latitude: float,
    longitude: float,
    year: int | None,
    lexicons: Path,
    radius_km: float = CLICK_RADIUS_KM,
) -> dict[str, Any]:
    """The map-click query: a synthetic parse around one point."""
    query: Record = {
        "raw": f"What was here? ({to_fixed(latitude, 2)}, {to_fixed(longitude, 2)})",
        "entityType": None,
        "locationName": None,
        "coordinates": {"lat": latitude, "lng": longitude},
        "year": year,
        "radiusKm": radius_km,
    }
    return spatial_search(query, lexicons)


# ── Autocomplete ─────────────────────────────────────────────────────────────

#: Query shapes offered when nothing more specific matched.
QUERY_PATTERNS: tuple[str, ...] = (
    "Languages spoken in {location}",
    "Civilizations in {location} in {year}",
    "Battles near {location}",
    "Trade goods from {location}",
    "Religions in {location}",
    "Archaeological sites near {location}",
)


def query_suggestions(partial: str) -> list[str]:
    """Autocomplete suggestions for a partial query, deduped and capped at 8.

    The location pass is deliberately loose — a location matches if the input is
    its prefix **or** the input contains the location's first three characters —
    which is what makes *"me"* offer both Mesopotamia and the Mediterranean.
    """
    lowered = partial.lower().strip()
    if not lowered:
        return []

    suggestions: list[str] = []
    locations = list(KNOWN_LOCATIONS)
    for location in locations:
        if location.startswith(lowered) or location[:3] in lowered:
            suggestions.append(f"What was in {location}?")
            suggestions.append(f"Languages spoken in {location}")
            suggestions.append(f"Civilizations in {location}")
            if len(suggestions) >= 8:
                break

    if "in" in lowered or "around" in lowered or "during" in lowered:
        for location in locations[:5]:
            if location in lowered:
                suggestions.append(f"Languages in {location} in 3000 BCE")
                suggestions.append(f"Civilizations in {location} in 1000 BCE")
                suggestions.append(f"Battles in {location} in 500 CE")
                break

    if lowered.startswith("what"):
        suggestions.extend(
            (
                "What languages were spoken in Mesopotamia?",
                "What civilizations existed in 3000 BCE?",
                "What battles were fought in Europe?",
                "What religions originated in the Middle East?",
            )
        )

    if len(suggestions) < 3:
        for pattern in QUERY_PATTERNS:
            if lowered[:4] in pattern.lower():
                suggestions.append(pattern)

    return list(dict.fromkeys(suggestions))[:8]


__all__ = [
    "CLICK_RADIUS_KM",
    "DEFAULT_RADIUS_KM",
    "ENTITY_TYPE_KEYWORDS",
    "KNOWN_LOCATIONS",
    "QUERY_PATTERNS",
    "RESULT_LIMIT",
    "answer",
    "detect_entity_type",
    "format_year",
    "haversine_km",
    "in_time_range",
    "parse_coordinates",
    "parse_location_name",
    "parse_natural_language_query",
    "parse_year",
    "query_suggestions",
    "spatial_search",
    "what_was_here",
]
