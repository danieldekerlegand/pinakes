"""Hermetic tests for the GeoJSON language-range source spec."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from pinakes_engine.acquire import (
    CLDFDumpAdapter,
    CLDFReadStats,
    build_adapter,
    load_category,
)
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.schema.pipeline import normalize_records

_ENGINE = Path(__file__).parent.parent
_CATEGORY = _ENGINE / "inputs" / "categories" / "language-range-polygons.yml"
_FIXTURE = _ENGINE / "tests" / "fixtures" / "language-ranges"
_FIXED_NOW = datetime(2026, 8, 17, 12, 0, 0, tzinfo=UTC)


def test_geojson_range_polygons_attach_by_glottocode_and_iso() -> None:
    spec = load_category(_CATEGORY)
    stats = CLDFReadStats()
    adapter = CLDFDumpAdapter(now=lambda: _FIXED_NOW, stats=stats)

    records = list(adapter.fetch(spec))

    assert len(records) == 2
    assert stats.records == 2
    assert stats.skipped == 1
    by_glottocode = {
        record.fields["language_code"]: record for record in records
    }
    assert set(by_glottocode) == {"mand1415", "beij1234"}
    assert {record.fields["lang"] for record in records} == {"cmn"}
    assert json.loads(by_glottocode["mand1415"].fields["geometry"])["type"] == (
        "Polygon"
    )
    assert json.loads(by_glottocode["beij1234"].fields["geometry"])["type"] == (
        "MultiPolygon"
    )
    assert all(
        record.provenance.source == "glottography-asher2007world"
        and record.provenance.license == "CC-BY-4.0"
        and record.provenance.retrieved_at == _FIXED_NOW.isoformat()
        for record in records
    )
    # Glottography publishes no per-area landing page, so every record carries the
    # dataset URL rather than a fabricated per-glottocode one.
    assert all(
        record.provenance.source_url
        == "https://github.com/Glottography/asher2007world"
        for record in records
    )


def test_geojson_polygons_survive_canonical_language_mapping() -> None:
    spec = load_category(_CATEGORY)
    records = list(
        CLDFDumpAdapter(now=lambda: _FIXED_NOW).fetch(spec)
    )

    result = normalize_records(records, spec)
    nodes = {
        node["language_code"]: node
        for node in result.nodes
        if node.get("language_code") in {"mand1415", "beij1234"}
    }
    assert set(nodes) == {"mand1415", "beij1234"}
    assert nodes["mand1415"]["lang"] == "cmn"
    assert nodes["beij1234"]["lang"] == "cmn"
    assert json.loads(nodes["mand1415"]["extra"])["geometry"]
    assert json.loads(nodes["beij1234"]["extra"])["geometry"]
    assert nodes["mand1415"]["license"] == "CC-BY-4.0"


def test_geojson_category_uses_dump_adapter_without_http(tmp_path: Path) -> None:
    spec = load_category(_CATEGORY)
    adapter = build_adapter(spec, http_factory=lambda: HttpClient(cache_dir=tmp_path))
    assert isinstance(adapter, CLDFDumpAdapter)
    assert spec.source.params["format"] == "geojson"
    assert json.loads((_FIXTURE / "glottolog-style.geojson").read_text())[
        "type"
    ] == "FeatureCollection"
