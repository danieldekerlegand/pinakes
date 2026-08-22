"""Losslessness proofs for the corpus-to-Wikibase projection.

The importer is deliberately checked as a projection rather than trusted because an
API can accept an edit while silently dropping a column or reference snak.  This module
compares the source rows with the materialized :class:`ImportEntity` model and raises
on any loss.  It is pure and therefore suitable for fixture tests as well as a live
export of the store.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from pinakes_engine.schema.license_gate import admission_for
from pinakes_engine.wikibase_import import ImportEntity

PROVENANCE_COLUMNS = ("source", "source_url", "retrieved_at", "confidence")
TIER_COLUMNS = ("licence_tier", "license_tier", "tier")


@dataclass(frozen=True)
class NodeCompleteness:
    """Counts and losses for one canonical node type."""

    rows_in: int
    entities_out: int
    statements_out: int
    unmapped: tuple[str, ...]
    unlanded: tuple[str, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "rows_in": self.rows_in,
            "entities_out": self.entities_out,
            "statements_out": self.statements_out,
            "unmapped": list(self.unmapped),
            "unlanded": list(self.unlanded),
        }


@dataclass(frozen=True)
class CompletenessReport:
    """A serializable completeness result, including licence partition counts."""

    by_node_type: dict[str, NodeCompleteness]
    unmapped: tuple[str, ...]
    unlanded: tuple[str, ...]
    reference_free_statements: int
    provenance_free_rows: int
    tier_counts: dict[str, int]

    @property
    def is_complete(self) -> bool:
        return not self.unmapped and not self.unlanded and (
            self.reference_free_statements == self.provenance_free_rows
        )

    def to_dict(self) -> dict[str, object]:
        return {
            "by_node_type": {
                key: value.to_dict() for key, value in sorted(self.by_node_type.items())
            },
            "unmapped": list(self.unmapped),
            "unlanded": list(self.unlanded),
            "reference_free_statements": self.reference_free_statements,
            "provenance_free_rows": self.provenance_free_rows,
            "tier_counts": dict(sorted(self.tier_counts.items())),
        }


class CompletenessError(ValueError):
    """Raised when any source value or required reference fails to land."""

    def __init__(self, report: CompletenessReport) -> None:
        self.report = report
        super().__init__(f"Wikibase import is lossy: {report.to_dict()}")


def _text(value: object) -> str:
    if isinstance(value, list):
        return ";".join(str(part) for part in value)
    return str(value) if value is not None else ""


def _row_csid(row: Mapping[str, object]) -> str:
    return _text(row.get("csid", row.get("csid:ID"))).strip()


def _row_type(row: Mapping[str, object]) -> str:
    return _text(row.get(":LABEL", row.get("node_type", ""))).split(";", 1)[0]


def _references(statement: object) -> dict[str, str]:
    refs = getattr(statement, "references", ())
    return {str(key): str(value) for key, value in refs}


def _tier(row: Mapping[str, object]) -> str:
    for key in TIER_COLUMNS:
        value = _text(row.get(key)).strip()
        if value:
            return value
    license_value = _text(row.get("license")).strip()
    return admission_for(license_value).tier if "license" in row else ""


def completeness_check(
    source_rows: Iterable[Mapping[str, object]],
    imported: Mapping[str, ImportEntity],
    *,
    column_properties: Mapping[str, str],
    strict: bool = True,
) -> CompletenessReport:
    """Compare canonical source rows with imported entities and statements.

    ``column_properties`` is the 121 mapping's column-to-property projection.  Empty
    source cells are intentionally ignored: Wikibase has no value to store for them.
    Every non-empty mapped cell must occur as a statement value, while a source column
    absent from the mapping is reported as ``unmapped`` rather than silently accepted.
    The four provenance columns are checked in each statement reference block; only
    values present in the source are required, so no URL or timestamp is invented.
    """

    rows = list(source_rows)
    by_type: dict[str, list[Mapping[str, object]]] = defaultdict(list)
    for row in rows:
        by_type[_row_type(row)].append(row)

    unmapped: set[str] = set()
    unlanded: set[str] = set()
    report_types: dict[str, NodeCompleteness] = {}
    reference_free = 0
    provenance_free = 0
    tier_counts: Counter[str] = Counter()

    for node_type, typed_rows in sorted(by_type.items()):
        entities = {
            _row_csid(row): imported[_row_csid(row)]
            for row in typed_rows
            if _row_csid(row) in imported
        }
        type_unmapped: set[str] = set()
        type_unlanded: set[str] = set()
        statements_out = sum(len(entity.statements) for entity in entities.values())
        for row in typed_rows:
            csid = _row_csid(row)
            if csid not in imported:
                type_unlanded.add(csid)
                continue
            statements = imported[csid].statements
            by_property: dict[str, list[str]] = defaultdict(list)
            for statement in statements:
                by_property[statement.property].append(statement.value)
            if statements and not any(
                any(
                    _references(statement).get(column_properties.get(column, column))
                    for column in PROVENANCE_COLUMNS
                )
                for statement in statements
            ):
                # One source row is one provenance-bearing statement group; identity
                # and value statements repeat that group's reference block.
                reference_free += 1
            has_provenance = any(
                _text(row.get(column)).strip() for column in PROVENANCE_COLUMNS
            )
            if not has_provenance:
                provenance_free += 1
            row_tier = _tier(row)
            if row_tier:
                tier_counts[row_tier] += len(statements)
            for column, value in row.items():
                text = _text(value).strip()
                if not text or column in (*TIER_COLUMNS, *PROVENANCE_COLUMNS):
                    continue
                property_name = column_properties.get(column)
                if property_name is None:
                    type_unmapped.add(column)
                    continue
                if text not in by_property.get(property_name, []):
                    type_unlanded.add(f"{csid}:{column}")
            for column in PROVENANCE_COLUMNS:
                expected = _text(row.get(column)).strip()
                if not expected:
                    continue
                property_name = column_properties.get(column, column)
                if not any(
                    _references(statement).get(property_name) == expected
                    for statement in statements
                ):
                    type_unlanded.add(f"{csid}:{column}")
            tier_property = column_properties.get("licence_tier", "licence-tier")
            if row_tier and not any(
                _references(statement).get(tier_property) == row_tier
                for statement in statements
            ):
                type_unlanded.add(f"{csid}:licence_tier")
        unmapped.update(type_unmapped)
        unlanded.update(type_unlanded)
        report_types[node_type] = NodeCompleteness(
            len(typed_rows), len(entities), statements_out,
            tuple(sorted(type_unmapped)), tuple(sorted(type_unlanded)),
        )

    report = CompletenessReport(
        report_types, tuple(sorted(unmapped)), tuple(sorted(unlanded)),
        reference_free, provenance_free, dict(tier_counts),
    )
    if strict and (
        report.unmapped
        or report.unlanded
        or reference_free != provenance_free
    ):
        raise CompletenessError(report)
    return report


def reconcile_tier_queries(
    report: CompletenessReport, query_counts: Mapping[str, int]
) -> None:
    """Fail if fixture query counts disagree with the tier report."""

    expected = {
        "permissive-core": report.tier_counts.get("core", 0)
        + report.tier_counts.get("unstamped", 0),
        "share-alike": report.tier_counts.get("share-alike", 0),
        "non-commercial": report.tier_counts.get("non-commercial", 0),
        "unknown": report.tier_counts.get("unknown", 0),
    }
    mismatches = {
        key: (expected[key], query_counts.get(key, 0))
        for key in expected
        if expected[key] != query_counts.get(key, 0)
    }
    if mismatches:
        raise CompletenessError(
            CompletenessReport(
                report.by_node_type,
                report.unmapped,
                (*report.unlanded, "tier-query-mismatch"),
                report.reference_free_statements,
                report.provenance_free_rows,
                report.tier_counts,
            )
        )


# Explicit aliases for callers that use the noun form from the runbook.
check_completeness = completeness_check
verify_tier_queries = reconcile_tier_queries
