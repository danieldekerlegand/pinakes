"""Tests for the Glottography speaker-area preparation step (113 US-2).

A published Glottography release ships its polygons under the *rendering*
property vocabulary (``title`` / ``fill`` / ``family`` / ``cldf:languageReference``)
in one table and its language metadata in another, at full digitisation
precision. ``categories/language-range-polygons.yml`` reads ``glottocode`` /
``iso639_3`` / ``name``, so without this preparation the adapter attaches every
area to nothing. These tests pin the join, the property rewrite, the geometry
simplification (including the rings it refuses to emit), and the counts the run
record is written from.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from prepare_glottography_release import (  # noqa: E402
    DEFAULT_PRECISION,
    DEFAULT_TOLERANCE,
    LANGUAGE_REFERENCE,
    count_positions,
    douglas_peucker,
    feature_properties,
    prepare,
    read_languages,
    simplify_geometry,
    simplify_or_keep,
    simplify_ring,
    write_ranges,
)

_LANGUAGE_COLUMNS = [
    "ID",
    "Name",
    "Macroarea",
    "Latitude",
    "Longitude",
    "Glottocode",
    "ISO639P3code",
    "Family",
    "Glottolog_Languoid_Level",
    "Maps",
]

_LANGUAGES = [
    # fmt: off
    ("aari1239", "Aari", "Africa", "5.95", "36.57",
     "aari1239", "aiw", "South Omotic", "language", "Map 72"),
    ("abad1241", "Abadi", "Papunesia", "-9.03", "146.99",
     "abad1241", "", "Austronesian", "language", "Map 32"),
    # fmt: on
]

#: A square with a vertex nudged a hundredth of a degree off the north edge —
#: kept at a tolerance finer than the nudge, dropped at a coarser one.
_NUDGED_SQUARE = [
    [0.0, 0.0],
    [1.0, 0.0],
    [1.0, 1.0],
    [0.5, 1.002],
    [0.0, 1.0],
    [0.0, 0.0],
]


def _release(root: Path, *, features: list[dict] | None = None) -> Path:
    """Write a minimal Glottography CLDF speaker-area release."""
    release = root / "contemporary"
    release.mkdir(parents=True, exist_ok=True)
    with (release / "languages.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(_LANGUAGE_COLUMNS)
        writer.writerows(_LANGUAGES)
    document = {
        "type": "FeatureCollection",
        "features": features
        if features is not None
        else [
            {
                "type": "Feature",
                "properties": {
                    "title": "Aari",
                    "fill": "#C8CC51",
                    "fill-opacity": 0.5,
                    "family": "South Omotic",
                    LANGUAGE_REFERENCE: "aari1239",
                },
                "geometry": {"type": "Polygon", "coordinates": [_NUDGED_SQUARE]},
            },
            {
                "type": "Feature",
                "properties": {
                    "title": "Abadi",
                    "fill": "#803333",
                    "family": "Austronesian",
                    LANGUAGE_REFERENCE: "abad1241",
                },
                "geometry": {
                    "type": "MultiPolygon",
                    "coordinates": [[_NUDGED_SQUARE]],
                },
            },
        ],
    }
    (release / "languages.geojson").write_text(
        json.dumps(document), encoding="utf-8"
    )
    (release / "contemporary-metadata.json").write_text(
        json.dumps(
            {
                "dc:title": "Contemporary speaker areas",
                "dc:license": "https://creativecommons.org/licenses/by/4.0/",
                "dc:bibliographicCitation": "Asher & Moseley 2007",
            }
        ),
        encoding="utf-8",
    )
    return release


def _prepared(release: Path, **kwargs: object) -> tuple[dict, object]:
    return prepare(
        release,
        range_type=str(kwargs.pop("range_type", "current")),
        time_period_start=int(kwargs.pop("time_period_start", 2007)),
        time_period_label=str(kwargs.pop("time_period_label", "Contemporary")),
        **kwargs,  # type: ignore[arg-type]
    )


def test_douglas_peucker_keeps_the_vertices_further_than_the_tolerance() -> None:
    line = [(0.0, 0.0), (1.0, 0.001), (2.0, 0.0)]
    assert douglas_peucker(line, 0.01) == [(0.0, 0.0), (2.0, 0.0)]
    assert douglas_peucker(line, 0.0001) == line
    # A zero tolerance is "do not simplify", not "collapse everything".
    assert douglas_peucker(line, 0.0) == line


def test_a_ring_that_degenerates_is_dropped_rather_than_emitted_broken() -> None:
    sliver = [[0.0, 0.0], [0.0005, 0.0], [0.0005, 0.0002], [0.0, 0.0]]
    assert simplify_ring(sliver, DEFAULT_TOLERANCE, DEFAULT_PRECISION) is None
    # The same ring survives when the tolerance is finer than the ring itself.
    assert simplify_ring(sliver, 0.00001, 6) is not None


def test_a_simplified_ring_stays_closed_and_rounded() -> None:
    ring = simplify_ring(_NUDGED_SQUARE, 0.0001, 3)
    assert ring is not None
    assert ring[0] == ring[-1], "a linear ring must close"
    assert all(len(str(value).split(".")[-1]) <= 3 for point in ring for value in point)


def test_simplifying_a_multipolygon_drops_only_what_collapses() -> None:
    geometry = {
        "type": "MultiPolygon",
        "coordinates": [
            [_NUDGED_SQUARE],
            [[[0.0, 0.0], [0.0002, 0.0], [0.0002, 0.0001], [0.0, 0.0]]],
        ],
    }
    simplified = simplify_geometry(geometry, DEFAULT_TOLERANCE, DEFAULT_PRECISION)
    assert simplified is not None
    assert len(simplified["coordinates"]) == 1
    assert count_positions(simplified) == 5
    # A geometry with nothing left is None, never an empty MultiPolygon.
    sliver = {
        "type": "MultiPolygon",
        "coordinates": [[[[0.0, 0.0], [0.0002, 0.0], [0.0, 0.0]]]],
    }
    assert simplify_geometry(sliver, DEFAULT_TOLERANCE, DEFAULT_PRECISION) is None
    assert simplify_geometry({"type": "Point", "coordinates": [0, 0]}, 0.01, 4) is None


def test_properties_are_rewritten_into_the_vocabulary_the_spec_maps(
    tmp_path: Path,
) -> None:
    release = _release(tmp_path)
    languages = read_languages(release / "languages.csv")
    feature = json.loads((release / "languages.geojson").read_text())["features"][0]
    properties = feature_properties(
        feature,
        languages,
        range_type="current",
        time_period_start=2007,
        time_period_label="Contemporary",
        citation="Asher & Moseley 2007",
        tolerance=DEFAULT_TOLERANCE,
    )
    assert properties is not None
    assert properties["glottocode"] == "aari1239"
    assert properties["name"] == "Aari"
    assert properties["iso639_3"] == "aiw"
    assert properties["family_name"] == "South Omotic"
    assert properties["source_maps"] == "Map 72"
    assert properties["range_type"] == "current"
    assert properties["sources"] == ["Asher & Moseley 2007"]
    assert properties["simplified_tolerance_degrees"] == DEFAULT_TOLERANCE
    # Rendering hints are not facts about a language.
    assert "fill" not in properties and "fill-opacity" not in properties


def test_a_feature_without_a_glottocode_is_not_attachable(tmp_path: Path) -> None:
    release = _release(tmp_path)
    languages = read_languages(release / "languages.csv")
    orphan = {"type": "Feature", "properties": {"title": "Somewhere"}, "geometry": {}}
    assert (
        feature_properties(
            orphan,
            languages,
            range_type="current",
            time_period_start=2007,
            time_period_label="Contemporary",
            citation="Asher & Moseley 2007",
            tolerance=DEFAULT_TOLERANCE,
        )
        is None
    )


def test_preparing_a_release_joins_metadata_and_reports_the_reduction(
    tmp_path: Path,
) -> None:
    release = _release(tmp_path)
    document, summary = _prepared(release, tolerance=0.0001, precision=6)

    assert document["type"] == "FeatureCollection"
    assert document["license"] == "https://creativecommons.org/licenses/by/4.0/"
    assert [feature["id"] for feature in document["features"]] == [
        "aari1239",
        "abad1241",
    ]
    counts = summary.to_dict()
    assert counts["features"] == 2
    # Only Aari carries an ISO code upstream — the column is sparse, and a blank
    # one is left blank rather than inferred from the glottocode.
    assert counts["withIso"] == 1
    assert counts["dropped"] == 0
    assert counts["coordinatesIn"] == 12
    assert counts["retainedFraction"] <= 1.0
    assert counts["license"] == "https://creativecommons.org/licenses/by/4.0/"


def test_an_area_smaller_than_the_tolerance_is_kept_whole_not_dropped(
    tmp_path: Path,
) -> None:
    """A language with a tiny range is a language, not noise."""
    tiny = {
        "type": "Polygon",
        "coordinates": [
            [[0.0, 0.0], [0.0002, 0.0], [0.0002, 0.0001], [0.0, 0.0001], [0.0, 0.0]]
        ],
    }
    assert simplify_geometry(tiny, DEFAULT_TOLERANCE, DEFAULT_PRECISION) is None
    kept = simplify_or_keep(tiny, DEFAULT_TOLERANCE, DEFAULT_PRECISION)
    assert kept is not None and count_positions(kept) == 5

    release = _release(
        tmp_path,
        features=[
            {
                "type": "Feature",
                "properties": {"title": "Aari", LANGUAGE_REFERENCE: "aari1239"},
                "geometry": tiny,
            }
        ],
    )
    document, summary = _prepared(release)
    assert [feature["id"] for feature in document["features"]] == ["aari1239"]
    assert summary.to_dict()["dropped"] == 0


def test_a_feature_that_is_not_a_polygon_at_all_is_dropped_and_counted(
    tmp_path: Path,
) -> None:
    release = _release(
        tmp_path,
        features=[
            {
                "type": "Feature",
                "properties": {"title": "Aari", LANGUAGE_REFERENCE: "aari1239"},
                "geometry": {"type": "Point", "coordinates": [36.5, 5.9]},
            }
        ],
    )
    document, summary = _prepared(release)
    assert document["features"] == []
    assert summary.to_dict()["dropped"] == 1


def test_a_directory_that_is_not_a_speaker_area_release_fails_loudly(
    tmp_path: Path,
) -> None:
    with pytest.raises(FileNotFoundError):
        _prepared(tmp_path / "nothing")


def test_the_written_document_is_what_the_ingest_reads(tmp_path: Path) -> None:
    release = _release(tmp_path)
    document, _ = _prepared(release)
    out_path = write_ranges(tmp_path / "out", document)
    assert out_path.name == "language-ranges.geojson"
    reloaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert reloaded == document
