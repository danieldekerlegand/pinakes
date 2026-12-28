"""Search by question: *"What languages were spoken in Mesopotamia in 3000 BCE?"*

A question is read as up to four parts: a kind of record, a place, a time, and what is
left, which is taken for a name. It is a keyword reader, not a model:

* the first word for a kind is the one meant: "battles during the Roman Empire" asks
  for battles;
* a place is one of ``KNOWN_LOCATIONS``, else any settlement, site or civilization of
  that name. In a civilization is within its borders, and in its years unless others
  are asked for;
* a time (:mod:`pinakes.search.periods`) leaves out the records that lay outside
  it, and those with no date, of which nothing can be said.

What the reader could not use is never dropped in silence. The answer's ``query`` says:

* ``unknownPlace``: a place not on record. The results, if any, only mention it;
* ``unknownPeriod``: a time with no years to it, as "the Bronze Age". No results;
* ``ignored``: words that say nothing to the search;
* ``elsewhere``: what was asked for by name is not on record at that place and time, and
  is given with its own;
* ``readAs``: the place that a misspelt one was taken for;
* ``widenedYears``: no battle was fought in the year, and these were that near to it.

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

from rapidfuzz.distance import OSA

from pinakes.analytics.jsmath import to_fixed
from pinakes.lexicons.record import KINDS, Records, records
from pinakes.search.index import Document, fold, search_index
from pinakes.search.periods import Period, join_thousands, read_period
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
    "central africa": 1300,
    "east africa": 1700, "north africa": 2500, "south africa": 1100,
    "western europe": 1300, "eastern europe": 1500, "northern europe": 1300,
    "southern europe": 1700, "mediterranean": 2000, "silk road": 3000,
    "near east": 1300, "persia": 1000, "arabia": 1300, "andes": 2200,
    "mesoamerica": 1000, "scandinavia": 1000, "anatolia": 700, "egypt": 700,
    "england": 350, "scotland": 300, "ireland": 250, "crete": 150, "sicily": 200,
    "russia": 3000, "mexico": 1200, "peru": 900, "indonesia": 2200, "turkey": 700,
    "iran": 1000, "ethiopia": 700, "mongolia": 1100, "tibet": 900,
    "new zealand": 800, "asia": 5000, "brazil": 2200, "canada": 2700,
    "united states": 2300, "argentina": 1700, "algeria": 1000, "congo": 1100,
    "philippines": 900, "papua new guinea": 800, "malaysia": 1000, "chile": 1900,
    "norway": 900, "sweden": 800, "pakistan": 900, "sudan": 1000, "colombia": 900,
    "madagascar": 800,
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
    "central africa": {"lat": 1.0, "lng": 19.0},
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
    "england": {"lat": 52.5, "lng": -1.3},
    "scotland": {"lat": 56.8, "lng": -4.2},
    "ireland": {"lat": 53.3, "lng": -8.0},
    "spain": {"lat": 40.2, "lng": -3.6},
    "portugal": {"lat": 39.6, "lng": -8.0},
    "crete": {"lat": 35.2, "lng": 24.9},
    "sicily": {"lat": 37.6, "lng": 14.1},
    "romania": {"lat": 45.9, "lng": 25.0},
    "russia": {"lat": 58.0, "lng": 60.0},
    "turkey": {"lat": 39.0, "lng": 35.0},
    "syria": {"lat": 35.0, "lng": 38.5},
    "iraq": {"lat": 33.0, "lng": 43.7},
    "iran": {"lat": 32.4, "lng": 53.7},
    "ethiopia": {"lat": 9.1, "lng": 40.0},
    "nubia": {"lat": 20.0, "lng": 31.0},
    "madagascar": {"lat": -19.4, "lng": 46.7},
    "mongolia": {"lat": 46.8, "lng": 103.0},
    "tibet": {"lat": 31.5, "lng": 88.0},
    "vietnam": {"lat": 16.0, "lng": 107.5},
    "thailand": {"lat": 15.1, "lng": 101.0},
    "indonesia": {"lat": -2.5, "lng": 117.0},
    "mexico": {"lat": 23.6, "lng": -102.5},
    "peru": {"lat": -9.2, "lng": -75.0},
    "new zealand": {"lat": -41.8, "lng": 172.8},
    "asia": {"lat": 35.0, "lng": 90.0},
    "afghanistan": {"lat": 33.9, "lng": 66.0},
    "algeria": {"lat": 32.0, "lng": 3.0},
    "argentina": {"lat": -35.0, "lng": -65.0},
    "bangladesh": {"lat": 23.8, "lng": 90.3},
    "bolivia": {"lat": -16.7, "lng": -64.7},
    "brazil": {"lat": -10.8, "lng": -53.1},
    "cambodia": {"lat": 12.7, "lng": 105.0},
    "cameroon": {"lat": 5.7, "lng": 12.7},
    "canada": {"lat": 57.0, "lng": -100.0},
    "chad": {"lat": 15.4, "lng": 18.7},
    "chile": {"lat": -35.0, "lng": -71.3},
    "colombia": {"lat": 3.9, "lng": -73.1},
    "congo": {"lat": -2.9, "lng": 23.6},
    "finland": {"lat": 64.5, "lng": 26.3},
    "georgia": {"lat": 42.2, "lng": 43.5},
    "ghana": {"lat": 7.9, "lng": -1.2},
    "guatemala": {"lat": 15.7, "lng": -90.4},
    "israel": {"lat": 31.5, "lng": 35.0},
    "kenya": {"lat": 0.6, "lng": 37.8},
    "laos": {"lat": 18.5, "lng": 103.8},
    "libya": {"lat": 27.0, "lng": 18.0},
    "malaysia": {"lat": 3.8, "lng": 109.7},
    "mali": {"lat": 17.3, "lng": -3.5},
    "morocco": {"lat": 31.9, "lng": -6.3},
    "mozambique": {"lat": -17.3, "lng": 35.5},
    "myanmar": {"lat": 21.2, "lng": 96.5},
    "nepal": {"lat": 28.3, "lng": 83.9},
    "niger": {"lat": 17.4, "lng": 9.4},
    "nigeria": {"lat": 9.6, "lng": 8.1},
    "norway": {"lat": 64.5, "lng": 13.0},
    "pakistan": {"lat": 29.9, "lng": 69.3},
    "papua new guinea": {"lat": -6.5, "lng": 145.2},
    "philippines": {"lat": 11.8, "lng": 122.9},
    "poland": {"lat": 52.1, "lng": 19.4},
    "senegal": {"lat": 14.4, "lng": -14.5},
    "sudan": {"lat": 16.0, "lng": 30.0},
    "sweden": {"lat": 62.8, "lng": 16.7},
    "taiwan": {"lat": 23.8, "lng": 121.0},
    "tanzania": {"lat": -6.3, "lng": 34.8},
    "uganda": {"lat": 1.3, "lng": 32.4},
    "ukraine": {"lat": 49.0, "lng": 31.4},
    "united states": {"lat": 39.5, "lng": -98.4},
    "yemen": {"lat": 15.9, "lng": 47.6},
}

#: The words that ask for each kind. The first in the text wins, and the longest there.
ENTITY_TYPE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "language-family": ("language family", "language families"),
    "archaeological-culture": ("archaeological culture", "archaeological cultures"),
    "literary-tradition": (
        "literary tradition",
        "literary traditions",
        "literature",
        "literatures",
    ),
    "cooking-technique": (
        "cooking technique",
        "cooking techniques",
        "cooking method",
        "cooking methods",
    ),
    "architectural-style": (
        "architectural style",
        "architectural styles",
        "architecture",
    ),
    "musical-instrument": (
        "musical instrument",
        "musical instruments",
        "instrument",
        "instruments",
    ),
    "dance-tradition": ("dance", "dances"),
    "haplogroup": ("haplogroup", "haplogroups"),
    "kinship-system": ("kinship", "kinship system", "kinship systems"),
    "myth-motif": ("myth", "myths", "motif", "motifs"),
    "urheimat-hypothesis": ("homeland", "homelands", "urheimat"),
    "foodway-event": ("foodway", "foodways"),
    "cuisine-item": ("dish", "dishes"),
    "trade-route": ("trade route", "trade routes"),
    "writing-system": (
        "script",
        "scripts",
        "alphabet",
        "alphabets",
        "writing system",
        "writing systems",
    ),
    "language": ("language", "languages", "tongue", "tongues", "spoken", "speak"),
    "civilization": (
        "civilization",
        "civilizations",
        "empire",
        "empires",
        "kingdom",
        "kingdoms",
    ),
    "culture-profile": ("culture", "cultures"),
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
    "music-tradition": ("music", "musical", "song", "songs"),
    "cuisine": ("cuisine", "cuisines", "food", "foods", "cooking", "eat"),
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

#: The words that ask for a kind rather than name a record.
_KINDS_ASKED = {
    word
    for phrases in ENTITY_TYPE_KEYWORDS.values()
    for phrase in phrases
    for word in phrase.split()
}

#: The countries among the places, as the languages' own column has them.
COUNTRIES = {
    "afghanistan": "AF", "algeria": "DZ", "argentina": "AR", "australia": "AU",
    "bangladesh": "BD", "bolivia": "BO", "brazil": "BR", "cambodia": "KH",
    "cameroon": "CM", "canada": "CA", "chad": "TD", "chile": "CL", "china": "CN",
    "colombia": "CO", "congo": "CD", "egypt": "EG", "ethiopia": "ET", "finland": "FI",
    "france": "FR", "georgia": "GE", "germany": "DE", "ghana": "GH", "greece": "GR",
    "guatemala": "GT", "india": "IN", "indonesia": "ID", "iran": "IR", "iraq": "IQ",
    "ireland": "IE", "israel": "IL", "italy": "IT", "japan": "JP", "kenya": "KE",
    "laos": "LA", "libya": "LY", "madagascar": "MG", "malaysia": "MY", "mali": "ML",
    "mexico": "MX", "mongolia": "MN", "morocco": "MA", "mozambique": "MZ",
    "myanmar": "MM", "nepal": "NP", "new zealand": "NZ", "niger": "NE",
    "nigeria": "NG", "norway": "NO", "pakistan": "PK", "papua new guinea": "PG",
    "peru": "PE", "philippines": "PH", "poland": "PL", "portugal": "PT",
    "romania": "RO", "russia": "RU", "senegal": "SN", "south africa": "ZA",
    "spain": "ES", "sudan": "SD", "sweden": "SE", "syria": "SY", "taiwan": "TW",
    "tanzania": "TZ", "thailand": "TH", "turkey": "TR", "uganda": "UG",
    "ukraine": "UA", "united states": "US", "vietnam": "VN", "yemen": "YE",
}  # fmt: skip

#: Who comes from where, for "Chinese inventions".
DEMONYMS = {
    "african": "africa", "asian": "asia", "babylonian": "babylon", "chinese": "china",
    "egyptian": "egypt", "ethiopian": "ethiopia", "european": "europe",
    "french": "france", "german": "germany", "greek": "greece", "indian": "india",
    "indonesian": "indonesia", "iranian": "iran", "irish": "ireland",
    "italian": "italy", "japanese": "japan", "korean": "korea", "mexican": "mexico",
    "mesopotamian": "mesopotamia", "mongolian": "mongolia", "persian": "persia",
    "polynesian": "polynesia", "roman": "rome", "russian": "russia",
    "spanish": "spain", "thai": "thailand", "tibetan": "tibet", "turkish": "turkey",
    "vietnamese": "vietnam",
    "egyptians": "egypt", "greeks": "greece", "persians": "persia", "romans": "rome",
}  # fmt: skip

#: Kinds whose records lie where another record does, and the column that says which.
_HOMES = {
    "cuisine-item": ("cuisine", "cuisine_id"),
    "culture-profile": ("civilization", "civilization_id"),
}
#: The columns that name a place in words, for the records with no point.
_REGIONS = ("region", "origin_region", "geographic_origin", "region_of_origin")

_COORD_PAIR = re.compile(r"(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)")

_LEADS_TO_PLACE = "in|near|around|at|from|by|of|through|across|along|within|inside"
_WHERE = re.compile(
    rf"\b(?P<how>{_LEADS_TO_PLACE}|during|before|after|since)\s+(?P<the>the\s+)?"
    r"(?P<place>[^\W\d][^\d?,;]*?)"
    rf"(?=\s+(?:{_LEADS_TO_PLACE.replace('|of', '')}|during|before|after|since|about"
    r"|and|to)\b"
    r"|\s*[\d?,;.!]|\s*$)",
    re.IGNORECASE,
)
#: What follows "in" and is a time, though not one with years.
_AN_AGE = re.compile(
    r"\b(?:age|ages|era|period|times?|antiquity|dynasty|middle ages|prehistory)$",
    re.IGNORECASE,
)
_IN_THE_TIME_OF = re.compile(
    r"\b(?:in|at|during)\s+the\s+(?:times?|days|age|era)\s+of\b", re.IGNORECASE
)
#: What narrows a place to a part of it that the atlas has no bounds for.
_PARTS = frozenset(
    """north south east west northern southern eastern western central upper lower
    northeast northwest southeast southwest""".split()
)
#: Words of a question that say nothing of what it asks for.
_ASKING = frozenset(
    """a about all an and any anywhere are around at be been before by capital could did
    do does during exist existed exists find first for from give had has have how i
    in inside is it like list located long many me most much near of old on or
    originate originated people peoples show some tell than that the their them
    there these they this through to today use used was were what when where which
    who whom whose why with within year years made make founded built come comes
    came live lived wrote written write spoke speaks spoken speak worshipped fought
    happened happen go going see know across along pass passed passes passing found
    history world world's ever century millennium after since until between bce bc
    ce ad fall fell end ended begin began start started rise rose arise arose eat
    ate eaten famous main major known called named kind kinds type types please
    there's who's what's""".split()
)


def parse_year(text: str) -> int | None:
    """``"3000 BCE"`` → ``-3000``; a longer time gives its middle year."""
    found = read_period(_COORD_PAIR.sub(" ", join_thousands(text)))
    return found[0].year if found else None


def parse_coordinates(text: str) -> dict[str, float] | None:
    """``"35.5, 44.2"`` → ``{"lat": 35.5, "lng": 44.2}``, when both are in range."""
    match = _COORD_PAIR.search(join_thousands(text))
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
    """The kind whose word comes first in the text, else ``None``."""
    found = [
        (match.start(), -len(keyword), entity_type)
        for entity_type, keywords in ENTITY_TYPE_KEYWORDS.items()
        for keyword in keywords
        if (match := re.search(rf"\b{re.escape(keyword)}\b", text, re.IGNORECASE))
    ]
    return min(found)[2] if found else None


def _years_asked(text: str) -> Record:
    """The bounds of a time that is longer than a year."""
    found = read_period(_COORD_PAIR.sub(" ", join_thousands(text)))
    if not found or found[0].start == found[0].end:
        return {}
    return {"years": {"start": found[0].start, "end": found[0].end}}


def _place_on_record(name: str, known: Records) -> Record | None:
    """A settlement, a site or a civilization of this name, as a query has a place."""
    for kind in ("settlement", "archaeological-site", "civilization"):
        if (found := known.find(kind, name)) and (point := _point(known, kind, found)):
            place = {"locationName": name, "coordinates": point}
            if kind == "civilization":
                place["within"] = found
            return place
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
        **_years_asked(trimmed),
        "radiusKm": DEFAULT_RADIUS_KM
        if coordinates
        else REACH_KM.get(name or "", DEFAULT_RADIUS_KM),
    }


def _subject(text: str, kind: str | None = None) -> tuple[str, str]:
    """What a question names, once its place and time are out of it: "Zeus" in
    "Who was Zeus?".

    Given with the words for a kind ("Epic of Gilgamesh") and without; both ``""`` when
    only the kind is left, as battles are then asked for and not named. Only the words
    for the kind asked for count: in "god of war" the war is what the god is asked by.
    """
    words = [
        word
        for word in re.findall(r"\w[\w'’-]*", text)
        if fold(word) not in _ASKING
    ]
    of_kind = {
        word
        for phrase in ENTITY_TYPE_KEYWORDS.get(kind or "", ())
        for word in phrase.split()
    }
    named = [word for word in words if fold(word) not in (of_kind or _KINDS_ASKED)]
    return " ".join(words) if named else "", " ".join(named)


def _has_words(name: str, words: str) -> bool:
    """Whether the name has every one of the words, whole."""
    return set(re.findall(r"\w+", fold(words))) <= set(re.findall(r"\w+", fold(name)))


#: A question about one thing: its name is all there is to it.
_ABOUT_ONE = re.compile(
    r"^(?:what|where|who|when)(?:'s|\s+(?:is|are|was|were|did))\s+(?:the\s+)?"
    r"(?P<name>[^\d?,;]+?)\s*\??$",
    re.IGNORECASE,
)
#: What is asked of a thing in such a question besides where or when it was.
_FATES = frozenset(
    "fall fell end ended begin began start started rise rose exist located the".split()
)


def _misspelt(place: str) -> str | None:
    """The known place that this is one slip away from, if there is only one."""
    name = fold(place)
    near = [
        each
        for each in KNOWN_LOCATIONS
        if len(name) > 3 and OSA.distance(name, each) < 2
    ]
    return near[0] if len(near) == 1 else None


def _nothing(parsed: Record, **said: str) -> Record:
    return {"results": [], "query": parsed | said, "totalCount": 0}


def answer(query: str, lexicons: Path) -> dict[str, Any]:
    """The records a question asks for."""
    parsed = parse_natural_language_query(query)
    if not parsed["raw"]:
        return _nothing(parsed)
    known = records(lexicons)
    index = search_index(lexicons)

    exact = [
        document
        for document, _ in index.search(parsed["raw"])[:20]
        if _subject(parsed["raw"])[0]
        and document.entity_type in KINDS
        and fold(parsed["raw"]) in map(fold, document.names)
    ]
    if exact:
        # "Empire of Vietnam" is one of them, and does not ask for the empires there
        found = list(_placed(_ANYWHERE, exact, known))
        return {"results": found, "query": parsed, "totalCount": len(found)}

    if about := _ABOUT_ONE.search(parsed["raw"]):
        # "What is the Silk Road?" asks for it, and not for what lay along it
        asked = " ".join(
            word for word in about["name"].split() if fold(word) not in _FATES
        )
        one = [
            document
            for document, _ in index.search(asked)[:50]
            if document.entity_type in KINDS
            and fold(asked) in map(fold, document.names)
        ]
        if one:
            found = list(_placed(_ANYWHERE, one, known))
            return {"results": found, "query": parsed, "totalCount": len(found)}

    def is_a_name(words: str) -> bool:
        return any(
            relevance >= NAMED and any(_has_words(name, words) for name in hit.names)
            for hit, relevance in index.search(words)[:20]
        )

    text = join_thousands(parsed["raw"])
    if parsed["coordinates"] and parse_coordinates(text):
        text = _COORD_PAIR.sub(" ", text, count=1)
    if timed := read_period(text):
        text = timed[1]
    text = _IN_THE_TIME_OF.sub("during", text)

    for match in _WHERE.finditer(text):
        how, words = match["how"].lower(), match["place"].split()
        while words and fold(words[-1]) in _ASKING:
            words.pop()
        place = " ".join(words)
        timely = how in ("during", "before", "after", "since")
        if not place or (not timely and parse_location_name(place)):
            continue
        whole, named = _subject(text, parsed["entityType"])
        if (how == "of" or " " in named) and is_a_name(whole):
            # "The Battle of Hastings" is one name, and is not somewhere near Hastings
            continue
        rest = text.replace(match[0], " ")
        if timely and not parsed["year"]:
            if period := _time_of(place, how, known):
                parsed |= {"year": period.year, "years": _bounds(period)}
                if (parsed["locationName"] or "\0") in place.lower():
                    # "before Rome" is a time, and nowhere near Rome
                    parsed |= {"locationName": None, "coordinates": None}
                text = rest
                continue
        if timely or _AN_AGE.search(place):
            return _nothing(parsed, unknownPeriod=f"{match['the'] or ''}{place}")
        if parsed["coordinates"]:
            continue
        if spot := _place_on_record(place, known):
            parsed |= spot
            if "within" in spot and not parsed["year"]:
                if period := _time_of(place, "during", known):
                    parsed |= {"year": period.year, "years": _bounds(period)}
            text = rest
        elif how not in ("of", "by"):
            if near := _misspelt(place):
                parsed |= {
                    "readAs": near,
                    "locationName": near,
                    "coordinates": KNOWN_LOCATIONS[near],
                    "radiusKm": REACH_KM.get(near, DEFAULT_RADIUS_KM),
                }
            else:
                parsed |= {"unknownPlace": place}
            text = rest

    if parsed["coordinates"] and parsed["locationName"]:
        words = re.escape(parsed["locationName"])
        text = re.sub(rf"\b{words}\b", " ", text, flags=re.IGNORECASE)

    whole, meant = _subject(text, parsed["entityType"])
    if parsed["coordinates"] and meant and set(fold(meant).split()) <= _PARTS:
        # "South India" is not a name to look for
        parsed |= {"ignored": meant}
        meant = ""
    kind = parsed["entityType"]
    if meant:
        # "Epic of Gilgamesh": the other epics are no answer
        by_meaning = [hit for hit in index.search(meant) if hit[0].entity_type in KINDS]
        about_it = {id(document) for document, _ in by_meaning}
        hits = [hit for hit in index.search(whole) if id(hit[0]) in about_it]

        # A word that no record has is a misspelt one, and the index saw to that
        spelt = " ".join(word for word in meant.split() if index.knows(word))

        def mentioned(document: Document) -> bool:
            said = (*document.names, document.description, *document.details)
            return _has_words(" ".join(said), spelt)

        def pick(some: list[tuple[Document, float]], least: float) -> list[Document]:
            return [
                document
                for document, relevance in some
                if relevance >= least and (least == NAMED or mentioned(document))
            ]

        def only(some: list[tuple[Document, float]]) -> list[tuple[Document, float]]:
            return [hit for hit in some if hit[0].entity_type == kind]

        for some, least in (
            (only(hits), NAMED),
            # "Greek gods", "god of war"
            (only(by_meaning), MENTIONED),
            (hits, NAMED),
            # "Where was silk invented?": no invention, but there is silk
            (by_meaning, NAMED if kind else MENTIONED),
        ):
            if kind and some is hits and fold(meant) in DEMONYMS:
                break
            if chosen := pick(some, least):
                break
        home = DEMONYMS.get(fold(meant))
        if kind and home and not chosen and not parsed["coordinates"]:
            # "Chinese inventions"
            parsed |= {
                "locationName": home,
                "coordinates": KNOWN_LOCATIONS[home],
                "radiusKm": REACH_KM.get(home, DEFAULT_RADIUS_KM),
            }
            return spatial_search(parsed, lexicons)
        if chosen:
            found = list(_placed(parsed, chosen, known))
            if not found and least == NAMED:
                # Asked for by name: there it is, with its own years and place to read
                parsed |= {"elsewhere": True}
                found = list(_placed(_ANYWHERE, chosen, known))
            if found:
                return {
                    "results": found[:RESULT_LIMIT],
                    "query": parsed,
                    "totalCount": len(found),
                }
        parsed |= {"ignored": meant}
        if not (parsed["coordinates"] or parsed["year"] or "unknownPlace" in parsed):
            return _nothing(parsed)
    if unknown := parsed.get("unknownPlace"):
        # Not a place to measure from, but some records say it in words
        kinds = (kind,) if kind else LOCATED
        said = [
            document
            for document in index.documents
            if document.entity_type in kinds
            and any(
                _has_words(each, unknown)
                for each in (*document.names, document.description, *document.details)
            )
        ]
        found = list(_placed(parsed, said, known))
        return {
            "results": found[:RESULT_LIMIT],
            "query": parsed,
            "totalCount": len(found),
        }
    return spatial_search(parsed, lexicons)


#: The relevance from which a hit has every word asked for in its name.
NAMED = 0.7
#: The same, in its name or in what is told of it.
MENTIONED = 0.35


_ANYWHERE: Record = {}


def _bounds(period: Period) -> Record:
    return {"start": period.start, "end": period.end}


def _time_of(name: str, how: str, known: Records) -> Period | None:
    """The years during, before or after the record of this name."""
    for kind in (
        "civilization",
        "culture-profile",
        "archaeological-culture",
        "settlement",
        "religion",
        "battle",
    ):
        if not (found := known.find(kind, name)):
            continue
        start, end = known.years(kind, found).values()
        if how == "before" and start is not None:
            return Period(None, start - 1)
        if how == "since" and start is not None:
            return Period(start, None)
        if how == "after" and end is not None:
            return Period(end + 1, None)
        if how == "during" and (start is not None or end is not None):
            return Period(start, end)
    return None


# ── Spatial search ───────────────────────────────────────────────────────────


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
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
    return year is None or Period(year, year).meets(start, end)


def _period(query: Record) -> Period | None:
    if years := query.get("years"):
        return Period(**years)
    year = query.get("year")
    return None if year is None else Period(year, year)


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
    origin: Point,
    period: Period | None,
    known: Records,
    kind: str,
    identifier: str,
) -> float | None:
    """How far off it lay: 0 inside its outline of that time, else to the nearest edge.

    A language's outline is left aside: its point is where it is said to be spoken.
    """
    point = known.place(kind, identifier)
    spots = [(point["lng"], point["lat"])] if point else []
    if kind != "language":
        outlines = known.outlines(kind, identifier)
        dated = [each for each in outlines if period and period.meets(*each[:2])]
        for _, _, geometry in dated or outlines:
            if any(_holds(ring, origin) for ring in _rings(geometry)):
                return 0.0
            spots.extend(_vertices(geometry["coordinates"]))
    if not spots:
        home = _home(known, kind, identifier)
        return _distance(origin, period, known, *home) if home else None
    return min(haversine_km(origin["lat"], origin["lng"], y, x) for x, y in spots)


def _inside(rings: list[Any], known: Records, kind: str, identifier: str) -> bool:
    """Whether a record lies within the borders, or some of its path or area does."""
    if point := known.place(kind, identifier):
        spots = [point]
    else:
        spots = [
            {"lat": lat, "lng": lng}
            for _, _, geometry in known.outlines(kind, identifier)
            for lng, lat in _vertices(geometry["coordinates"])
        ]
    if not spots:
        home = _home(known, kind, identifier)
        return home is not None and _inside(rings, known, *home)
    return any(_holds(ring, spot) for ring in rings for spot in spots)


def _home(known: Records, kind: str, identifier: str) -> tuple[str, str] | None:
    """The record that this one lies where it does: a dish, where its cuisine is."""
    if kind not in _HOMES:
        return None
    other, column = _HOMES[kind]
    found = known.find(other, known.text(kind, identifier, column))
    return (other, found) if found else None


def _placed(
    query: Record, documents: Iterable[Document], known: Records
) -> Iterator[Record]:
    """Those of the documents that lay near the place and in the year asked for."""
    origin, period = query.get("coordinates"), _period(query)
    place = query.get("locationName")
    borders = [
        ring
        for _, _, geometry in known.outlines("civilization", query["within"])
        for ring in _rings(geometry)
    ] if query.get("within") else []
    for document in documents:
        kind, identifier = document.entity_type, document.id
        years = known.years(kind, identifier)
        if period and not period.meets(*years.values()):
            continue
        distance = None
        country = COUNTRIES.get(str(place).lower()) if kind == "language" else None
        spoken_in = known.text(kind, identifier, "countries") if country else ""
        if spoken_in:
            if country not in re.findall(r"\w+", spoken_in):
                continue
            if origin:
                distance = _distance(origin, period, known, kind, identifier)
        elif borders:
            if not _inside(borders, known, kind, identifier):
                continue
            distance = 0.0
        elif origin:
            distance = _distance(origin, period, known, kind, identifier)
            if distance is None:
                # No point to measure to, but its region may be the place's own name
                if not place or not any(
                    _has_words(known.text(kind, identifier, column), place)
                    for column in _REGIONS
                ):
                    continue
            elif distance > query.get("radiusKm", DEFAULT_RADIUS_KM):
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
    year = query.get("year")
    if not results and kind == "battle" and year is not None and not query.get("years"):
        near = {"start": year - NEAR_YEARS, "end": year + NEAR_YEARS}
        if results := list(_placed(query | {"years": near}, documents, known)):
            query = query | {"widenedYears": NEAR_YEARS}

    wide = str(query.get("locationName")).lower() in {*COUNTRIES, *REACH_KM}

    def order(result: Record) -> tuple[int, float, str]:
        """Nearest first, or in a wide place the
        best known and most widespread; else what began nearest the year."""
        name = str(result["displayName"])
        if result["entityType"] == "language" and wide:
            spread = re.findall(
                r"\w+", known.text("language", result["id"], "countries")
            )
            undated = result["timePeriod"] is None
            far = (result["distanceKm"] or 0) > query["radiusKm"]
            return (far * 2 + undated, -float(len(spread)), name)
        if (distance := result["distanceKm"]) is not None:
            return (0, distance, name)
        start = known.years(result["entityType"], result["id"])["start"]
        if year is None or start is None or query.get("coordinates"):
            return (1, 0.0, name)
        return (1, abs(start - year), name)

    results.sort(key=order)
    return {
        "results": results[:RESULT_LIMIT],
        "query": query,
        "totalCount": len(results),
    }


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
