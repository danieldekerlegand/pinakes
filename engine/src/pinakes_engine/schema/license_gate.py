"""Admission-time SPDX validation, licence tiering, and edge inheritance.

A licence is part of a record's admission decision, not a property that can be
reconstructed safely during publication.  This module keeps that decision pure:
unknown non-blank SPDX ids are refused, admitted rows are partitioned by the duty
they carry, and linker-derived edges inherit the most restrictive endpoint licence.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.schema.license_class import classify_license
from pinakes_engine.schema.tsvio import Row

#: The stored partition for public-domain and attribution records.
CORE_TIER = "core"
#: The stored partition whose records carry a share-alike duty.
SHARE_ALIKE_TIER = "share-alike"
#: The quarantined partition for non-commercial records.
NON_COMMERCIAL_TIER = "non-commercial"
#: Structural rows with no third-party content.
UNSTAMPED_TIER = "unstamped"
#: A useful diagnostic partition for rows supplied outside the admission gate.
UNKNOWN_TIER = "unknown"

LICENSE_TIERS: tuple[str, ...] = (
    CORE_TIER,
    SHARE_ALIKE_TIER,
    NON_COMMERCIAL_TIER,
    UNSTAMPED_TIER,
    UNKNOWN_TIER,
)

#: Higher values carry a more restrictive redistribution duty.
_RESTRICTIVENESS: dict[str, int] = {
    "unstamped": 0,
    "public-domain": 1,
    "attribution": 2,
    "share-alike": 3,
    "non-commercial": 4,
    "unknown": 5,
}


class UnknownLicenseError(ValueError):
    """Raised when admission encounters an unregistered SPDX identifier."""

    def __init__(self, source: str, spdx: str, record_id: str = "") -> None:
        self.source = source
        self.spdx = spdx
        self.record_id = record_id
        identity = f" record={record_id!r}" if record_id else ""
        super().__init__(
            f"refusing record from source={source!r}{identity}: "
            f"unregistered SPDX licence {spdx!r}; register or verify the source "
            "before admission"
        )


@dataclass(frozen=True)
class LicenseAdmission:
    """The stored licence tier selected for one admitted record."""

    spdx: str
    tier: str


def admission_for(spdx: str | None) -> LicenseAdmission:
    """Classify *spdx* into the partition selected at admission.

    Blank values are reserved for structural rows and therefore land in the
    ``unstamped`` partition.  A non-blank value whose SPDX class is ``unknown``
    is rejected by :func:`validate_license` before this result is used.
    """
    value = (spdx or "").strip()
    license_class = classify_license(value)
    if license_class in {"public-domain", "attribution"}:
        tier = CORE_TIER
    elif license_class == "share-alike":
        tier = SHARE_ALIKE_TIER
    elif license_class == "non-commercial":
        tier = NON_COMMERCIAL_TIER
    elif license_class == "unstamped":
        tier = UNSTAMPED_TIER
    else:
        tier = UNKNOWN_TIER
    return LicenseAdmission(spdx=value, tier=tier)


def validate_license(provenance: Provenance, *, allow_unknown: bool = False) -> None:
    """Refuse an unregistered non-blank licence before a record can be mapped.

    ``allow_unknown`` exists only for deliberately contained bridge inputs such as
    Insimul's proprietary synthetic-world partition.  Those rows remain blocked
    from publication by the synthetic containment gate; ordinary acquisition must
    use the default fail-closed behaviour.
    """
    spdx = (provenance.license or "").strip()
    if spdx and classify_license(spdx) == "unknown" and not allow_unknown:
        raise UnknownLicenseError(provenance.source, spdx)


def admit_records(
    records: Iterable[RawRecord], *, allow_unknown: bool = False
) -> list[RawRecord]:
    """Validate and return acquired records in their original order."""
    admitted = list(records)
    for record in admitted:
        validate_license(record.provenance, allow_unknown=allow_unknown)
    return admitted


def partition_rows(rows: Iterable[Row]) -> dict[str, list[Row]]:
    """Partition canonical rows by their already-admitted licence tier.

    The permissive ``core`` contains only public-domain and attribution rows.  In
    particular, a non-commercial row is returned only in ``non-commercial`` and can
    never be selected from the core partition.  The returned lists retain input
    order, making the partition suitable for deterministic write-back.
    """
    partitions: dict[str, list[Row]] = {tier: [] for tier in LICENSE_TIERS}
    for row in rows:
        license_value = row.get("license")
        spdx = license_value.strip() if isinstance(license_value, str) else ""
        partitions[admission_for(spdx).tier].append(row)
    return {tier: rows for tier, rows in partitions.items() if rows}


# Explicit name for callers that speak in terms of stored tiers.
partition_by_tier = partition_rows


def most_restrictive_license(*licenses: str | None) -> str:
    """Return the SPDX value with the most restrictive registered class.

    Blank values are less restrictive than every declared licence.  If an unknown
    value is encountered in already-materialized rows, it wins conservatively; the
    admission gate prevents that case for new ordinary records.
    """
    candidates = [value.strip() for value in licenses if value and value.strip()]
    if not candidates:
        return ""
    return min(
        candidates,
        key=lambda value: (-_RESTRICTIVENESS[classify_license(value)], value),
    )


def inherit_edge_license(edge: Row, nodes: Sequence[Row] | Mapping[str, Row]) -> Row:
    """Copy the most restrictive endpoint licence onto a linker-derived edge.

    The edge's ``:START_ID`` and ``:END_ID`` identify the two endpoint rows.  A
    non-commercial or unknown endpoint therefore keeps the inferred edge out of the
    permissive core, while an unstamped structural endpoint does not weaken a
    licensed endpoint.  The input edge is not mutated.
    """
    start = edge.get(":START_ID")
    end = edge.get(":END_ID")
    if not isinstance(start, str) or not isinstance(end, str):
        return dict(edge)
    by_csid = (
        nodes
        if isinstance(nodes, Mapping)
        else {
            csid: row
            for row in nodes
            if isinstance((csid := row.get("csid")), str) and csid
        }
    )
    start_row = by_csid.get(start)
    end_row = by_csid.get(end)
    if start_row is None or end_row is None:
        return dict(edge)
    start_license = start_row.get("license")
    end_license = end_row.get("license")
    inherited = most_restrictive_license(
        start_license if isinstance(start_license, str) else None,
        end_license if isinstance(end_license, str) else None,
    )
    result = dict(edge)
    if inherited:
        result["license"] = inherited
    return result
