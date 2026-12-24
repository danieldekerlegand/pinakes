"""How old each lexicon file's sources are, for the Living Dataset page.

A file's age is that of its newest `retrieved_at`: when a source was last read for it.
The TypeScript used the file's modification time, which on a server is the time of the
last deploy, so every file was always "fresh". A file whose rows carry no date is
``undated``, never fresh.

* **A missing directory is an empty report, not an error.** Unlike
  :mod:`pinakes.analytics.quality` — which 500s on a corpus that is not there,
  because a clean bill of health for nothing is worse than a failure — this one
  is a dashboard tile, and an empty tile is an honest one.
* **The record count is `lines - 1`, floored at zero**, over a plain
  ``split("\\n")`` with blank lines dropped. That is deliberately not
  :func:`pinakes.analytics.tsv.parse_tsv`: this counts what is in the file,
  including rows a loader would reject.
* **The clock is a parameter.** `getFreshnessSummary` took `now` so its tests
  could pin an age; keeping that here is what makes the summary testable at all.
"""

from __future__ import annotations

from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, NamedTuple

from pinakes.analytics.jsmath import js_number, js_round
from pinakes.contributions.changelog import date_parse_ms

MILLISECONDS_PER_DAY = 1000 * 60 * 60 * 24


class Thresholds(NamedTuple):
    """The two age boundaries between ``fresh``, ``aging`` and ``stale``."""

    fresh_days: float
    aging_days: float


#: `DEFAULT_THRESHOLDS` — a week, then a month.
DEFAULT_THRESHOLDS = Thresholds(fresh_days=7.0, aging_days=30.0)


def classify_staleness(age_days: float, thresholds: Thresholds) -> str:
    """``<= freshDays`` is fresh, ``<= agingDays`` is aging, else stale."""
    if age_days <= thresholds.fresh_days:
        return "fresh"
    if age_days <= thresholds.aging_days:
        return "aging"
    return "stale"


class _Contents(NamedTuple):
    records: int
    #: Newest `retrieved_at`, in milliseconds, and how many rows carry one.
    newest_ms: float | None
    dated: int
    licences: Counter[str]


def _contents(path: Path) -> _Contents:
    """What a file's own columns say; an unreadable file has **no** rows."""
    try:
        content = path.read_text(encoding="utf-8")
    except OSError:
        content = ""
    header, *lines = [line for line in content.split("\n") if line.strip()] or [""]
    columns = header.rstrip("\r").split("\t")

    def values(name: str) -> list[str]:
        if name not in columns:
            return []
        index = columns.index(name)
        rows = (line.rstrip("\r").split("\t") for line in lines)
        return [row[index].strip() if index < len(row) else "" for row in rows]

    dates = Counter(value for value in values("retrieved_at") if value)
    parsed = {value: date_parse_ms(value) for value in dates}
    known = {value: ms for value, ms in parsed.items() if ms is not None}
    licences = Counter(value or "unknown" for value in values("license"))
    licences["unknown"] += len(lines) - licences.total()
    return _Contents(
        records=len(lines),
        newest_ms=max(known.values(), default=None),
        dated=sum(dates[value] for value in known),
        licences=licences,
    )


def human_name(filename: str) -> str:
    """``"sample-texts.tsv"`` → ``"Sample Texts"``.

    ``w.charAt(0).toUpperCase() + w.slice(1)``, which is **not** `str.title()`:
    only the first character is touched, so ``"wikimedia-commons-images"`` keeps
    any internal capitals a filename happens to carry.
    """
    stem = filename[: -len(".tsv")] if filename.endswith(".tsv") else filename
    return " ".join(word[:1].upper() + word[1:] for word in stem.split("-"))


def _iso(moment: datetime) -> str:
    """``Date.prototype.toISOString`` — UTC, milliseconds, a ``Z`` suffix."""
    return (
        moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.")
        + f"{moment.astimezone(UTC).microsecond // 1000:03d}Z"
    )


def _dataset(
    path: Path, contents: _Contents, now: datetime, thresholds: Thresholds
) -> dict[str, Any]:
    newest = contents.newest_ms
    age_ms = None if newest is None else now.timestamp() * 1000 - newest
    age_days = None if age_ms is None else age_ms / MILLISECONDS_PER_DAY
    return {
        "name": human_name(path.name),
        "file": path.name,
        "recordCount": contents.records,
        "datedRecords": contents.dated,
        "sizeBytes": path.stat().st_size,
        "lastModified": None
        if newest is None
        else _iso(datetime.fromtimestamp(newest / 1000, tz=UTC)),
        "ageMs": None if age_ms is None else js_number(age_ms),
        "ageDays": None
        if age_days is None
        else js_number(js_round(age_days * 100) / 100),
        "staleness": "undated"
        if age_days is None
        else classify_staleness(age_days, thresholds),
    }


def freshness_summary(
    lexicons: Path,
    now: datetime,
    thresholds: Thresholds = DEFAULT_THRESHOLDS,
) -> dict[str, Any]:
    """`GET /api/data-freshness`'s whole body, its files sorted by name."""
    directory = Path(lexicons)
    paths = sorted(directory.glob("*.tsv")) if directory.is_dir() else []
    contents = [_contents(path) for path in paths]
    datasets = [
        _dataset(path, read, now, thresholds)
        for path, read in zip(paths, contents, strict=True)
    ]
    by_age = sorted(
        (entry for entry in datasets if entry["ageMs"] is not None),
        key=lambda entry: float(entry["ageMs"]),
    )
    grades = Counter(entry["staleness"] for entry in datasets)
    licences: Counter[str] = sum((read.licences for read in contents), Counter())
    return {
        "datasets": datasets,
        "totalDatasets": len(datasets),
        "totalRecords": sum(read.records for read in contents),
        "totalSizeBytes": sum(entry["sizeBytes"] for entry in datasets),
        "freshCount": grades["fresh"],
        "agingCount": grades["aging"],
        "staleCount": grades["stale"],
        "undatedCount": grades["undated"],
        "licences": dict(licences.most_common()),
        "oldestDataset": by_age[-1]["name"] if by_age else None,
        "newestDataset": by_age[0]["name"] if by_age else None,
        "generatedAt": _iso(now),
    }
