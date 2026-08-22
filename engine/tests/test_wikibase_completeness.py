"""Hermetic losslessness and licence-tier proofs for the Wikibase projection."""

from __future__ import annotations

import pytest

from pinakes_engine.wikibase_completeness import (
    CompletenessError,
    completeness_check,
    reconcile_tier_queries,
)
from pinakes_engine.wikibase_import import ImportEntity, ImportStatement

MAPPING = {
    ":LABEL": "instance-of",
    "csid": "csid",
    "name": "name",
    "source": "stated-in",
    "source_url": "reference-url",
    "retrieved_at": "retrieved-at",
    "confidence": "confidence",
    "license": "licence",
    "licence_tier": "licence-tier",
}


def row(csid: str, *, provenance: bool = True, tier: str = "core") -> dict[str, str]:
    values = {
        "csid": csid,
        ":LABEL": "Language",
        "name": "Alpha",
        "license": "CC0-1.0",
        "licence_tier": tier,
    }
    if provenance:
        values.update(
            source="fixture",
            source_url="https://example.test/alpha",
            retrieved_at="2026-08-21",
            confidence="1.0",
        )
    return values


def imported(csid: str, *, provenance: bool = True, tier: str = "core") -> ImportEntity:
    references = [("licence-tier", tier)]
    if provenance:
        references += [
            ("stated-in", "fixture"),
            ("reference-url", "https://example.test/alpha"),
            ("retrieved-at", "2026-08-21"),
            ("confidence", "1.0"),
        ]
    return ImportEntity(
        csid,
        (
            ImportStatement("csid", csid, tuple(references)),
            ImportStatement("instance-of", "Language", tuple(references)),
            ImportStatement("name", "Alpha", tuple(references)),
            ImportStatement("licence", "CC0-1.0", tuple(references)),
        ),
    )


def test_completeness_reports_counts_and_provenance_without_inventing_urls() -> None:
    source = [
        row("cs:language:alpha"),
        row("cs:language:synthetic", provenance=False, tier="unstamped"),
    ]
    store = {
        "cs:language:alpha": imported("cs:language:alpha"),
        "cs:language:synthetic": imported(
            "cs:language:synthetic", provenance=False, tier="unstamped"
        ),
    }
    report = completeness_check(source, store, column_properties=MAPPING)
    assert report.is_complete
    assert report.by_node_type["Language"].rows_in == 2
    assert report.by_node_type["Language"].entities_out == 2
    assert report.by_node_type["Language"].statements_out == 8
    assert report.reference_free_statements == report.provenance_free_rows == 1
    assert report.tier_counts == {"core": 4, "unstamped": 4}
    reconcile_tier_queries(
        report,
        {"permissive-core": 8, "share-alike": 0, "non-commercial": 0, "unknown": 0},
    )


def test_completeness_fails_on_unlanded_column() -> None:
    source = [row("cs:language:alpha") | {"lost_column": "must land"}]
    with pytest.raises(CompletenessError) as error:
        completeness_check(
            source,
            {"cs:language:alpha": imported("cs:language:alpha")},
            column_properties=MAPPING,
        )
    assert "lost_column" in error.value.report.unmapped


def test_tier_query_mismatch_fails_loudly() -> None:
    report = completeness_check(
        [row("cs:language:alpha")],
        {"cs:language:alpha": imported("cs:language:alpha")},
        column_properties=MAPPING,
    )
    with pytest.raises(CompletenessError, match="tier-query-mismatch"):
        reconcile_tier_queries(report, {"permissive-core": 0})
