"""The full-text index behind global search: SQLite FTS5, held in memory.

Every record of every kind is one row with two columns, its names
and its details. A query word matches the start of a word, whatever its case or accents.
A word that matches nothing is taken for a misspelling and swapped for the closest words
in the index. Records whose *name* matches come before those that only mention the word.

The index is rebuilt when a lexicon file changes.
"""

from __future__ import annotations

import re
import sqlite3
import threading
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from rapidfuzz import fuzz, process
from rapidfuzz.distance import OSA

from pinakes.lexicons import storage
from pinakes.lexicons.record import KINDS, records

Record = dict[str, Any]

#: How much of a word may differ and still be the same word misspelt.
MIN_SPELLING_SIMILARITY = 0.75
#: Shorter words are too easily mistaken for one another.
MIN_MISSPELT_LENGTH = 4
MAX_SPELLINGS = 3

#: What a query word is worth when only a record's details mention it.
DETAIL_WEIGHT = 0.5
#: How much of the score is matched words; the rest is how close the whole name is.
WORDS_SHARE = 0.7
#: What the closeness of a name counts for when it only begins as the query does.
PART_OF_A_WORD = 0.3


@dataclass(frozen=True)
class Document:
    """One searchable record. ``names[0]`` is the name it is shown under."""

    entity_type: str
    id: str
    link: str
    description: str
    names: tuple[str, ...]
    details: tuple[str, ...]


#: The letters that Unicode does not write as a plain one with a mark.
_PLAIN = str.maketrans({"đ": "d", "ð": "d", "ł": "l", "ø": "o", "ħ": "h", "ı": "i"})


def fold(text: str) -> str:
    """Lower case, without accents, with single spaces."""
    plain = "".join(
        char
        for char in unicodedata.normalize("NFKD", text)
        if not unicodedata.combining(char)
    )
    return " ".join(plain.lower().translate(_PLAIN).split())


def _spellings(name: str) -> Iterator[str]:
    """The name, and what someone types who leaves out its accents or its hyphens."""
    yield name
    folded = fold(name)
    yield folded
    for word in folded.split():
        if len(re.findall(r"\w+", word)) > 1:
            yield re.sub(r"[^\w]", "", word)


def score(words: float, query: str, names: tuple[str, ...]) -> float:
    """Relevance in ``[0, 1]`` from the share of words matched and the closest name."""
    folded = fold(query)
    asked = set(re.findall(r"\w+", folded))

    def closeness_of(name: str) -> float:
        plain = fold(name)
        # "Roman" is meant whole in "Roman Art", and is only the letters of "Romansh"
        whole = asked <= set(re.findall(r"\w+", plain))
        return fuzz.ratio(folded, plain) * (1 if whole else PART_OF_A_WORD)

    closeness = max(map(closeness_of, names), default=0.0)
    return round(WORDS_SHARE * words + (1 - WORDS_SHARE) * closeness / 100, 4)


def name_score(query: str, name: str) -> float:
    """The same relevance for a name from outside the index, 0 when no word matches."""
    words = fold(name).split()
    tokens = fold(query).split()
    matched = sum(any(word.startswith(t) for word in words) for t in tokens)
    return score(matched / len(tokens), query, (name,)) if matched else 0.0


class SearchIndex:
    def __init__(self, documents: list[Document]) -> None:
        self.documents = documents
        # The request threads share one connection, and take turns with it.
        self._turn = threading.Lock()
        self._db = sqlite3.connect(":memory:", check_same_thread=False)
        self._db.executescript(
            """
            CREATE VIRTUAL TABLE records USING fts5(
                names, details, content='', prefix='2 3',
                tokenize="unicode61 remove_diacritics 2"
            );
            CREATE VIRTUAL TABLE words USING fts5vocab(records, 'row');
            """
        )
        self._db.executemany(
            "INSERT INTO records(rowid, names, details) VALUES (?, ?, ?)",
            (
                (
                    row,
                    "\n".join(s for name in document.names for s in _spellings(name)),
                    "\n".join(document.details),
                )
                for row, document in enumerate(documents)
            ),
        )
        self._words = [term for (term,) in self._db.execute("SELECT term FROM words")]
        self._vocabulary = frozenset(self._words)

    def knows(self, word: str) -> bool:
        """Whether some record has the word, spelt so."""
        return set(re.findall(r"\w+", fold(word))) <= self._vocabulary

    def search(self, query: str) -> list[tuple[Document, float]]:
        """Every record that matches any word of the query, best first."""
        # SQLite ends a string at NUL.
        tokens = list(dict.fromkeys(query.replace("\0", " ").split()))
        totals: dict[int, float] = {}
        for token in tokens:
            for row, weight in self._matches(token).items():
                totals[row] = totals.get(row, 0.0) + weight
        hits = [
            (document, score(total / len(tokens), query, document.names))
            for row, total in totals.items()
            for document in (self.documents[row],)
        ]
        hits.sort(key=lambda hit: (-hit[1], hit[0].names[0], hit[0].id))
        return hits

    def _matches(self, token: str) -> dict[int, float]:
        found = self._rows(_starting_with(token))
        folded = fold(token)
        parts = re.findall(r"\w+", folded)
        if len(parts) > 1:
            # A description may spell it so when the record it names does not
            for spelt in (self._matches_every, self._matches_any):
                if 1.0 in found.values():
                    break
                found = _best(found, spelt(parts))
            return found
        if folded != token:
            found = _best(found, self._rows(_starting_with(folded)))
        if folded in self._vocabulary or len(folded) < MIN_MISSPELT_LENGTH:
            return found
        for word, similarity, _ in process.extract(
            folded,
            self._words,
            scorer=OSA.normalized_similarity,
            score_cutoff=MIN_SPELLING_SIMILARITY,
            limit=MAX_SPELLINGS,
        ):
            for row, weight in self._rows(_phrase(word)).items():
                found[row] = max(found.get(row, 0.0), weight * similarity)
        return found

    def _matches_every(self, parts: list[str]) -> dict[int, float]:
        """The records with every part of a hyphenated word, each spelt as it may be."""
        each = [self._matches(part) for part in parts]
        shared = set(each[0]).intersection(*each[1:])
        return {row: sum(m[row] for m in each) / len(each) for row in shared}

    def _matches_any(self, parts: list[str]) -> dict[int, float]:
        """The word written as one, else the share of its parts each record has."""
        if found := self._matches("".join(parts)):
            return found
        totals: dict[int, float] = {}
        for part in parts:
            for row, weight in self._matches(part).items():
                totals[row] = totals.get(row, 0.0) + weight / len(parts)
        return totals

    def _rows(self, expression: str) -> dict[int, float]:
        def rows(match: str) -> list[int]:
            sql = "SELECT rowid FROM records WHERE records MATCH ?"
            with self._turn:
                return [row for (row,) in self._db.execute(sql, (match,)).fetchall()]

        found = dict.fromkeys(rows(expression), DETAIL_WEIGHT)
        found.update(dict.fromkeys(rows(f"names : {expression}"), 1.0))
        return found


def _best(one: dict[int, float], other: dict[int, float]) -> dict[int, float]:
    return {row: max(one.get(row, 0), other.get(row, 0)) for row in one | other}


def _phrase(word: str) -> str:
    return '"' + word.replace('"', '""') + '"'


def _starting_with(word: str) -> str:
    return _phrase(word) + "*"


def search_index(lexicons: Path) -> SearchIndex:
    """The index over a lexicon directory as its files now stand."""
    files = sorted(Path(lexicons).glob("*.tsv"))
    stats = ((file.name, file.stat()) for file in files)
    stamp = tuple((name, stat.st_mtime_ns, stat.st_size) for name, stat in stats)
    return _build(Path(lexicons), stamp)


@lru_cache(maxsize=2)
def _build(lexicons: Path, _stamp: tuple[tuple[str, int, int], ...]) -> SearchIndex:
    return SearchIndex(list(_documents(lexicons)))


#: What tells records of one kind apart, for the kinds that have no text of their own.
_ABOUT = (
    "description",
    "summary_description",
    "author",
    "type",
    "category",
    "haplogroup_type",
    "region",
    "region_of_origin",
    "geographic_origin",
    "proposed_region",
    "pantheon",
    "domain",
)


def _documents(lexicons: Path) -> Iterator[Document]:
    """Every record once: the well-described kinds first, then all the others."""
    known = records(lexicons)
    described = set()
    for document in _described(lexicons):
        described.add(document.entity_type)
        kind, identifier = document.entity_type, document.id
        if kind not in KINDS or known.first(kind, identifier) == identifier:
            yield document
    for kind, identifier in known.all():
        if kind in described or known.first(kind, identifier) != identifier:
            continue
        about = [known.text(kind, identifier, column) for column in _ABOUT]
        about = [text for text in about if text]
        names = [known.name(kind, identifier)] + [
            known.text(kind, identifier, column)
            for column in ("native_name", "alternate_names", "modern_name")
        ]
        yield Document(
            entity_type=kind,
            id=identifier,
            link=f"/entity/{kind}/{identifier}",
            description=_cut(about[0] if about else ""),
            names=tuple(name for name in names if name),
            details=tuple(about),
        )


def _cut(text: str, most: int = 120) -> str:
    """The text, or as many of its whole words as fit."""
    return text if len(text) <= most else text[:most].rsplit(" ", 1)[0] + "…"


# ── The records ──────────────────────────────────────────────────────────────


def _text(record: Record, key: str) -> str:
    value = record.get(key)
    if isinstance(value, list):
        return " ".join(str(item) for item in value)
    if value is None or isinstance(value, (bool, dict)):
        return ""
    return str(value)


def _document(
    entity_type: str,
    path: str,
    record: Record,
    description: str,
    *details: str,
    names: tuple[str, ...] = ("name",),
    identifier: str = "",
    shown_as: str = "",
) -> Document:
    identifier = identifier or str(record["id"])
    found = tuple(value for key in names if (value := _text(record, key)))
    return Document(
        entity_type=entity_type,
        id=identifier,
        link=f"/{path}/{identifier}",
        description=description,
        names=(shown_as, *found) if shown_as else found or (identifier,),
        details=tuple(value for key in details if (value := _text(record, key))),
    )


def _summary(record: Record, otherwise: str) -> str:
    return _cut(_text(record, "description")) or _text(record, otherwise)


def _described(lexicons: Path) -> Iterator[Document]:
    for r in storage.load_languages(lexicons):
        native = _text(r, "nativeName")
        yield _document(
            "language",
            "languages",
            r,
            f"{native} — {r['id']}" if native else str(r["id"]),
            names=("name", "nativeName", "id"),
        )
    for r in storage.load_base_words(lexicons):
        yield _document(
            "word",
            "words",
            r,
            _text(r, "definition") or _text(r, "category"),
            "definition",
            "category",
            names=("word",),
        )
    for r in storage.language_families_with_counts(lexicons):
        yield _document("language-family", "language-families", r, "Language family")
    for r in storage.load_writing_systems(lexicons):
        yield _document(
            "writing-system",
            "writing-systems",
            r,
            f"{r['type']} — {r['direction']} — {r['originRegion']}",
            "type",
            "originRegion",
        )
    for r in storage.load_battles(lexicons):
        yield _document(
            "battle",
            "battles",
            r,
            _text(r, "warName"),
            "warName",
            "belligerents",
            "significance",
        )
    for r in storage.load_migration_routes(lexicons):
        yield _document(
            "migration-route",
            "migration-routes",
            r,
            _summary(r, "routeType"),
            "description",
            "peoples",
        )
    for r in storage.load_religions(lexicons):
        yield _document(
            "religion",
            "religions",
            r,
            f"{r['religionType']} — {r['originRegion']}",
            "originRegion",
            "religionType",
            "description",
        )
    for r in storage.load_music_traditions(lexicons):
        yield _document(
            "music-tradition",
            "music-traditions",
            r,
            _summary(r, "region"),
            "region",
            "description",
        )
    for r in storage.load_musical_instruments(lexicons):
        yield _document(
            "musical-instrument",
            "musical-instruments",
            r,
            f"{r['instrumentFamily']} — {r['originRegion']}",
            "instrumentFamily",
            "originRegion",
        )
    for r in storage.load_cuisines(lexicons):
        yield _document(
            "cuisine", "cuisines", r, _summary(r, "region"), "region", "description"
        )
    for r in storage.load_cuisine_items(lexicons):
        yield _document(
            "cuisine-item", "cuisine-items", r, str(r["foodType"]), "foodType"
        )
    for r in storage.load_art_traditions(lexicons):
        yield _document(
            "art-tradition",
            "art-traditions",
            r,
            _summary(r, "category"),
            "category",
            "description",
        )
    for r in storage.load_architectural_styles(lexicons):
        yield _document(
            "architectural-style",
            "architectural-styles",
            r,
            _summary(r, "stylePeriod"),
            "stylePeriod",
            "region",
            "description",
        )
    for r in storage.load_kinship_systems(lexicons):
        yield _document(
            "kinship-system",
            "kinship-systems",
            r,
            f"{r['descentRule']} — {r['residenceRule']}",
            "descentRule",
            "residenceRule",
            names=("systemType", "id"),
            shown_as=f"{r['systemType']} ({r['id']})",
        )
    for r in storage.load_trade_goods(lexicons):
        yield _document(
            "trade-good",
            "trade-goods",
            r,
            f"{r['category']} — {r['originRegion']}",
            "category",
            "economicSignificance",
        )
    for r in storage.load_foodway_events(lexicons):
        yield _document(
            "foodway-event",
            "foodway-events",
            r,
            f"{r['foodItem']} — {r['mechanism']}",
            "foodItem",
            "mechanism",
        )
    for feature in storage.load_civilizations(lexicons):
        r = feature["properties"]
        capital = _text(r, "capital")
        parts = (
            _text(r, "politicalStructure"),
            f"Capital: {capital}" if capital else "",
        )
        yield _document(
            "civilization",
            "civilizations",
            r,
            " — ".join(part for part in parts if part),
            "capital",
            "politicalStructure",
            identifier=_text(r, "civilizationId") or str(feature["id"]),
        )
    for feature in storage.load_archaeological_sites(lexicons):
        r = feature["properties"]
        yield _document(
            "archaeological-site",
            "archaeological-sites",
            r,
            _text(r, "siteType"),
            "siteType",
            "findings",
            identifier=_text(r, "siteId") or str(feature["id"]),
        )
