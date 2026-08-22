"""Resumable, idempotent reconciliation primitives for the full Wikibase import."""

from __future__ import annotations

import builtins
import hashlib
import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class ImportStatement:
    """A canonical statement identified by its property, value, and references."""

    property: str
    value: str
    references: tuple[tuple[str, str], ...] = ()
    rank: str = "normal"
    qualifiers: tuple[tuple[str, str], ...] = ()

    @builtins.property
    def key(self) -> str:
        return json.dumps(
            [self.property, self.value, self.references, self.qualifiers, self.rank],
            separators=(",", ":"),
            ensure_ascii=False,
        )


@dataclass(frozen=True)
class ImportEntity:
    csid: str
    statements: tuple[ImportStatement, ...]


@dataclass(frozen=True)
class ImportPlan:
    creates: tuple[ImportEntity, ...]
    updates: tuple[ImportEntity, ...]
    deprecations: tuple[ImportEntity, ...]

    @property
    def edits(self) -> int:
        return len(self.creates) + len(self.updates) + len(self.deprecations)

    @property
    def statement_changes(self) -> int:
        return sum(
            len(entity.statements)
            for entity in (*self.creates, *self.updates, *self.deprecations)
        )


def _canonical_entity(
    entity: ImportEntity,
) -> tuple[
    tuple[str, str, tuple[tuple[str, str], ...], str, tuple[tuple[str, str], ...]], ...
]:
    return tuple(
        sorted(
            (s.property, s.value, s.references, s.rank, s.qualifiers)
            for s in entity.statements
        )
    )


def plan_import(
    desired: Iterable[ImportEntity], current: Mapping[str, ImportEntity]
) -> ImportPlan:
    """Compute the exact csid-keyed edit delta.

    Unchanged entities are omitted, preventing duplicate statements and revision churn.
    Rows absent from the new corpus are retained with deprecated statement ranks.
    """

    wanted = {entity.csid: entity for entity in desired}
    creates: list[ImportEntity] = []
    updates: list[ImportEntity] = []
    deprecations: list[ImportEntity] = []
    for csid in sorted(wanted):
        entity = wanted[csid]
        previous = current.get(csid)
        if previous is None:
            creates.append(entity)
        elif _canonical_entity(previous) != _canonical_entity(entity):
            updates.append(entity)
    for csid in sorted(set(current) - set(wanted)):
        previous = current[csid]
        deprecated = ImportEntity(
            csid,
            tuple(
                ImportStatement(
                    s.property, s.value, s.references, "deprecated", s.qualifiers
                )
                for s in previous.statements
                if s.rank != "deprecated"
            ),
        )
        if deprecated.statements:
            deprecations.append(deprecated)
    return ImportPlan(tuple(creates), tuple(updates), tuple(deprecations))


def state_digest(entities: Mapping[str, ImportEntity]) -> str:
    """Return a stable digest used to prevent resuming against a changed corpus."""

    payload = [
        {
            "csid": csid,
            "statements": [
                {
                    "property": s.property,
                    "value": s.value,
                    "references": list(s.references),
                    "rank": s.rank,
                    "qualifiers": list(s.qualifiers),
                }
                for s in sorted(entities[csid].statements, key=lambda item: item.key)
            ],
        }
        for csid in sorted(entities)
    ]
    encoded = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    return hashlib.sha256(encoded).hexdigest()


def save_checkpoint(path: Path, corpus_digest: str, completed: Iterable[str]) -> None:
    """Atomically persist completed csids after each successful API edit."""

    payload = {
        "version": 1,
        "corpus_digest": corpus_digest,
        "completed": sorted(set(completed)),
    }
    temporary = path.with_suffix(path.suffix + ".tmp")
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def load_checkpoint(path: Path, corpus_digest: str) -> set[str]:
    """Load a checkpoint, rejecting one belonging to another corpus."""

    if not path.exists():
        return set()
    payload: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("version") != 1 or payload.get("corpus_digest") != corpus_digest:
        raise ValueError(
            f"checkpoint {path} belongs to a different corpus; refusing to resume"
        )
    return {str(csid) for csid in payload.get("completed", [])}


def resumable_plan(plan: ImportPlan, completed: set[str]) -> ImportPlan:
    """Filter edits already acknowledged by a checkpoint."""

    def pending(entities: tuple[ImportEntity, ...]) -> tuple[ImportEntity, ...]:
        return tuple(entity for entity in entities if entity.csid not in completed)

    return ImportPlan(
        pending(plan.creates), pending(plan.updates), pending(plan.deprecations)
    )
