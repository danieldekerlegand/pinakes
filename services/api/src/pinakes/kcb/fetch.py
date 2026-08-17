"""KGP fetch for Pinakes's grounding-pack knowledge port.

The exporter owns pack production and content addressing. This module is the
read-only KCB front: it reads the exporter artifact and returns a bounded view
of one immutable snapshot without rebuilding or re-specifying KGP.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from pinakes.paths import repo_root

#: Override for deployments that publish the pack somewhere other than build/.
GROUNDING_PACK_ENV = "PINAKES_GROUNDING_PACK"
GROUNDING_DELTA_ENV = "PINAKES_GROUNDING_DELTA"
#: The exporter writes these live KGP artifacts under the canonical build tree.
GROUNDING_PACK_RELPATH = Path("build") / "corpus" / "entity-grounding" / "snapshot.json"
GROUNDING_DELTA_RELPATH = Path("build") / "corpus" / "entity-grounding" / "delta.json"
DEFAULT_LIMIT = 100
MAX_LIMIT = 1_000


class KnowledgeFetchUnavailable(RuntimeError):
    """The configured knowledge port cannot currently be read."""



def grounding_pack_path() -> Path:
    """Locate the KGP snapshot, honoring the deployment/test override."""
    override = os.environ.get(GROUNDING_PACK_ENV, "").strip()
    return (
        Path(override).expanduser().resolve()
        if override
        else repo_root() / GROUNDING_PACK_RELPATH
    )


def grounding_delta_path() -> Path:
    """Locate the KGP delta stream, honoring the deployment/test override."""
    override = os.environ.get(GROUNDING_DELTA_ENV, "").strip()
    return (
        Path(override).expanduser().resolve()
        if override
        else repo_root() / GROUNDING_DELTA_RELPATH
    )


def _limit(value: Any) -> int:
    """Parse a bounded page size without allowing an unbounded response."""
    if value is None:
        return DEFAULT_LIMIT
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ValueError("limit must be an integer") from None
    if parsed < 1 or parsed > MAX_LIMIT:
        raise ValueError(f"limit must be between 1 and {MAX_LIMIT}")
    return parsed


def _offset(value: Any) -> int:
    """Parse the opaque cursor used by this snapshot's deterministic ordering."""
    if value in (None, ""):
        return 0
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ValueError("cursor must be an integer offset") from None
    if parsed < 0:
        raise ValueError("cursor must not be negative")
    return parsed


def _read_pack(path: Path, expected_kind: str) -> dict[str, Any]:
    if not path.is_file():
        raise KnowledgeFetchUnavailable(f"no grounding pack at {path}")
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise KnowledgeFetchUnavailable(
            f"grounding pack is unreadable at {path}: {exc}"
        ) from exc
    if not isinstance(value, dict) or value.get("kgp_version") != "0.4.0":
        raise KnowledgeFetchUnavailable("grounding pack is not a KGP 0.4.0 document")
    required = (
        "pack_id",
        "producer",
        "worlds",
        "kind",
        "basis",
        "dialect",
        "entities",
        "assertions",
        "links",
        "manifest",
    )
    for key in required:
        if key not in value:
            raise KnowledgeFetchUnavailable(
                f"grounding pack is missing KGP field {key!r}"
            )
    if value["kind"] != expected_kind:
        raise KnowledgeFetchUnavailable(
            f"grounding pack is not a KGP {expected_kind} document"
        )
    if expected_kind == "snapshot" and value["basis"] is not None:
        raise KnowledgeFetchUnavailable("a KGP snapshot must not carry a basis")
    if expected_kind == "delta" and not isinstance(value["basis"], str):
        raise KnowledgeFetchUnavailable("a KGP delta must name its basis pack_id")
    sections = ("entities", "assertions", "links")
    if not all(isinstance(value[key], list) for key in sections):
        raise KnowledgeFetchUnavailable("grounding pack content sections must be lists")
    return value


def _filtered_entities(
    entities: list[Any], domains: list[str] | None, license_classes: list[str] | None
) -> list[Any]:
    """Apply only filters already represented by the pack's entity metadata."""
    domain_set = {value for value in domains or [] if value}
    licenses = tuple(value for value in license_classes or [] if value)
    filtered: list[Any] = []
    for entity in entities:
        if not isinstance(entity, dict):
            continue
        if domain_set and entity.get("entityType") not in domain_set:
            continue
        if licenses:
            license_id = str(entity.get("license", ""))
            if not any(
                license_id == value or license_id.startswith(f"{value}-")
                for value in licenses
            ):
                continue
        filtered.append(entity)
    return filtered


def _kinp_local(value: str) -> str:
    """Mirror the KGP KINP local-id normalization for page-local claims."""
    result: list[str] = []
    for character in value.lower():
        if re.fullmatch(r"[a-z0-9._-]", character):
            result.append(character)
        else:
            result.extend(f"%{byte:02x}" for byte in character.encode("utf-8"))
    return "".join(result)


def _entity_claim_subject(csid: Any) -> str | None:
    if not isinstance(csid, str):
        return None
    match = re.fullmatch(r"cs:([^:]+):(.+)", csid)
    if match is None:
        return None
    return f"pinakes:ent:{_kinp_local(match.group(1))}.{_kinp_local(match.group(2))}"


def _slice_pack(
    pack: dict[str, Any],
    *,
    limit: Any = None,
    cursor: Any = None,
    domains: list[str] | None = None,
    license_classes: list[str] | None = None,
) -> dict[str, Any]:
    page_size = _limit(limit)
    start = _offset(cursor)
    entities = _filtered_entities(pack["entities"], domains, license_classes)
    selected = entities[start : start + page_size]
    selected_ids = {
        entity.get("csid") for entity in selected if isinstance(entity, dict)
    }
    selected_subjects = {
        subject
        for entity in selected
        if isinstance(entity, dict)
        for subject in (_entity_claim_subject(entity.get("csid")),)
        if subject
    }
    assertions = [
        assertion
        for assertion in pack["assertions"]
        if isinstance(assertion, dict)
        and (
            assertion.get("subject") in selected_subjects
            or assertion.get("subject") in selected_ids
        )
    ]
    links = [
        link
        for link in pack["links"]
        if isinstance(link, dict)
        and (
            link.get("subject") in selected_subjects
            or link.get("subject") in selected_ids
        )
    ]
    next_offset = start + len(selected)
    response = dict(pack)
    response["entities"] = selected
    response["assertions"] = assertions
    response["links"] = links
    response["count"] = len(selected)
    response["slice"] = {
        "offset": start,
        "limit": page_size,
        "total": len(entities),
        "next_cursor": str(next_offset) if next_offset < len(entities) else None,
    }
    return response


def fetch_slice(
    *,
    port: str = "grounding-pack",
    limit: Any = None,
    cursor: Any = None,
    domains: list[str] | None = None,
    license_classes: list[str] | None = None,
) -> dict[str, Any]:
    """Return a bounded, deterministic slice of the published KGP snapshot."""
    if port != "grounding-pack":
        raise ValueError(f'unsupported knowledge port "{port}"')
    return _slice_pack(
        _read_pack(grounding_pack_path(), "snapshot"),
        limit=limit,
        cursor=cursor,
        domains=domains,
        license_classes=license_classes,
    )


def subscribe_delta(
    *,
    port: str = "grounding-pack",
    basis: Any = None,
    limit: Any = None,
    cursor: Any = None,
    domains: list[str] | None = None,
    license_classes: list[str] | None = None,
) -> dict[str, Any]:
    """Return the bounded KGP §6 delta for a subscriber's basis pack."""
    if port != "grounding-pack":
        raise ValueError(f'unsupported knowledge port "{port}"')
    pack = _read_pack(grounding_delta_path(), "delta")
    requested_basis = basis.strip() if isinstance(basis, str) else ""
    if requested_basis and requested_basis != pack["basis"]:
        raise ValueError(
            f'subscription basis "{requested_basis}" does not match '
            f'delta basis "{pack["basis"]}"'
        )
    return _slice_pack(
        pack,
        limit=limit,
        cursor=cursor,
        domains=domains,
        license_classes=license_classes,
    )
