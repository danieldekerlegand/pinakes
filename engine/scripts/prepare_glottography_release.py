#!/usr/bin/env python
"""Convert a Glottography CLDF speaker-area release into range-polygon GeoJSON.

`Glottography <https://github.com/Glottography>`_ is the CLLD organisation that
digitises *published* language maps into geo-referenced polygons keyed by
glottocode — the one open, non-Wikidata source of language **ranges** (Glottolog
itself carries a point coordinate per languoid, never an area). This script is
the category-side preparation step for ingesting one, the sibling of
``prepare_glottolog_release.py``, and it exists because a Glottography release
does **not** ship the shape ``categories/language-range-polygons.yml`` reads:

* the polygons live in ``languages.geojson``, whose feature properties are the
  *rendering* vocabulary (``title``, ``fill``, ``fill-opacity``, ``family``) plus
  the CLDF reference ``cldf:languageReference`` — there is no ``glottocode``,
  no ``iso639_3`` and no ``name`` property for the adapter to infer from;
* the language metadata (ISO 639-3 code, macroarea, Glottolog level, the atlas
  map each area was digitised from) lives in the sibling ``languages.csv`` and
  has to be joined on by glottocode;
* the coordinates carry the full precision of the digitisation (15 decimal
  places ≈ 10⁻¹⁰ m) over polygons traced from *printed world atlas pages*, so
  the file is two orders of magnitude larger than the information in it.

So this step joins the two tables, renames the properties to the ones the spec
maps, and **simplifies** the geometry (Douglas–Peucker + coordinate rounding) to
a stated tolerance. Simplification is a deliberate, recorded transformation: at
the default 0.01° (≈1.1 km at the equator) the Asher & Moseley 2007 world atlas
areas keep their shape while the emitted document drops from 93 MB to ~7 MB —
the source maps are page-sized renderings of whole continents, so the discarded
precision is a digitisation artefact rather than anything the atlas measured.
Every emitted feature records the tolerance it was simplified at, so the loss is
visible in the corpus rather than implied by the file size.

Usage::

    uv run python scripts/prepare_glottography_release.py \
        --release /path/to/asher2007world/cldf/contemporary \
        --out out/language-ranges/release
    # then point categories/language-range-polygons.yml's source.query at it
    uv run pinakes_engine run jobs/language-ranges.yml

Network-free by construction: downloading the release is the only networked step
and it happens outside this script.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

#: The GeoJSON property Glottography keys a speaker area on.
LANGUAGE_REFERENCE = "cldf:languageReference"
#: Properties that are rendering hints, not data — dropped rather than carried
#: into the corpus overflow (a fill colour is not a fact about a language).
RENDERING_PROPERTIES = (
    "fill",
    "fill-opacity",
    "stroke",
    "stroke-width",
    "marker-size",
)
#: Default Douglas–Peucker tolerance in degrees (~1.1 km at the equator) — still
#: an order of magnitude finer than the printed source maps it is applied to: a
#: page-sized continental map runs at roughly 1:20 000 000, where one millimetre
#: of ink is 20 km of ground.
DEFAULT_TOLERANCE = 0.01
#: Default coordinate precision in decimal places (~11 m at the equator).
DEFAULT_PRECISION = 4
#: Precision the fallback pass keeps for an area smaller than the tolerance
#: (~1 m) — see :func:`simplify_or_keep`.
FALLBACK_PRECISION = 6
#: Properties this step rewrites into the spec's vocabulary (never copied raw).
_REWRITTEN_PROPERTIES = (LANGUAGE_REFERENCE, "title", "family")
#: Geometry types a language range may take.
RANGE_GEOMETRIES = ("Polygon", "MultiPolygon")

Point = tuple[float, float]


@dataclass(frozen=True)
class PreparedRanges:
    """Counts describing one prepared release, for the run record."""

    features: int
    with_iso: int
    unjoined: int
    dropped: int
    coordinates_in: int
    coordinates_out: int
    tolerance: float
    precision: int
    license: str
    title: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "features": self.features,
            "withIso": self.with_iso,
            "unjoined": self.unjoined,
            "dropped": self.dropped,
            "coordinatesIn": self.coordinates_in,
            "coordinatesOut": self.coordinates_out,
            "retainedFraction": (
                round(self.coordinates_out / self.coordinates_in, 4)
                if self.coordinates_in
                else 0.0
            ),
            "tolerance": self.tolerance,
            "precision": self.precision,
            "license": self.license,
            "title": self.title,
        }


def _perpendicular_distance(point: Point, start: Point, end: Point) -> float:
    """Distance from ``point`` to the segment's infinite line, in degrees."""
    (px, py), (ax, ay), (bx, by) = point, start, end
    dx, dy = bx - ax, by - ay
    span = math.hypot(dx, dy)
    if span == 0.0:
        return math.hypot(px - ax, py - ay)
    return abs(dx * (ay - py) - (ax - px) * dy) / span


def douglas_peucker(points: Sequence[Point], tolerance: float) -> list[Point]:
    """Simplify a polyline, keeping every vertex further than ``tolerance``.

    Iterative rather than recursive: a digitised coastline ring runs to tens of
    thousands of vertices and the recursive form blows the interpreter's stack
    on the worst of them.
    """
    if tolerance <= 0.0 or len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        if last <= first + 1:
            continue
        furthest, index = -1.0, -1
        for candidate in range(first + 1, last):
            distance = _perpendicular_distance(
                points[candidate], points[first], points[last]
            )
            if distance > furthest:
                furthest, index = distance, candidate
        if furthest > tolerance and index > 0:
            keep[index] = True
            stack.append((first, index))
            stack.append((index, last))
    return [point for point, kept in zip(points, keep, strict=True) if kept]


def simplify_ring(
    ring: Sequence[Sequence[float]], tolerance: float, precision: int
) -> list[list[float]] | None:
    """Simplify + round one linear ring, or ``None`` if it degenerates.

    A ring that simplifies below four positions is no longer a polygon, so it is
    dropped rather than emitted as a broken one — an outer ring dropping this way
    drops the whole polygon, and the count is reported.
    """
    points: list[Point] = [(float(x), float(y)) for x, y, *_ in ring]
    simplified = douglas_peucker(points, tolerance)
    rounded = [(round(x, precision), round(y, precision)) for x, y in simplified]
    deduped: list[Point] = []
    for point in rounded:
        if not deduped or point != deduped[-1]:
            deduped.append(point)
    if deduped and deduped[0] != deduped[-1]:
        deduped.append(deduped[0])
    if len(deduped) < 4:
        return None
    return [[x, y] for x, y in deduped]


def _simplify_polygon(
    polygon: Sequence[Sequence[Sequence[float]]], tolerance: float, precision: int
) -> list[list[list[float]]] | None:
    rings: list[list[list[float]]] = []
    for index, ring in enumerate(polygon):
        simplified = simplify_ring(ring, tolerance, precision)
        if simplified is None:
            # The outer ring is the polygon; an interior hole that collapses is
            # simply not a hole at this tolerance.
            if index == 0:
                return None
            continue
        rings.append(simplified)
    return rings or None


def simplify_geometry(
    geometry: Mapping[str, Any], tolerance: float, precision: int
) -> dict[str, Any] | None:
    """Simplify a Polygon/MultiPolygon, or ``None`` when nothing survives."""
    kind = geometry.get("type")
    if kind not in RANGE_GEOMETRIES:
        return None
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list):
        return None
    if kind == "Polygon":
        simplified = _simplify_polygon(coordinates, tolerance, precision)
        if simplified is None:
            return None
        return {"type": "Polygon", "coordinates": simplified}
    polygons = [
        simplified
        for polygon in coordinates
        if (simplified := _simplify_polygon(polygon, tolerance, precision)) is not None
    ]
    if not polygons:
        return None
    return {"type": "MultiPolygon", "coordinates": polygons}


def simplify_or_keep(
    geometry: Mapping[str, Any], tolerance: float, precision: int
) -> dict[str, Any] | None:
    """Simplify a geometry, falling back to keeping it whole when it collapses.

    A speaker area *smaller than the tolerance* is not noise — it is a language
    with a small range, and 6 of the 4,062 contemporary Asher areas are one.
    Dropping them would silently delete exactly the languages a range map is
    most useful for, and keeping them costs nothing: an area that fits inside a
    kilometre carries a handful of positions. So a geometry that does not
    survive simplification is retained unsimplified at finer precision, and only
    something that is not a polygon at all is refused.
    """
    simplified = simplify_geometry(geometry, tolerance, precision)
    if simplified is not None:
        return simplified
    return simplify_geometry(geometry, 0.0, max(precision, FALLBACK_PRECISION))


def count_positions(geometry: Mapping[str, Any]) -> int:
    """Total coordinate positions in a Polygon/MultiPolygon."""

    def walk(node: Any) -> int:
        if not isinstance(node, list) or not node:
            return 0
        if isinstance(node[0], (int, float)):
            return 1
        return sum(walk(child) for child in node)

    return walk(geometry.get("coordinates"))


def read_languages(languages_csv: Path) -> dict[str, dict[str, str]]:
    """Map glottocode → the release's language row (its ISO code, family, maps)."""
    languages: dict[str, dict[str, str]] = {}
    with languages_csv.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            code = (row.get("Glottocode") or row.get("ID") or "").strip()
            if code:
                languages[code] = {
                key: (value or "").strip() for key, value in row.items()
            }
    return languages


def feature_properties(
    feature: Mapping[str, Any],
    languages: Mapping[str, Mapping[str, str]],
    *,
    range_type: str,
    time_period_start: int,
    time_period_label: str,
    citation: str,
    tolerance: float,
) -> dict[str, Any] | None:
    """Rewrite one feature's properties into the vocabulary the spec maps.

    ``None`` when the feature carries no glottocode: a speaker area that cannot
    name its language is not attachable, and guessing from ``title`` would invent
    an identity the release does not assert.
    """
    source = feature.get("properties")
    properties: Mapping[str, Any] = source if isinstance(source, dict) else {}
    glottocode = str(properties.get(LANGUAGE_REFERENCE) or "").strip()
    if not glottocode:
        return None
    language = languages.get(glottocode, {})
    name = str(properties.get("title") or language.get("Name") or glottocode).strip()
    prepared: dict[str, Any] = {
        "name": name,
        "glottocode": glottocode,
        "range_type": range_type,
        "time_period_start": time_period_start,
        "time_period_label": time_period_label,
        "sources": [citation],
        "simplified_tolerance_degrees": tolerance,
    }
    iso = language.get("ISO639P3code", "")
    if iso:
        prepared["iso639_3"] = iso
    for key, column in (
        ("family_name", "Family"),
        ("macroarea", "Macroarea"),
        ("languoid_level", "Glottolog_Languoid_Level"),
        ("source_maps", "Maps"),
    ):
        value = language.get(column, "") or str(properties.get(key, "") or "")
        if value:
            prepared[key] = value
    if "family_name" not in prepared and properties.get("family"):
        prepared["family_name"] = str(properties["family"]).strip()
    for key, value in properties.items():
        if key in RENDERING_PROPERTIES or key in _REWRITTEN_PROPERTIES:
            continue
        if value is not None and key not in prepared:
            prepared[key] = value
    return prepared


def prepare(
    release: Path,
    *,
    range_type: str,
    time_period_start: int,
    time_period_label: str,
    tolerance: float = DEFAULT_TOLERANCE,
    precision: int = DEFAULT_PRECISION,
    geojson_name: str = "languages.geojson",
) -> tuple[dict[str, Any], PreparedRanges]:
    """Read a Glottography CLDF speaker-area release into spec-shaped GeoJSON."""
    geojson_path = release / geojson_name
    languages_csv = release / "languages.csv"
    for required in (geojson_path, languages_csv):
        if not required.is_file():
            raise FileNotFoundError(
                f"not a Glottography CLDF speaker-area release: missing {required}"
            )
    metadata = _read_metadata(release)
    license_ = str(metadata.get("dc:license", ""))
    citation = str(metadata.get("dc:bibliographicCitation", "")) or str(
        metadata.get("dc:title", "")
    )
    languages = read_languages(languages_csv)
    document = json.loads(geojson_path.read_text(encoding="utf-8"))
    features = document.get("features") if isinstance(document, dict) else None
    if not isinstance(features, list):
        raise ValueError(f"{geojson_path} is not a GeoJSON FeatureCollection")

    prepared_features: list[dict[str, Any]] = []
    coordinates_in = coordinates_out = 0
    unjoined = dropped = with_iso = 0
    for feature in features:
        if not isinstance(feature, dict):
            dropped += 1
            continue
        properties = feature_properties(
            feature,
            languages,
            range_type=range_type,
            time_period_start=time_period_start,
            time_period_label=time_period_label,
            citation=citation,
            tolerance=tolerance,
        )
        if properties is None:
            dropped += 1
            continue
        if properties["glottocode"] not in languages:
            unjoined += 1
        geometry = feature.get("geometry")
        if not isinstance(geometry, dict):
            dropped += 1
            continue
        coordinates_in += count_positions(geometry)
        simplified = simplify_or_keep(geometry, tolerance, precision)
        if simplified is None:
            dropped += 1
            continue
        coordinates_out += count_positions(simplified)
        if properties.get("iso639_3"):
            with_iso += 1
        prepared_features.append(
            {
                "type": "Feature",
                "id": properties["glottocode"],
                "properties": properties,
                "geometry": simplified,
            }
        )

    prepared_document = {
        "type": "FeatureCollection",
        "name": str(metadata.get("dc:title", "")) or release.name,
        "license": license_,
        "features": prepared_features,
    }
    summary = PreparedRanges(
        features=len(prepared_features),
        with_iso=with_iso,
        unjoined=unjoined,
        dropped=dropped,
        coordinates_in=coordinates_in,
        coordinates_out=coordinates_out,
        tolerance=tolerance,
        precision=precision,
        license=license_,
        title=str(metadata.get("dc:title", "")),
    )
    return prepared_document, summary


def _read_metadata(release: Path) -> dict[str, Any]:
    """Read the release's CLDF metadata (``*-metadata.json``), if it ships one."""
    for candidate in sorted(release.glob("*metadata.json")):
        try:
            loaded = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(loaded, dict):
            return loaded
    return {}


def write_ranges(out_dir: Path, document: Mapping[str, Any]) -> Path:
    """Write the prepared FeatureCollection the ingest reads."""
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "language-ranges.geojson"
    out_path.write_text(
        json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    return out_path


def _iter_arguments(argv: Iterable[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--release",
        type=Path,
        required=True,
        help="the release's cldf/<contemporary|traditional> directory",
    )
    parser.add_argument(
        "--out", type=Path, required=True, help="directory to write the GeoJSON into"
    )
    parser.add_argument(
        "--range-type",
        default="current",
        help="range_type stamped on every feature (current | historical)",
    )
    parser.add_argument(
        "--time-period-start",
        type=int,
        default=2007,
        help="first year the areas describe (the source atlas's publication year)",
    )
    parser.add_argument(
        "--time-period-label",
        default="",
        help="human-readable period label stamped on every feature",
    )
    parser.add_argument(
        "--tolerance",
        type=float,
        default=DEFAULT_TOLERANCE,
        help=f"Douglas-Peucker tolerance in degrees (default {DEFAULT_TOLERANCE})",
    )
    parser.add_argument(
        "--precision",
        type=int,
        default=DEFAULT_PRECISION,
        help=f"coordinate decimal places (default {DEFAULT_PRECISION})",
    )
    return parser.parse_args(list(argv) if argv is not None else None)


def main(argv: list[str] | None = None) -> int:
    args = _iter_arguments(argv)
    try:
        document, summary = prepare(
            args.release,
            range_type=args.range_type,
            time_period_start=args.time_period_start,
            time_period_label=args.time_period_label,
            tolerance=args.tolerance,
            precision=args.precision,
        )
    except (FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    out_path = write_ranges(args.out, document)
    print(json.dumps(summary.to_dict(), indent=2, ensure_ascii=False))
    print(f"wrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
