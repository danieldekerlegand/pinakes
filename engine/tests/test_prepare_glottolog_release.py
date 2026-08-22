"""Tests for the Glottolog release preparation step (113 US-1).

The published ``glottolog/glottolog-cldf`` release ships **no** ``Parent_ID`` column:
``languages.csv`` carries only ``Family_ID`` (the family ROOT), and the immediate
parent lives in the ``classification`` parameter of ``values.csv`` as a
slash-separated glottocode path. Without this preparation the adapter's inference
chain falls through to ``Family_ID`` and flattens the whole genealogy onto its family
roots — so these tests pin the parent reconstruction, the pass-through of a release
that *does* ship the column, and the counts the run record is written from.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from prepare_glottolog_release import (  # noqa: E402
    INDEX_COLUMNS,
    PARENT_COLUMN,
    immediate_parent,
    languoid_index_rows,
    main,
    prepare,
    read_classification,
    summarise,
    with_parent_column,
    write_languoid_index,
    write_release,
)

_LANGUAGE_COLUMNS = [
    "ID",
    "Name",
    "Macroarea",
    "Latitude",
    "Longitude",
    "Glottocode",
    "ISO639P3code",
    "Level",
    "Countries",
    "Family_ID",
]

_LANGUOIDS = [
    ("sino1245", "Sino-Tibetan", "", "family", ""),
    ("mand1471", "Mandarinic", "", "family", "sino1245"),
    ("mand1415", "Mandarin Chinese", "cmn", "language", "sino1245"),
    ("beij1234", "Beijing Mandarin", "", "dialect", "sino1245"),
]

_CLASSIFICATION = {
    "mand1471": "sino1245/sini1245/clas1255/midd1354/nort3155",
    "mand1415": "sino1245/sini1245/clas1255/midd1354/nort3155/mand1471",
    "beij1234": "sino1245/sini1245/clas1255/midd1354/nort3155/mand1471/mand1415",
}


def _release(root: Path) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    with (root / "languages.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=_LANGUAGE_COLUMNS)
        writer.writeheader()
        for gid, name, iso, level, family in _LANGUOIDS:
            writer.writerow(
                {
                    "ID": gid,
                    "Name": name,
                    "Macroarea": "Eurasia",
                    "Latitude": "",
                    "Longitude": "",
                    "Glottocode": gid,
                    "ISO639P3code": iso,
                    "Level": level,
                    "Countries": "CN",
                    "Family_ID": family,
                }
            )
    with (root / "values.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=["ID", "Language_ID", "Parameter_ID", "Value"]
        )
        writer.writeheader()
        for gid, path in _CLASSIFICATION.items():
            writer.writerow(
                {
                    "ID": f"{gid}-classification",
                    "Language_ID": gid,
                    "Parameter_ID": "classification",
                    "Value": path,
                }
            )
            # A second parameter proves the reader filters rather than taking
            # the last row.
            writer.writerow(
                {
                    "ID": f"{gid}-level",
                    "Language_ID": gid,
                    "Parameter_ID": "level",
                    "Value": "language",
                }
            )
    (root / "cldf-metadata.json").write_text(
        json.dumps(
            {
                "dc:title": "glottolog/glottolog: Glottolog database 5.3 as CLDF",
                "dc:license": "https://creativecommons.org/licenses/by/4.0/",
                "tables": [{"url": "values.csv"}, {"url": "languages.csv"}],
            }
        ),
        encoding="utf-8",
    )
    return root


def test_immediate_parent_is_the_last_segment_not_the_root() -> None:
    assert immediate_parent(_CLASSIFICATION["mand1415"]) == "mand1471"
    assert immediate_parent("") == ""


def test_read_classification_filters_to_the_classification_parameter(
    tmp_path: Path,
) -> None:
    paths = read_classification(_release(tmp_path / "cldf") / "values.csv")
    assert paths == _CLASSIFICATION


def test_the_parent_column_is_the_immediate_parent_not_the_family_root(
    tmp_path: Path,
) -> None:
    rows, header, metadata = prepare(_release(tmp_path / "cldf"))
    parents = {row["ID"]: row[PARENT_COLUMN] for row in rows}
    assert parents == {
        "sino1245": "",  # a top-level family has no classification and no parent
        "mand1471": "nort3155",
        "mand1415": "mand1471",  # NOT sino1245, which is what Family_ID would give
        "beij1234": "mand1415",
    }
    assert PARENT_COLUMN in header
    assert metadata["dc:license"] == "https://creativecommons.org/licenses/by/4.0/"


def test_a_release_that_already_ships_parent_id_is_passed_through() -> None:
    rows = with_parent_column(
        [{"ID": "mand1415", PARENT_COLUMN: "already1234"}],
        {"mand1415": "sino1245/other1234"},
    )
    assert rows[0][PARENT_COLUMN] == "already1234"


def test_the_prepared_release_is_a_single_table_cldf_release(tmp_path: Path) -> None:
    rows, header, metadata = prepare(_release(tmp_path / "cldf"))
    out = tmp_path / "prepared"
    write_release(out, rows, header, metadata)
    written = json.loads((out / "cldf-metadata.json").read_text(encoding="utf-8"))
    assert written["tables"] == [{"url": "languages.csv"}]
    assert written["dc:license"] == "https://creativecommons.org/licenses/by/4.0/"
    with (out / "languages.csv").open(encoding="utf-8", newline="") as handle:
        reloaded = list(csv.DictReader(handle))
    assert [row["ID"] for row in reloaded] == [gid for gid, *_ in _LANGUOIDS]
    assert reloaded[2][PARENT_COLUMN] == "mand1471"


def test_the_summary_counts_the_levels_the_run_record_reports(tmp_path: Path) -> None:
    rows, _header, metadata = prepare(_release(tmp_path / "cldf"))
    summary = summarise(rows, license=str(metadata["dc:license"]), title="")
    assert summary.languoids == 4
    assert summary.by_level == {"family": 2, "language": 1, "dialect": 1}
    assert summary.with_parent == {"family": 1, "language": 1, "dialect": 1}
    assert summary.roots == 1
    assert summary.with_iso == 1


def test_a_directory_that_is_not_a_release_fails_loudly(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        prepare(tmp_path)


def test_the_languoid_index_holds_only_what_glottolog_publishes(
    tmp_path: Path,
) -> None:
    """The index is the audit's substrate reference — one row per languoid,
    carrying the published fields and nothing pinakes invented."""
    rows, _header, _metadata = prepare(_release(tmp_path / "cldf"))
    indexed = languoid_index_rows(rows)
    assert [entry["glottocode"] for entry in indexed] == sorted(
        gid for gid, *_ in _LANGUOIDS
    )
    assert all(set(entry) == set(INDEX_COLUMNS) for entry in indexed)
    mandarin = next(e for e in indexed if e["glottocode"] == "mand1415")
    assert mandarin["name"] == "Mandarin Chinese"
    assert mandarin["iso639_3"] == "cmn"
    assert mandarin["level"] == "language"
    # The IMMEDIATE parent, not the family root — the whole point of the prep step.
    assert mandarin["parent_glottocode"] == "mand1471"
    assert mandarin["family_glottocode"] == "sino1245"
    assert mandarin["region"] == "Eurasia"
    assert mandarin["countries"] == "CN"


def test_the_languoid_index_covers_every_level_the_release_ships(
    tmp_path: Path,
) -> None:
    """Dialect-level languoids ride in the index even though the ingest does not
    append them: a curated dialect row still needs a counterpart to be found."""
    rows, _header, _metadata = prepare(_release(tmp_path / "cldf"))
    levels = {entry["level"] for entry in languoid_index_rows(rows)}
    assert levels == {"family", "language", "dialect"}


def test_writing_the_index_is_a_deterministic_tsv(tmp_path: Path) -> None:
    rows, _header, _metadata = prepare(_release(tmp_path / "cldf"))
    out = tmp_path / "nested" / "index.tsv"
    assert write_languoid_index(out, rows) == len(_LANGUOIDS)
    lines = out.read_text(encoding="utf-8").splitlines()
    assert lines[0] == "\t".join(INDEX_COLUMNS)
    assert len(lines) == len(_LANGUOIDS) + 1
    # Sorted by glottocode, so a re-run is a git no-op rather than a reordering.
    assert [line.split("\t")[0] for line in lines[1:]] == sorted(
        gid for gid, *_ in _LANGUOIDS
    )
    write_languoid_index(out, rows)
    assert out.read_text(encoding="utf-8").splitlines() == lines


def test_the_cli_writes_the_index_only_when_asked(tmp_path: Path) -> None:
    release = _release(tmp_path / "cldf")
    index = tmp_path / "index.tsv"
    assert main(["--release", str(release), "--out", str(tmp_path / "a")]) == 0
    assert not index.exists()
    assert (
        main(
            [
                "--release",
                str(release),
                "--out",
                str(tmp_path / "b"),
                "--index",
                str(index),
            ]
        )
        == 0
    )
    assert index.exists()

