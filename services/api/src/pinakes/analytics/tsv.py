"""Reading the lexicon corpus the way `server/tsv-storage.ts` reads it.

The TypeScript loaders these engines were ported off share two helpers —
``parseTsv`` (a plain `split("\\t")`, blank lines dropped) and ``getIdx`` (a
required column, or throw) — plus a per-loader vocabulary of "this cell may be
absent" reads that is reproduced here rather than tidied, because every one of
them is observable through the API:

* ``header.indexOf(name)`` returning ``-1`` is how an **optional** column is
  read; ``getIdx`` throwing is how a **required** one is. A corpus that has lost
  its `id` column is broken, not empty.
* ``row[idx] || fallback`` means a blank cell falls back, and JavaScript hands
  back ``undefined`` for a short row — so a row with fewer cells than the header
  reads as blank rather than raising.
* A JSON-array cell that fails to parse is an **empty list**, never an error.
  Half the corpus's array columns are hand-authored.
* ``parseInt(cell, 10)`` stops at the first non-digit, and the literal string
  ``"null"`` is a deliberate sentinel the loaders test for by name.

:mod:`pinakes.collab.citable` carries private copies of the first two. They stay
separate on purpose: that module resolves *one row by id* out of four files and
is documented as not being the corpus storage layer, while everything here reads
whole tables. The general reader is still `tasks/chief/63-port-entity-search.json`'s
job, and neither module is a head start on it.
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path
from typing import Any

_LINES = re.compile(r"\r?\n")

#: The leading-integer prefix `parseInt(x, 10)` consumes.
_LEADING_INT = re.compile(r"\s*[+-]?\d+")

#: A `Number(x)`-parseable numeric literal, which — unlike `parseInt` — must
#: match the *whole* (trimmed) string.
_FULL_NUMBER = re.compile(r"[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")

#: The decimal prefix `parseFloat(x)` consumes, `Infinity` included.
_LEADING_FLOAT = re.compile(
    r"\s*[+-]?(Infinity|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)"
)


class MissingColumnError(RuntimeError):
    """A lexicon file is missing a column the loader requires (``getIdx`` threw)."""


def parse_tsv(text: str) -> tuple[list[str], list[list[str]]]:
    """Split a TSV into ``(header, rows)``. Blank lines are dropped."""
    lines = [line for line in _LINES.split(text) if line.strip() != ""]
    if not lines:
        return [""], []
    return lines[0].split("\t"), [line.split("\t") for line in lines[1:]]


def read_tsv(lexicons: Path, filename: str) -> tuple[list[str], list[list[str]]] | None:
    """``readFileIfExists`` + ``parseTsv``: ``None`` when the file is not there.

    An absent file is an empty domain, never an error — that is the contract the
    TypeScript loaders were built on, and it is why a mistyped path there failed
    quietly (`server/CLAUDE.md`). Assert on counts, not on a 200.
    """
    path = Path(lexicons) / filename
    if not path.is_file():
        return None
    return parse_tsv(path.read_text(encoding="utf-8"))


def index_of(header: list[str], name: str) -> int:
    """``header.indexOf(name)`` — ``-1`` for a column that may be absent."""
    return header.index(name) if name in header else -1


def required_index(header: list[str], name: str) -> int:
    """``getIdx(header, name)`` — the column's position, or raise."""
    position = index_of(header, name)
    if position < 0:
        raise MissingColumnError(f"Missing column '{name}' in TSV header")
    return position


def cell(row: list[str], index: int) -> str:
    """One cell. A negative index or short row is blank, as ``undefined`` was."""
    return row[index] if 0 <= index < len(row) else ""


def text_cell(row: list[str], index: int, fallback: str = "") -> str:
    """``idx >= 0 ? row[idx] || fallback : fallback`` — a blank cell falls back."""
    return cell(row, index) or fallback


def optional_text(row: list[str], index: int) -> str | None:
    """``idx >= 0 ? (row[idx] || null) : null`` — a blank cell is *absent*."""
    return cell(row, index) or None


def json_array(row: list[str], index: int) -> list[str]:
    """A JSON-array cell. Blank, absent or unparseable is an empty list."""
    raw = cell(row, index)
    if index < 0 or not raw:
        return []
    try:
        parsed = json.loads(raw)
    except ValueError:
        return []
    return [str(item) for item in parsed] if isinstance(parsed, list) else []


#: Codes the corpus uses for a language other than the one ISO gives them to: `mro` at
#: Meroë is not Mru, nor `xel` in the Achaemenid Empire Kelo. They stay as written until
#: the records are corrected (fix-miscoded-languages on the board).
MISUSED_CODES = frozenset({"mro", "xel", "occ", "msc", "miz", "tig"})


#: Records that name a language by the code of an unrelated one: `sum` at Uruk is
#: Sumo-Mayangna in ISO, not Sumerian. Unlike the codes above, these are ids here, so
#: they would be shown under the wrong name. The reference is left out until the record
#: is corrected (fix-miscoded-languages on the board).
MISCODED_RECORDS: dict[str, frozenset[str]] = {
    "sum": frozenset({"ur-settlement", "uruk-settlement"}),
    "hur": frozenset({"alalakh"}),
    "moc": frozenset({"chan-chan", "sipan", "lambayeque", "huaca-del-sol"}),
    "tao": frozenset({"taos-pueblo"}),
    "cbc": frozenset({"muisca"}),
    "mch": frozenset({"mississippi"}),
    "ine": frozenset({"cp-yamnaya", "cp-bell-beaker", "cp-corded-ware"}),
    "arr": frozenset({"art-015"}),
    "sek": frozenset({"kin-021"}),
    "srb": frozenset({"ws_002", "gram_020"}),
    "mon": frozenset({"cp-dvaravati"}),
    "aka": frozenset({"pygmy-polyphony"}),
}


#: ISO codes for a whole group of languages. The corpus files one modern member under
#: each, Huasteca Nahuatl under `nah`, but the Aztec Empire's `nah` is Nahuatl at large.
GROUP_CODES = {
    "nah": "nahuatl",
    "myn": "mayan-languages",
    "trk": "turkic-languages",
    **dict.fromkeys(("aym", "ay"), "aymara"),
    **dict.fromkeys(("cre", "cr"), "cree"),
    **dict.fromkeys(("grn", "gn"), "guarani"),
    **dict.fromkeys(("iku", "iu"), "inuktitut"),
    **dict.fromkeys(("que", "qu"), "quechua"),
    **dict.fromkeys(("per", "fas", "fa"), "persian"),
    **dict.fromkeys(("ara", "ar"), "arabic"),
    "ber": "berber",
    "cel": "celtic",
    "sem": "semitic",
    "map": "austronesian",
    "nub": "nubian",
    "aus": "aboriginal-australian",
}

#: Codes of one language whose record is filed under another.
CODE_ALIASES = {"swh": "swa", "yua": "myn"}


def is_miscoded(row: list[str], raw: str) -> bool:
    """Whether *row* uses the code *raw* for a language other than its own."""
    return cell(row, 0) in MISCODED_RECORDS.get(raw.lower(), ())


#: Names of families whose record goes by another one.
FAMILY_ALIASES = {
    "east-slav": "east1426",
    "west-slav": "west2792",
    "south-caucasian": "kartvelian",
    "northwest-caucasian": "abkhaz_adyge",
    "northeast-caucasian": "nakh_daghestanian",
}


def language_ref(lexicons: Path, raw: str) -> str:
    """The id of the language *raw* names, or *raw* itself when that is not certain.

    Other tables name a language by id, by ISO code or by its English name. A value of
    up to three letters is only ever read as a code: `mon` is Mongolian there, and also
    the name of an unrelated language.
    """
    code = raw.lower()
    if code in MISUSED_CODES:
        return raw
    if code in GROUP_CODES:
        return GROUP_CODES[code]
    raw = CODE_ALIASES.get(code, raw)
    return _reference(Path(lexicons) / "languages.tsv", raw)


def language_names(lexicons: Path) -> dict[str, str]:
    """Each language's name by its id."""
    return _names_in(Path(lexicons) / "languages.tsv")


def language_label(names: Mapping[str, str], ref: str) -> str:
    """What to call the language *ref*; one with no record has its id spelled out."""
    if ref in names or len(ref) <= 3:
        return names.get(ref, ref)
    return re.sub(r"[-_]+", " ", ref).title()


def family_names(lexicons: Path) -> dict[str, str]:
    """Each language family's name by its id."""
    return _names_in(Path(lexicons) / "families.tsv")


def _names_in(path: Path) -> dict[str, str]:
    if not path.is_file():
        return {}
    stat = path.stat()
    return _names_by_id(path, stat.st_mtime_ns, stat.st_size)


@lru_cache(maxsize=2)
def _names_by_id(path: Path, _mtime_ns: int, _size: int) -> dict[str, str]:
    header, rows = parse_tsv(path.read_text(encoding="utf-8"))
    name_index = index_of(header, "name")
    return {row[0]: cell(row, name_index) for row in rows}


def family_ref(lexicons: Path, raw: str) -> str:
    """The id of the language family *raw* names, on the same terms.

    Family names differ in accents and hyphens alone: `na-dené` and Na-Dene,
    `austro-asiatic` and Austroasiatic.
    """
    path = Path(lexicons) / "families.tsv"
    alias = FAMILY_ALIASES.get(raw.lower())
    if alias and alias in family_names(lexicons):
        return alias
    found = _reference(path, raw)
    if found != raw or not raw or not path.is_file():
        return found
    stat = path.stat()
    return _folded_names(path, stat.st_mtime_ns, stat.st_size).get(_fold(raw), raw)


def _fold(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name.lower())
    return "".join(character for character in plain if character.isalnum())


@lru_cache(maxsize=2)
def _folded_names(path: Path, _mtime_ns: int, _size: int) -> dict[str, str]:
    header, rows = parse_tsv(path.read_text(encoding="utf-8"))
    name_index = index_of(header, "name")
    names: dict[str, set[str]] = {}
    for row in rows:
        if folded := _fold(cell(row, name_index)):
            names.setdefault(folded, set()).add(row[0])
    settled = {}
    for name, ids in names.items():
        # `sino_tibetan` also has a row for itself among its own branches.
        roots = [i for i in ids if all(o == i or o.startswith(f"{i}__") for o in ids)]
        if len(roots) == 1:
            settled[name] = roots[0]
    return settled


def _reference(path: Path, raw: str) -> str:
    if not raw or not path.is_file():
        return raw
    stat = path.stat()
    ids, codes, names = _reference_index(path, stat.st_mtime_ns, stat.st_size)
    if raw in ids:
        return raw
    key = raw.lower()
    if len(key) <= 3:
        return codes.get(key, raw)
    return names.get(key) or names.get(re.sub(r"[-_]", " ", key), raw)


def language_array(lexicons: Path, row: list[str], index: int) -> list[str]:
    """A JSON-array cell of languages, each as :func:`language_ref` resolves it."""
    refs = (
        language_ref(lexicons, raw)
        for raw in json_array(row, index)
        if not is_miscoded(row, raw)
    )
    return list(dict.fromkeys(refs))


def family_array(lexicons: Path, row: list[str], index: int) -> list[str]:
    """A JSON-array cell of families, each as :func:`family_ref` resolves it.

    A few cells were split inside a parenthesis, leaving `somali-(dir` and `isaaq)`.
    """
    refs = (
        family_ref(lexicons, raw)
        for raw in json_array(row, index)
        if raw.count("(") == raw.count(")")
    )
    return list(dict.fromkeys(refs))


@lru_cache(maxsize=4)
def _reference_index(
    path: Path, _mtime_ns: int, _size: int
) -> tuple[frozenset[str], dict[str, str], dict[str, str]]:
    """Every id, then the codes and the names that mean one record."""
    header, rows = parse_tsv(path.read_text(encoding="utf-8"))
    name_index = index_of(header, "name")
    code_indexes = [index_of(header, name) for name in ("iso639_1", "iso639_2")]
    codes: dict[str, set[str]] = {}
    names: dict[str, set[str]] = {}
    code_ids: set[str] = set()
    for row in rows:
        names.setdefault(cell(row, name_index).lower(), set()).add(row[0])
        for index in code_indexes:
            if code := cell(row, index).lower():
                codes.setdefault(code, set()).add(row[0])
                if code == row[0].lower():
                    code_ids.add(row[0])

    def certain(found: dict[str, set[str]]) -> dict[str, str]:
        # Two rows can stand for one language, as `lat` and `lat-classical` both
        # stand for Latin. The one whose id is the ISO code is the language itself.
        settled = {}
        for key, candidates in found.items():
            chosen = candidates if len(candidates) == 1 else candidates & code_ids
            if len(chosen) == 1:
                (settled[key],) = chosen
        return settled

    return frozenset(row[0] for row in rows), certain(codes), certain(names)


def json_cell(row: list[str], index: int, fallback: Any) -> Any:
    """A JSON cell of any shape, falling back on absent/blank/unparseable."""
    raw = cell(row, index)
    if index < 0 or not raw:
        return fallback
    try:
        return json.loads(raw)
    except ValueError:
        return fallback


def js_parse_int(raw: str) -> float:
    """``parseInt(raw, 10)``: the leading integer, else ``NaN``."""
    match = _LEADING_INT.match(raw)
    return float(match.group(0)) if match else math.nan


def js_parse_float(raw: str) -> float:
    """``parseFloat(raw)``: the longest numeric *prefix*, else ``NaN``.

    Not the same rule as :func:`js_number`, which is ``Number()`` and must match
    the whole string: ``parseFloat("0.4abc")`` is ``0.4`` where ``Number`` of it
    is ``NaN``. Both reach a query-string parameter somewhere in this package.
    """
    match = _LEADING_FLOAT.match(raw)
    if match is None:
        return math.nan
    return float(match.group(0))


def nullable_int(row: list[str], index: int) -> int | None:
    """The ``idx >= 0 && cell && cell !== "null" ? parseInt(cell) : null`` read.

    The literal ``"null"`` is a real sentinel in the corpus — several columns
    were written by a serializer that stringified it — and every loader tests
    for it by name.
    """
    raw = cell(row, index)
    if index < 0 or not raw or raw == "null":
        return None
    parsed = js_parse_int(raw)
    return None if math.isnan(parsed) else int(parsed)


def truthy_int(row: list[str], index: int) -> int | None:
    """``cell ? parseInt(cell) || null : null`` — and **a zero reads as absent**.

    Not :func:`nullable_int`, which keeps a ``0``: the ``|| null`` here runs on
    the *parsed* number, so a cell of ``"0"`` and a cell of ``"nope"`` both come
    back as ``None``. Both media-asset readers spell their `width`/`height` this
    way, which is why a zero-pixel dimension has always meant "unrecorded".
    """
    raw = cell(row, index)
    if index < 0 or not raw:
        return None
    parsed = js_parse_int(raw)
    if math.isnan(parsed) or parsed == 0:
        return None
    return int(parsed)


def int_or_zero(row: list[str], index: int) -> int:
    """``parseInt(cell, 10) || 0`` — an unparseable or zero cell is ``0``."""
    parsed = js_parse_int(cell(row, index))
    return 0 if math.isnan(parsed) else int(parsed)


def js_number(raw: str) -> float:
    """``Number(raw)``: the whole trimmed string, or ``NaN``. Empty is ``0``.

    Decimal literals only. `Number` also reads ``0x10``, ``0b1``, ``0o7`` and
    ``Infinity``; none of those is a lexicon cell, and every caller here feeds
    the result through a finiteness or truthiness guard that treats the two
    readings the same way.
    """
    trimmed = raw.strip()
    if not trimmed:
        return 0.0
    if not _FULL_NUMBER.fullmatch(trimmed):
        return math.nan
    return float(trimmed)


def coordinates(
    row: list[str], lat_index: int, lng_index: int
) -> dict[str, int | float] | None:
    """The place two flat columns record, or ``None``.

    A blank cell records none, and neither does 0,0: it is open sea, and the
    corpus holds it where a source gave no place.
    """
    cells = (cell(row, lat_index).strip(), cell(row, lng_index).strip())
    if not all(cells):
        return None
    lat, lng = (js_number(text) for text in cells)
    if not (math.isfinite(lat) and math.isfinite(lng)) or lat == lng == 0:
        return None
    return {
        "lat": int(lat) if lat.is_integer() else lat,
        "lng": int(lng) if lng.is_integer() else lng,
    }


def number_or_none(row: list[str], index: int) -> float | None:
    """``idx >= 0 ? (Number(cell) || null) : null`` — ``0`` reads as absent too.

    That last part is the TypeScript's, not a slip: ``Number("0") || null`` is
    ``null``, so a zero speaker count has always meant "unknown" here.
    """
    if index < 0:
        return None
    value = js_number(cell(row, index))
    if math.isnan(value) or value == 0:
        return None
    return value


def ring_centroid(geometry: Any) -> dict[str, float] | None:
    """A polygon's outer-ring average point — the civilization projection's centroid.

    The *average of the ring's vertices*, not a true centroid; a closed ring
    repeats its first vertex, so it is weighted twice. Kept as found.
    """
    if not isinstance(geometry, dict) or geometry.get("type") != "Polygon":
        return None
    rings = geometry.get("coordinates")
    if not isinstance(rings, list) or not rings:
        return None
    ring = rings[0]
    if not isinstance(ring, list) or not ring:
        return None
    if any(not isinstance(point, list) or len(point) < 2 for point in ring):
        return None
    return {
        "lat": sum(float(point[1]) for point in ring) / len(ring),
        "lng": sum(float(point[0]) for point in ring) / len(ring),
    }
