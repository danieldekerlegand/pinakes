#!/usr/bin/env python
"""Materialise a Glottolog CLDF release's IMMEDIATE-PARENT column for ingest.

Glottolog's published CLDF release (``glottolog/glottolog-cldf``) does **not**
ship a ``Parent_ID`` column on ``languages.csv``.  What it ships is
``Family_ID`` — the *root* of the languoid's family — plus a ``classification``
parameter in ``values.csv`` holding the slash-separated glottocode path from that
root down to (but not including) the languoid itself.  The immediate parent is
therefore the **last segment of the classification path**, and it is the only
thing that reconstructs the real family *tree*; ``Family_ID`` alone would flatten
every languoid onto its family root and turn a 27k-node genealogy into a
two-level star.

``pinakes_engine.acquire.cldf`` infers ``parent_code`` from ``Parent_ID`` first
and falls back to ``Family_ID``, so this step is what makes
``categories/glottolog.yml`` emit true ``DESCENDS_FROM`` edges against a real
release.  It is the Glottolog analogue of the WALS/PHOIBLE denormalisation step
— a *category-side* preparation, not adapter code.

The emitted directory is a minimal CLDF release carrying only the language table
(the ingest uses ``records: languages``), so the 21 MB ``values.csv`` and 4 MB
``names.csv`` are read once here and never again by the pipeline::

    uv run python scripts/prepare_glottolog_release.py \
        --release /path/to/glottolog-cldf/cldf \
        --out out/glottolog/release
    # then point categories/glottolog.yml's source.query at out/glottolog/release
    uv run pinakes_engine run jobs/glottolog.yml

It also emits, on ``--index``, the flat **languoid index** the corpus audit reads
(``scripts/data/glottolog-languoid-index.tsv``): one row per languoid carrying
exactly the fields Glottolog *publishes* — glottocode, name, ISO 639-3, level,
immediate parent, family root, macroarea, countries and coordinates.  The ingest
appends only the languoids that reconciled as *new*, so the additions TSVs alone
cannot say what Glottolog holds about a curated row it **matched**; the index can,
and it is the committed replay source tasklist 119's delta report joins against.

Network-free by construction: the download of the release itself is the only
networked step, and it happens outside this script.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

#: The CLDF parameter whose value is the root-to-languoid glottocode path.
CLASSIFICATION_PARAMETER = "classification"
#: The column the adapter infers ``parent_code`` from before ``Family_ID``.
PARENT_COLUMN = "Parent_ID"
#: The languoid levels Glottolog assigns.
LANGUOID_LEVELS = ("family", "language", "dialect")

#: Columns of the flat languoid index (``--index``), in emission order.  Each one
#: is a field Glottolog publishes; a lexicon column absent from this list is a
#: field the catalogue does **not** carry, which is what makes a curated row
#: additive rather than superseded.
INDEX_COLUMNS = (
    "glottocode",
    "name",
    "iso639_3",
    "level",
    "parent_glottocode",
    "family_glottocode",
    "is_isolate",
    "region",
    "countries",
    "latitude",
    "longitude",
)


@dataclass(frozen=True)
class PreparedRelease:
    """Counts describing one prepared release, for the run record."""

    languoids: int
    by_level: dict[str, int]
    with_parent: dict[str, int]
    with_iso: int
    roots: int
    license: str
    title: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "languoids": self.languoids,
            "byLevel": dict(self.by_level),
            "withParent": dict(self.with_parent),
            "withIso": self.with_iso,
            "roots": self.roots,
            "license": self.license,
            "title": self.title,
        }


def read_classification(values_csv: Path) -> dict[str, str]:
    """Map languoid id → its root-to-languoid classification path."""
    paths: dict[str, str] = {}
    with values_csv.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row.get("Parameter_ID") != CLASSIFICATION_PARAMETER:
                continue
            languoid = (row.get("Language_ID") or "").strip()
            value = (row.get("Value") or "").strip()
            if languoid and value:
                paths[languoid] = value
    return paths


def immediate_parent(classification: str) -> str:
    """The last glottocode on a classification path — the immediate parent."""
    segments = [part for part in classification.split("/") if part]
    return segments[-1] if segments else ""


def with_parent_column(
    rows: Iterable[Mapping[str, str]], classification: Mapping[str, str]
) -> list[dict[str, str]]:
    """Return *rows* with :data:`PARENT_COLUMN` materialised from *classification*.

    A row that already carries a non-blank ``Parent_ID`` keeps it, so a future
    release that ships the column is passed through untouched.
    """
    prepared: list[dict[str, str]] = []
    for row in rows:
        record = dict(row)
        existing = (record.get(PARENT_COLUMN) or "").strip()
        if not existing:
            record[PARENT_COLUMN] = immediate_parent(
                classification.get((record.get("ID") or "").strip(), "")
            )
        prepared.append(record)
    return prepared


def summarise(
    rows: Sequence[Mapping[str, str]], *, license: str, title: str
) -> PreparedRelease:
    """Count the prepared rows by level, parenthood, and ISO coverage."""
    by_level: dict[str, int] = {level: 0 for level in LANGUOID_LEVELS}
    with_parent: dict[str, int] = {level: 0 for level in LANGUOID_LEVELS}
    with_iso = 0
    for row in rows:
        level = (row.get("Level") or "").strip() or "unknown"
        by_level[level] = by_level.get(level, 0) + 1
        if (row.get(PARENT_COLUMN) or "").strip():
            with_parent[level] = with_parent.get(level, 0) + 1
        if (row.get("ISO639P3code") or "").strip():
            with_iso += 1
    parented = sum(with_parent.values())
    return PreparedRelease(
        languoids=len(rows),
        by_level=by_level,
        with_parent=with_parent,
        with_iso=with_iso,
        roots=len(rows) - parented,
        license=license,
        title=title,
    )


def prepare(
    release_dir: Path,
) -> tuple[list[dict[str, str]], list[str], dict[str, Any]]:
    """Read a real CLDF release and return its parent-bearing language rows."""
    languages_csv = release_dir / "languages.csv"
    values_csv = release_dir / "values.csv"
    metadata_path = release_dir / "cldf-metadata.json"
    for required in (languages_csv, values_csv, metadata_path):
        if not required.is_file():
            raise FileNotFoundError(f"not a Glottolog CLDF release: missing {required}")

    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    with languages_csv.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        header = list(reader.fieldnames or [])
        rows = [dict(row) for row in reader]
    if PARENT_COLUMN not in header:
        header.insert(
            header.index("Family_ID") + 1 if "Family_ID" in header else len(header),
            PARENT_COLUMN,
        )
    return with_parent_column(rows, read_classification(values_csv)), header, metadata


def write_release(
    out_dir: Path,
    rows: Sequence[Mapping[str, str]],
    header: Sequence[str],
    metadata: Mapping[str, Any],
) -> None:
    """Write a minimal single-table CLDF release the ingest can read."""
    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "languages.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(header))
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in header})
    trimmed = {
        key: value
        for key, value in metadata.items()
        if key != "tables" and not key.startswith("@")
    }
    trimmed["tables"] = [{"url": "languages.csv"}]
    (out_dir / "cldf-metadata.json").write_text(
        json.dumps(trimmed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def languoid_index_rows(
    rows: Iterable[Mapping[str, str]],
) -> list[dict[str, str]]:
    """Reduce prepared release rows to the flat languoid index.

    One row per languoid, keyed on its glottocode, holding only what Glottolog
    publishes.  Sorted by glottocode so the emitted file is deterministic — the
    audit that joins against it is pinned by a test, and a reordering would read
    as a corpus change.
    """
    indexed: list[dict[str, str]] = []
    for row in rows:
        glottocode = (row.get("Glottocode") or row.get("ID") or "").strip()
        if not glottocode:
            continue
        indexed.append(
            {
                "glottocode": glottocode,
                "name": (row.get("Name") or "").strip(),
                "iso639_3": (row.get("ISO639P3code") or "").strip(),
                "level": (row.get("Level") or "").strip(),
                "parent_glottocode": (row.get(PARENT_COLUMN) or "").strip(),
                "family_glottocode": (row.get("Family_ID") or "").strip(),
                "is_isolate": "true" if (row.get("Is_Isolate") or "").strip() else "",
                "region": (row.get("Macroarea") or "").strip(),
                "countries": (row.get("Countries") or "").strip(),
                "latitude": (row.get("Latitude") or "").strip(),
                "longitude": (row.get("Longitude") or "").strip(),
            }
        )
    indexed.sort(key=lambda entry: entry["glottocode"])
    return indexed


def write_languoid_index(path: Path, rows: Iterable[Mapping[str, str]]) -> int:
    """Write the flat languoid index as a TSV; returns the row count."""
    indexed = languoid_index_rows(rows)
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = ["\t".join(INDEX_COLUMNS)]
    lines.extend(
        "\t".join(entry[column] for column in INDEX_COLUMNS) for entry in indexed
    )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(indexed)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--release", type=Path, required=True, help="the release's cldf/ directory"
    )
    parser.add_argument(
        "--out",
        type=Path,
        required=True,
        help="directory to write the prepared release into",
    )
    parser.add_argument(
        "--index",
        type=Path,
        default=None,
        help=(
            "also write the flat languoid index TSV here "
            "(the committed replay source the corpus audit joins against)"
        ),
    )
    args = parser.parse_args(argv)

    try:
        rows, header, metadata = prepare(args.release)
    except FileNotFoundError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    write_release(args.out, rows, header, metadata)
    summary = summarise(
        rows,
        license=str(metadata.get("dc:license", "")),
        title=str(metadata.get("dc:title", "")),
    )
    print(json.dumps(summary.to_dict(), indent=2, ensure_ascii=False))
    print(f"wrote {args.out}/languages.csv + cldf-metadata.json")
    if args.index is not None:
        indexed = write_languoid_index(args.index, rows)
        print(f"wrote {args.index} ({indexed} languoids)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
