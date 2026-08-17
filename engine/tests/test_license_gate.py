"""Admission-time licence gating and tier inheritance (D4 US-2)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

import pytest

from pinakes_engine.acquire.categories import CategorySpec, SourceSpec
from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.ontology.linker import Edge, Linker, Node, inferred_edge
from pinakes_engine.ontology.registry import Dimension
from pinakes_engine.ontology.run import run_linkers
from pinakes_engine.schema import (
    CORE_TIER,
    NON_COMMERCIAL_TIER,
    SHARE_ALIKE_TIER,
    UnknownLicenseError,
    merge_rows,
    normalize_records,
    partition_rows,
)
from pinakes_engine.schema.license_gate import inherit_edge_license
from pinakes_engine.schema.mapper import map_pinakes_edge


class _LicenseLinker(Linker):
    name = "license-fixture"
    dimension = Dimension.STRUCTURAL

    def link(self, nodes: Sequence[Node], edges: Sequence[Edge]) -> list[Edge]:
        return [inferred_edge("cs:entity:a", "cs:entity:b", "PART_OF", 0.5)]


_FIXED = datetime(2026, 1, 1, tzinfo=UTC).isoformat()


def _provenance(license_: str | None) -> Provenance:
    return Provenance(
        source="test-source",
        source_url="https://example.test/record",
        source_query="fixture",
        retrieved_at=_FIXED,
        confidence=0.9,
        license=license_,
    )


def _category() -> CategorySpec:
    return CategorySpec(
        id="license-fixture",
        label="Entity",
        description="licence fixture",
        source=SourceSpec(type="dump"),
        dimensions=(),
        links=(),
    )


def test_normalize_refuses_an_unregistered_license_before_write_back() -> None:
    record = RawRecord(
        fields={"name": "Unverified record"},
        provenance=_provenance("LicenseRef-Not-Registered"),
    )

    with pytest.raises(UnknownLicenseError) as raised:
        normalize_records([record], _category())

    message = str(raised.value)
    assert "test-source" in message
    assert "LicenseRef-Not-Registered" in message
    assert raised.value.source == "test-source"
    assert raised.value.spdx == "LicenseRef-Not-Registered"


def test_admitted_rows_are_disjoint_license_tiers() -> None:
    rows = [
        {"csid": "cs:entity:core", "license": "CC-BY-4.0"},
        {"csid": "cs:entity:share", "license": "CC-BY-SA-3.0"},
        {"csid": "cs:entity:nc", "license": "CC-BY-NC-SA-4.0"},
    ]

    partitions = partition_rows(rows)

    assert [row["csid"] for row in partitions[CORE_TIER]] == ["cs:entity:core"]
    assert [row["csid"] for row in partitions[SHARE_ALIKE_TIER]] == [
        "cs:entity:share"
    ]
    assert [row["csid"] for row in partitions[NON_COMMERCIAL_TIER]] == [
        "cs:entity:nc"
    ]
    assert all(
        row["license"] != "CC-BY-NC-SA-4.0"
        for row in partitions.get(CORE_TIER, [])
    )


def test_dedup_keeps_the_most_restrictive_license() -> None:
    rows = [
        {
            "csid": "cs:entity:a",
            ":LABEL": ["Entity"],
            "name": "Same entity",
            "wikidata_qid": "Q1",
            "source": "core",
            "confidence": "0.99",
            "license": "CC-BY-4.0",
        },
        {
            "csid": "cs:entity:b",
            ":LABEL": ["Entity"],
            "name": "Same entity",
            "wikidata_qid": "Q1",
            "source": "nc-source",
            "confidence": "0.2",
            "license": "CC-BY-NC-SA-4.0",
        },
    ]

    [merged] = merge_rows(rows)

    assert merged["license"] == "CC-BY-NC-SA-4.0"


def test_acquired_edge_carries_source_record_license() -> None:
    edge = map_pinakes_edge(
        RawRecord(
            fields={
                ":START_ID": "cs:entity:a",
                ":END_ID": "cs:entity:b",
                ":TYPE": "DESCENDS_FROM",
            },
            provenance=_provenance("CC-BY-SA-3.0"),
        )
    )

    assert edge["license"] == "CC-BY-SA-3.0"


def test_linker_edge_inherits_the_most_restrictive_endpoint_license() -> None:
    edge = {
        ":START_ID": "cs:entity:a",
        ":END_ID": "cs:entity:b",
        ":TYPE": "PART_OF",
    }
    nodes = [
        {"csid": "cs:entity:a", "license": "CC-BY-4.0"},
        {"csid": "cs:entity:b", "license": "CC-BY-NC-SA-4.0"},
    ]

    inherited = inherit_edge_license(edge, nodes)

    assert inherited["license"] == "CC-BY-NC-SA-4.0"
    assert "license" not in edge


def test_linker_orchestration_stores_endpoint_license_on_inferred_edge() -> None:
    nodes = [
        {"csid": "cs:entity:a", "license": "CC-BY-4.0"},
        {"csid": "cs:entity:b", "license": "CC-BY-NC-SA-4.0"},
    ]

    result = run_linkers(nodes, [], [_LicenseLinker()])

    assert result.edges[0]["source"] == "inferred:license-fixture"
    assert result.edges[0]["license"] == "CC-BY-NC-SA-4.0"
