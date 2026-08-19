"""The Bridge-2 return leg's authorized vocabulary, resolved in-repo.

The consumer side of the Insimul bridge may not decide for itself which canonical
types a generated world is allowed to land as. That is a *contract* question, and
its answer already lives in two documents this repo holds:

* ``contracts/bridge-insimul.json`` — pinakes's own bridge mapping. Its
  ``direction: "return"`` rows name the canonical node/edge types that cross back,
  and each row names the registry entry that authorizes the crossing.
* ``contracts/predicate-mapping.json`` — the **vendored koine registry mirror**.
  A bridge row is only as good as the registry entry it cites; a row citing an
  entry the mirror does not declare is a mapping that has drifted off the shared
  vocabulary, not a licence to coin one locally.

So this module reads both, joins them, and hands back the *only* vocabulary the
ingest may admit. A ``:LABEL`` or a ``:TYPE`` outside it is an
:class:`UnauthorizedByBridgeError` naming the token and the authorized set — a
named rejection, never a silently coined type. Both documents resolve through
:mod:`pinakes_contracts` (never a ``parents[n]`` walk), and every canonical type a
row names must exist in ``contracts/canonical-schema.json`` — the mapping cannot
point at a vocabulary pinakes does not actually have.

This module deliberately imports nothing from
:mod:`pinakes_engine.acquire.insimul`: it answers what the contract permits, the
adapter decides what to do about it.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from pinakes_contracts import canonical_schema, load_document, predicate_mapping

#: The bridge-mapping document, read through :mod:`pinakes_contracts`.
BRIDGE_DOCUMENT = "bridge-insimul.json"

#: The mapping direction the ingest adapter implements (worlds coming *back*).
RETURN_DIRECTION = "return"

#: The registry project whose entries authorize this bridge's crossings.
REGISTRY_PROJECT = "insimul"


class BridgeMappingError(RuntimeError):
    """Raised when the bridge mapping itself is unusable.

    A structural fault in the *contract* — a row citing a registry entry the
    vendored mirror does not declare, or naming a canonical type the schema does
    not declare. Distinct from :class:`UnauthorizedByBridgeError`, which is about
    an incoming *row*: this one means the documents disagree with each other and
    no ingest decision can be trusted until they are reconciled.
    """


class UnauthorizedByBridgeError(RuntimeError):
    """Raised when an incoming row names a type the bridge does not authorize.

    Attributes:
        kind: ``"node"`` or ``"edge"`` — which half the token belongs to.
        token: The offending ``:LABEL`` / ``:TYPE`` cell.
    """

    def __init__(self, kind: str, token: str, authorized: tuple[str, ...]) -> None:
        self.kind = kind
        self.token = token
        self.authorized = authorized
        super().__init__(
            f"{kind} {token!r} is not authorized by the Bridge-2 return leg of "
            f"contracts/{BRIDGE_DOCUMENT}; authorized: "
            f"{', '.join(authorized) or '(none)'}. Add the row there (and upstream "
            f"its registry entry to koine) rather than coining the type here"
        )


@dataclass(frozen=True)
class ReturnLegAuthority:
    """The canonical vocabulary the return leg authorizes, both halves.

    Attributes:
        node_types_by_label: ``:LABEL`` → canonical node-type name.
        edge_types_by_token: ``:TYPE`` → canonical edge-type name.
        registry_entries: The registry entry ids the return rows cite, sorted.
        registry_version: The vendored mirror's ``registryVersion``.
    """

    node_types_by_label: Mapping[str, str]
    edge_types_by_token: Mapping[str, str]
    registry_entries: tuple[int, ...]
    registry_version: str

    @property
    def labels(self) -> tuple[str, ...]:
        """Every authorized node ``:LABEL``, sorted."""
        return tuple(sorted(self.node_types_by_label))

    @property
    def tokens(self) -> tuple[str, ...]:
        """Every authorized edge ``:TYPE``, sorted."""
        return tuple(sorted(self.edge_types_by_token))

    def node_type_for_label(self, label: str) -> str:
        """The canonical node type *label* crosses as.

        Raises:
            UnauthorizedByBridgeError: If the mapping declares no such label.
        """
        node_type = self.node_types_by_label.get(label)
        if node_type is None:
            raise UnauthorizedByBridgeError("node :LABEL", label, self.labels)
        return node_type

    def edge_type_for_token(self, token: str) -> str:
        """The canonical edge type *token* crosses as.

        Raises:
            UnauthorizedByBridgeError: If the mapping declares no such ``:TYPE``.
        """
        edge_type = self.edge_types_by_token.get(token)
        if edge_type is None:
            raise UnauthorizedByBridgeError("edge :TYPE", token, self.tokens)
        return edge_type


@lru_cache(maxsize=1)
def return_leg_authority() -> ReturnLegAuthority:
    """The return leg's authorized vocabulary (parsed once, then cached).

    Raises:
        BridgeMappingError: If the mapping and the vendored registry / canonical
            schema disagree.
    """
    rows = _return_rows()
    registry_ids = _registry_entry_ids()
    node_types_by_label: dict[str, str] = {}
    edge_types_by_token: dict[str, str] = {}
    cited: set[int] = set()

    for index, row in enumerate(rows):
        entry = row.get("registryEntry")
        if not isinstance(entry, int) or entry not in registry_ids:
            raise BridgeMappingError(
                f"{BRIDGE_DOCUMENT} return row {index} cites registryEntry "
                f"{entry!r}, which contracts/predicate-mapping.json does not "
                f"declare for project {REGISTRY_PROJECT!r}; re-vendor the mirror "
                "or upstream the entry to koine"
            )
        cited.add(entry)
        kind = row.get("canonicalKind")
        names = row.get("canonicalTypes")
        if not isinstance(names, list):
            raise BridgeMappingError(
                f"{BRIDGE_DOCUMENT} return row {index} has no 'canonicalTypes' list"
            )
        for name in names:
            if kind == "node":
                _authorize_node(str(name), index, node_types_by_label)
            elif kind == "edge":
                _authorize_edge(str(name), index, edge_types_by_token)
            else:
                # `canonicalKind: "rule"` has no node/edge type by construction —
                # a world's Prolog rules ride the rules registry, not the graph.
                continue

    return ReturnLegAuthority(
        node_types_by_label=dict(sorted(node_types_by_label.items())),
        edge_types_by_token=dict(sorted(edge_types_by_token.items())),
        registry_entries=tuple(sorted(cited)),
        registry_version=predicate_mapping.REGISTRY_VERSION,
    )


def _authorize_node(name: str, index: int, into: dict[str, str]) -> None:
    """Record the ``:LABEL`` canonical node type *name* renders as."""
    if canonical_schema.node_type_by_name(name) is None:
        raise BridgeMappingError(
            f"{BRIDGE_DOCUMENT} return row {index} names canonical node type "
            f"{name!r}, which contracts/canonical-schema.json does not declare"
        )
    into[canonical_schema.LABEL_BY_NODE_TYPE[name]] = name


def _authorize_edge(name: str, index: int, into: dict[str, str]) -> None:
    """Record the ``:TYPE`` token canonical edge type *name* renders as."""
    if canonical_schema.edge_type_by_name(name) is None:
        raise BridgeMappingError(
            f"{BRIDGE_DOCUMENT} return row {index} names canonical edge type "
            f"{name!r}, which contracts/canonical-schema.json does not declare"
        )
    into[canonical_schema.TOKEN_BY_EDGE_TYPE[name]] = name


def _return_rows() -> list[dict[str, Any]]:
    """Every ``direction: "return"`` row of the bridge mapping, in order."""
    document = load_document(BRIDGE_DOCUMENT)
    rows = document.get("rows")
    if not isinstance(rows, list):
        raise BridgeMappingError(f"{BRIDGE_DOCUMENT} has no 'rows' list")
    return [
        row
        for row in rows
        if isinstance(row, dict) and row.get("direction") == RETURN_DIRECTION
    ]


def _registry_entry_ids() -> frozenset[int]:
    """The entry ids the vendored registry mirror declares for this project."""
    projects = predicate_mapping.document().get("projects")
    project = projects.get(REGISTRY_PROJECT) if isinstance(projects, dict) else None
    relations = project.get("relations") if isinstance(project, dict) else None
    if not isinstance(relations, list):
        raise BridgeMappingError(
            "contracts/predicate-mapping.json declares no "
            f"projects.{REGISTRY_PROJECT}.relations list"
        )
    return frozenset(
        entry["id"]
        for entry in relations
        if isinstance(entry, dict) and isinstance(entry.get("id"), int)
    )


__all__ = [
    "BRIDGE_DOCUMENT",
    "REGISTRY_PROJECT",
    "RETURN_DIRECTION",
    "BridgeMappingError",
    "ReturnLegAuthority",
    "UnauthorizedByBridgeError",
    "return_leg_authority",
]
