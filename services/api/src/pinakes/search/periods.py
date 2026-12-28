"""The time a question asks about, in any of the ways it may be written.

``3000 BCE``, ``AD 50``, ``1,200 CE``, ``in 200``, ``the 1800s``, ``the 13th century``,
``the 2nd millennium BCE``, ``between 500 and 300 BCE``, ``after 1500``, ``before 12``.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True, slots=True)
class Period:
    """From one year to another, both in it. ``None`` is as far as it goes."""

    start: int | None
    end: int | None

    @property
    def year(self) -> int | None:
        """The year it is, or the middle one, or the one bound it has."""
        if self.start is not None and self.end is not None:
            return math.ceil((self.start + self.end) / 2)
        return self.start if self.start is not None else self.end

    def meets(self, start: int | None, end: int | None) -> bool:
        """Whether any of the years is in it. Nothing is known of a record with none."""
        if start is None and end is None:
            return False
        return (start is None or self.end is None or start <= self.end) and (
            end is None or self.start is None or self.start <= end
        )


_ERA = r"(?:b\.?\s?c\.?(?:\s?e\b\.?)?|c\.?\s?e\b\.?|a\.?\s?d\b\.?)(?!\w)"
_COUNT = r"\d{1,2}(?:st|nd|rd|th)\s+(?:century|centuries|millennium|millennia)"
#: One point in time: a century, a decade or a year, with its era if it has one.
_POINT = (
    rf"(?:{_COUNT}(?:\s*{_ERA})?|\d{{2,4}}s(?:\s*{_ERA})?"
    rf"|(?:ad|a\.d\.)\s*\d{{1,4}}\b|\d{{1,7}}(?!\w*\d)(?:\s*{_ERA})?)(?![\w.]*\d)"
)
_CUE = r"(?:the\s+)?(?:years?\s+)?(?:about\s+|around\s+|circa\s+|c\.\s*)?(?:the\s+)?"
_RANGE = re.compile(
    rf"\b(?P<cue>between|from|in|during)?\s*{_CUE}(?P<a>{_POINT})"
    rf"\s*(?:and|to|until|till|-|–)\s*{_CUE}(?P<b>{_POINT})",
    re.IGNORECASE,
)
_OPEN = re.compile(
    rf"\b(?P<cue>after|since|before|until|till)\s+{_CUE}(?P<a>{_POINT})", re.IGNORECASE
)
_AT = re.compile(
    rf"(?:\b(?P<cue>in|during|around|about|circa|by|at|from|of|year)\s+)?{_CUE}"
    rf"(?P<a>{_POINT})",
    re.IGNORECASE,
)
_THOUSANDS = re.compile(r"(?<![\d.,-])\d{1,3}(?:,\d{3})+(?!\d|[.,]\d)")
_AGO = re.compile(r"\b(?:about\s+|around\s+)?(\d{1,7})\s+years\s+ago\b", re.IGNORECASE)
_ORDINALS = (
    "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth "
    "thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth "
    "twentieth"
).split()
_SPELT = re.compile(
    rf"\b({'|'.join(_ORDINALS)})(?=\s+(?:century|centuries|millennium|millennia)\b)",
    re.IGNORECASE,
)


def _read(point: str, *, cued: bool, era: str = "") -> tuple[int, int] | None:
    """The first and last year of a point in time, if that is what it is."""
    text = point.lower()
    own = re.search(rf"{_ERA}$", text) or re.match(r"a\.?d", text)
    before = (own[0] if own else era).startswith("b")
    number = int(re.search(r"\d+", text)[0])  # type: ignore[index]
    if counted := re.search(r"(centur|millenni)", text):
        length = 100 if counted[1] == "centur" else 1000
        last = number * length
        first = last - length + 1
    elif re.match(r"\d+s", text):
        length = 100 if number % 100 == 0 else 10
        first, last = number, number + length - 1
    else:
        # A bare number is a year when something says so, or when it looks like one
        if not (own or era or (cued and number <= 2100) or 1000 <= number <= 2100):
            return None
        first = last = number
    return (-last, -first) if before else (first, last)


def _era_of(point: str) -> str:
    own = re.search(rf"{_ERA}$", point.lower())
    return own[0] if own else ""


def join_thousands(text: str) -> str:
    """``1,200 CE`` with its number in one piece."""
    return _THOUSANDS.sub(lambda match: match[0].replace(",", ""), text)


def read_period(text: str) -> tuple[Period, str] | None:
    """The time the text asks about, and the text without it."""
    text = _SPELT.sub(
        lambda match: f"{_ORDINALS.index(match[0].lower()) + 1}th", join_thousands(text)
    )

    def rest(match: re.Match[str]) -> str:
        return f"{text[: match.start()]} {text[match.end() :]}"

    if ago := _AGO.search(text):
        year = date.today().year - int(ago[1])
        # There was no year 0
        year -= year < 1
        return Period(year, year), rest(ago)
    for match in _RANGE.finditer(text):
        era = _era_of(match["b"])
        cued = bool(match["cue"] or era)
        one = _read(match["a"], cued=cued, era=era)
        other = _read(match["b"], cued=cued)
        if one and other and one[0] <= other[1]:
            return Period(one[0], other[1]), rest(match)
    for match in _OPEN.finditer(text):
        if point := _read(match["a"], cued=True):
            cue = match["cue"].lower()
            if cue == "after":
                return Period(point[1] + 1, None), rest(match)
            if cue == "since":
                return Period(point[0], None), rest(match)
            return Period(None, point[0] - (cue == "before")), rest(match)
    for match in _AT.finditer(text):
        cued = bool(match["cue"]) or "year" in match[0].lower()
        if point := _read(match["a"], cued=cued):
            return Period(*point), rest(match)
    return None
