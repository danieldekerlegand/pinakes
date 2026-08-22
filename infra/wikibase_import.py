"""Resumable, idempotent reconciliation primitives for the full Wikibase import.

The API writer is intentionally kept separate from the plan.  A plan is a deterministic
projection of canonical rows and the persisted import state, so it can be tested without
MediaWiki and used by an API adapter (or inspected before a live run).

Removal policy: entities are retained and their statements are marked ``deprecated``.
This preserves the csid for audit and makes a removed source row reversible; the next
run can restore it if it reappears.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping


@dataclass(frozen=True)
class ImportStatement:
    """A canonical statement identified by its property and value."""

    property: str
    value: str
    references: tuple[tuple[str, str], ...] = ()
    rank: str = "normal"

    @property
    def key(self) -> str:
        return json.dumps(
            [self.property, self.value, self.references],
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
) -> tuple[tuple[str, str, tuple[tuple[str, str], ...], str], ...]:
    return tuple(
        sorted((s.property, s.value, s.references, s.rank) for s in entity.statements)
    )


def plan_import(
    desired: Iterable[ImportEntity],
    current: Mapping[str, ImportEntity],
) -> ImportPlan:
    """Compute the exact edit delta.

    Existing entities are matched by csid, never by the deployment-local Q-id.  An
    unchanged entity is omitted entirely, which is the property that prevents revision
    churn and duplicate statements on a second run.  Rows absent from the new corpus
    receive deprecated ranks rather than being deleted.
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
                ImportStatement(s.property, s.value, s.references, "deprecated")
                for s in previous.statements
                if s.rank != "deprecated"
            ),
        )
        if deprecated.statements:
            deprecations.append(deprecated)

    return ImportPlan(tuple(creates), tuple(updates), tuple(deprecations))


def state_digest(entities: Mapping[str, ImportEntity]) -> str:
    """Return a stable corpus-state digest for checkpoint validation."""

    payload = [
        {
            "csid": csid,
            "statements": [
                {
                    "property": statement.property,
                    "value": statement.value,
                    "references": list(statement.references),
                    "rank": statement.rank,
                }
                for statement in sorted(
                    entities[csid].statements, key=lambda item: item.key
                )
            ],
        }
        for csid in sorted(entities)
    ]
    return hashlib.sha256(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    ).hexdigest()


def save_checkpoint(path: Path, corpus_digest: str, completed: Iterable[str]) -> None:
    """Atomically persist completed csids so interruption resumes from the last edit."""

    payload = {
        "version": 1,
        "corpus_digest": corpus_digest,
        "completed": sorted(set(completed)),
    }
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def load_checkpoint(path: Path, corpus_digest: str) -> set[str]:
    """Load a checkpoint, rejecting it when it belongs to a different corpus."""

    if not path.exists():
        return set()
    payload: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("version") != 1 or payload.get("corpus_digest") != corpus_digest:
        raise ValueError(
            f"checkpoint {path} belongs to a different corpus; refusing to resume"
        )
    return {str(csid) for csid in payload.get("completed", [])}


def resumable_plan(plan: ImportPlan, completed: set[str]) -> ImportPlan:
    """Remove edits already acknowledged by the checkpoint."""

    def pending(entities: tuple[ImportEntity, ...]) -> tuple[ImportEntity, ...]:
        return tuple(entity for entity in entities if entity.csid not in completed)

    return ImportPlan(
        pending(plan.creates), pending(plan.updates), pending(plan.deprecations)
    )


if __name__ == "__main__":
    raise SystemExit(
        "Use infra/wikibase-import.py for the live importer; this module is the tested plan core."
    )
