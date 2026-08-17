"""Hermetic tests for the reusable CLDF dump adapter."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from pinakes_engine.acquire import (
    CategorySpec,
    CLDFDumpAdapter,
    CLDFReadStats,
    SourceSpec,
    build_adapter,
    load_category,
)
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.ontology import run_linkers, select_linkers
from pinakes_engine.schema.pipeline import normalize_records

_FIXTURE = Path(__file__).parent / "fixtures" / "cldf"
_FIXED_NOW = datetime(2026, 6, 16, 12, 0, 0, tzinfo=UTC)


def _spec(**params: str) -> CategorySpec:
    return CategorySpec(
        id="cldf-fixture",
        label="Language",
        description="A tiny CLDF release",
        source=SourceSpec(
            type="dump", query=str(_FIXTURE), params={"adapter": "cldf-dump", **params}
        ),
        dimensions=("linguistic",),
    )


def _adapter() -> CLDFDumpAdapter:
    return CLDFDumpAdapter(now=lambda: _FIXED_NOW)


def test_structure_dataset_joins_languages_parameters_and_values() -> None:
    records = list(
        _adapter().fetch(
            _spec(
                records="both",
                source="cldf-fixture",
                license="CC-BY-4.0",
                confidence="0.8",
                url_template="https://example.org/cldf/{id}",
            )
        )
    )

    assert len(records) == 5
    languages = [record for record in records if "language_code" in record.fields]
    values = [record for record in records if "value" in record.fields]
    assert {record.fields["name"] for record in languages} >= {
        "Sino-Tibetan",
        "Mandarin",
        "Beijing Mandarin",
    }
    assert [record.fields["name"] for record in values] == [
        "Basic word order: SVO",
        "Basic word order: SVO",
    ]
    assert values[0].fields["language_code"] == "mand1415"
    assert values[0].fields["lang"] == "cmn"
    assert values[0].fields["parameter_name"] == "Basic word order"
    assert values[0].provenance.source_url == "https://example.org/cldf/mand-svo"
    assert values[0].provenance.license == "CC-BY-4.0"
    assert values[0].provenance.source_query == str(_FIXTURE)
    assert values[0].provenance.retrieved_at == _FIXED_NOW.isoformat()


def test_language_records_normalize_to_canonical_nodes_and_descent_edges() -> None:
    spec = _spec(records="languages", source="cldf-fixture", license="CC-BY-4.0")
    normalized = normalize_records(list(_adapter().fetch(spec)), spec)
    linked = run_linkers(normalized.nodes, normalized.edges, select_linkers(None))

    language_nodes = {
        row["language_code"]: row
        for row in linked.nodes
        if row.get(":LABEL") == ["Language"]
    }
    assert language_nodes["mand1415"]["license"] == "CC-BY-4.0"
    assert language_nodes["beij1234"]["parent_code"] == "mand1415"
    descent_edges = [
        edge for edge in linked.edges if edge.get(":TYPE") == "DESCENDS_FROM"
    ]
    assert {edge[":START_ID"] for edge in descent_edges} >= {
        language_nodes["mand1415"]["csid"],
        language_nodes["beij1234"]["csid"],
    }
    assert all(edge["license"] == "CC-BY-4.0" for edge in descent_edges)


def test_factory_selects_cldf_adapter_without_http(tmp_path: Path) -> None:
    spec = _spec(records="languages")
    adapter = build_adapter(spec, http_factory=lambda: HttpClient(cache_dir=tmp_path))
    assert isinstance(adapter, CLDFDumpAdapter)


def test_shipped_category_uses_shared_cldf_adapter() -> None:
    category = (
        Path(__file__).parent.parent / "inputs" / "categories" / "cldf-fixture.yml"
    )
    spec = load_category(category)
    adapter = build_adapter(
        spec, http_factory=lambda: HttpClient(cache_dir=category.parent)
    )

    assert isinstance(adapter, CLDFDumpAdapter)
    assert len(list(adapter.fetch(spec))) == 5


def test_truncated_cldf_record_is_skipped_and_later_rows_survive() -> None:
    stats = CLDFReadStats()
    adapter = CLDFDumpAdapter(now=lambda: _FIXED_NOW, stats=stats)
    records = list(adapter.fetch(_spec(records="values")))

    assert [record.fields["ID"] for record in records] == ["mand-svo", "beij-svo"]
    assert stats.records == 6
    assert stats.skipped == 1
