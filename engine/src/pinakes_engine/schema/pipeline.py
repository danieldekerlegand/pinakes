"""Drive raw acquisition records through the whole normalization pipeline.

Acquisition (Tasklist 1) writes one ``.jsonl`` file of :class:`RawRecord`\\ s per
category; the rest of Tasklist 2 turns those into the canonical node/edge TSV
family (``docs/data-model.md``). This module is the single seam that runs every
stage in order so one command can go from raw rows to validated TSV:

#. **map + normalize** — :func:`~pinakes_engine.schema.mapper.map_records` mints
   each row's ``csid``, stamps its label, and cleans every value into its
   canonical column;
#. **anchor** (optional) — :func:`~pinakes_engine.schema.anchor.anchor_rows`
   attaches Getty ids where a local dump is supplied;
#. **reconcile** (optional) —
   :func:`~pinakes_engine.schema.reconcile.reconcile_rows` resolves names to
   Wikidata QIDs where a reconciler is supplied;
#. **dedup** — :func:`~pinakes_engine.schema.merge.merge_rows` collapses
   duplicate entities to one node each;
#. **edges** — :func:`~pinakes_engine.schema.categorize.categorize_rows` links
   every surviving node to its category and type;
#. **sort + write** — :func:`write_result` lays the rows out as
   ``nodes/<type>.tsv`` / ``edges/<type>.tsv`` in canonical, byte-stable order.

The optional anchor and reconcile stages are off unless their inputs are passed,
so the default run is fully offline and deterministic — the same raw file always
produces byte-identical TSV.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path

from pinakes_engine.acquire.categories import CategorySpec
from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.schema.anchor import GettyIndex, anchor_rows
from pinakes_engine.schema.categorize import categorize_rows
from pinakes_engine.schema.headers import (
    LEARNED_PROBABILITY_KEY,
    REASONING_SCOPE_KEY,
    EdgeSchema,
)
from pinakes_engine.schema.ids import IdError, normalize_type
from pinakes_engine.schema.license_gate import admit_records
from pinakes_engine.schema.mapper import (
    map_insimul_records,
    map_pinakes_records,
    map_records,
    node_schema,
)
from pinakes_engine.schema.merge import (
    DEFAULT_FUZZY_THRESHOLD,
    merge_rows,
    merged_csid_remap,
)
from pinakes_engine.schema.reconcile import WikidataReconciler, reconcile_rows
from pinakes_engine.schema.tsvio import Row, write_edge_rows, write_node_rows

#: Acquisition adapter whose records already ship the shared canonical shape, so
#: normalization takes the short pinakes path (map + dedup, no field-rename
#: or category/type synthesis) rather than the generic mapper.
PINAKES_EXPORT_ADAPTER = "pinakes-export"

#: Acquisition adapter whose records ship the canonical shape with **final**
#: world-scoped csids (minted by the adapter while reading the
#: ``CanonicalWorldExport``), so normalization takes the insimul path — map +
#: preserve csids verbatim, no dedup re-mint. See :func:`_normalize_insimul`.
INSIMUL_EXPORT_ADAPTER = "insimul"

#: ``source.params`` key a category uses to override the dedup fuzzy-name
#: threshold. ``1.0`` means "identical names only", which the exact-name pass
#: already covers, so it turns fuzzy entity resolution **off** for that category
#: — the setting an *attribute-fact* ingest wants (see
#: :func:`category_fuzzy_threshold`).
FUZZY_THRESHOLD_PARAM = "fuzzy_threshold"


class PipelineError(ValueError):
    """Raised when raw records cannot be read or laid out as TSV."""


@dataclass(frozen=True)
class NormalizationResult:
    """The canonical rows produced from one raw category file.

    Attributes:
        nodes: Entity rows plus the synthesized category/type nodes.
        edges: The ``MEMBER_OF_CATEGORY`` / ``INSTANCE_OF`` edge rows.
    """

    nodes: list[Row]
    edges: list[Row]


def read_raw_records(path: str | Path) -> list[RawRecord]:
    """Read a ``.jsonl`` file written by acquisition back into records.

    Each non-blank line is a ``{"fields": {...}, "provenance": {...}}`` object
    (the shape :func:`pinakes_engine.acquire.writer.record_to_jsonl` emits).

    Lines are split on ``\\n`` alone, never with :meth:`str.splitlines`: JSON
    Lines is newline-delimited by definition, and ``splitlines`` also breaks on
    U+2028 / U+2029 / U+0085 and the vertical-tab family — which are *legal*
    inside a JSON string and which ``json.dumps(ensure_ascii=False)`` therefore
    leaves raw. A single U+2028 in one source comment (Grambank v1.0 has one, in
    a Samoan example sentence) would otherwise truncate that record and fail the
    whole normalize stage. ``read_text`` opens in universal-newline mode, so
    ``\\r\\n`` has already become ``\\n`` by here.

    Raises:
        PipelineError: If the file is unreadable, a line is not JSON, or a
            record is missing its ``fields`` / ``provenance``.
    """
    path = Path(path)
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise PipelineError(f"cannot read raw records {path}: {exc}") from exc
    records: list[RawRecord] = []
    for lineno, raw in enumerate(text.split("\n"), start=1):
        line = raw.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as exc:
            raise PipelineError(f"{path}:{lineno}: invalid JSON: {exc}") from exc
        records.append(_record_from_obj(obj, path, lineno))
    return records


def _record_from_obj(obj: object, path: Path, lineno: int) -> RawRecord:
    """Rebuild one :class:`RawRecord` from a decoded JSON object."""
    if not isinstance(obj, dict):
        raise PipelineError(f"{path}:{lineno}: expected a JSON object")
    fields = obj.get("fields")
    prov = obj.get("provenance")
    if not isinstance(fields, dict) or not isinstance(prov, dict):
        raise PipelineError(
            f"{path}:{lineno}: record needs 'fields' and 'provenance' objects"
        )
    try:
        provenance = Provenance(
            source=prov["source"],
            source_url=prov["source_url"],
            source_query=prov["source_query"],
            retrieved_at=prov["retrieved_at"],
            confidence=prov["confidence"],
            license=prov.get("license"),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise PipelineError(f"{path}:{lineno}: bad provenance: {exc}") from exc
    return RawRecord(
        fields={str(k): str(v) for k, v in fields.items()}, provenance=provenance
    )


def category_fuzzy_threshold(
    category: CategorySpec, *, default: float = DEFAULT_FUZZY_THRESHOLD
) -> float:
    """The dedup fuzzy-name threshold *category* asks for (*default* when unset).

    Most categories acquire **entities**, where two rows with near-identical
    names usually are one thing, so the default 0.85 floor is right. An
    *attribute-fact* category (WALS/Grambank typology, PHOIBLE segments, Lexibank
    forms) acquires **facts about** a language instead: two facts are never the
    same thing however alike their labels read, and a systematic fact-naming
    scheme makes them read very alike indeed. Such a category sets
    ``source.params.fuzzy_threshold: "1.0"`` — identical names only, which the
    exact-name pass already handles — so no fuzzy pass runs and no fact is
    collapsed into another.

    Raises:
        PipelineError: If the value is not a number in ``[0, 1]``.
    """
    raw = category.source.params.get(FUZZY_THRESHOLD_PARAM)
    if raw is None or not str(raw).strip():
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError) as exc:
        raise PipelineError(
            f"category {category.id!r}: source.params.{FUZZY_THRESHOLD_PARAM} "
            f"must be a number between 0 and 1, got {raw!r}"
        ) from exc
    if not 0.0 <= value <= 1.0:
        raise PipelineError(
            f"category {category.id!r}: source.params.{FUZZY_THRESHOLD_PARAM} "
            f"must be between 0 and 1, got {value}"
        )
    return value


def normalize_records(
    records: Iterable[RawRecord],
    category: CategorySpec,
    *,
    reconciler: WikidataReconciler | None = None,
    getty_index: GettyIndex | None = None,
    fuzzy_threshold: float | None = None,
) -> NormalizationResult:
    """Run *records* through map → anchor → reconcile → dedup → edges.

    Anchoring runs only when *getty_index* is given and reconciliation only when
    *reconciler* is given; otherwise the run is offline and deterministic. The
    returned rows are unsorted — :func:`write_result` imposes the canonical
    order on write.

    *fuzzy_threshold* defaults to whatever the category declares
    (:func:`category_fuzzy_threshold`), so a fact ingest can turn fuzzy entity
    resolution off in its own spec rather than at every call site; passing a
    value here overrides the spec.

    A pinakes export category (``source.params.adapter ==
    ``pinakes-export``) takes a shorter path: its records already ship the
    canonical shape (their own ``:LABEL`` / ``csid`` / ``:TYPE``), so they are
    mapped via :func:`~pinakes_engine.schema.mapper.map_pinakes_records`,
    split into nodes and edges, and the nodes are deduped — no field rename,
    anchoring, reconciliation, or category/type synthesis.
    """
    if fuzzy_threshold is None:
        fuzzy_threshold = category_fuzzy_threshold(category)
    # Licence admission precedes mapping, deduplication, linking, and write-back.
    # Insimul is the deliberate exception: its proprietary unknown licence remains
    # in a contained synthetic partition and is blocked by the publication gate.
    materialized = admit_records(
        records, allow_unknown=_is_insimul_export(category)
    )
    if _is_insimul_export(category):
        return _normalize_insimul(materialized)
    if _is_pinakes_export(category):
        return _normalize_pinakes(materialized, fuzzy_threshold=fuzzy_threshold)

    rows = map_records(materialized, category)  # map + normalize
    if getty_index is not None:
        anchor_rows(rows, getty_index)
    if reconciler is not None:
        reconcile_rows(rows, reconciler)
    merged = merge_rows(rows, fuzzy_threshold=fuzzy_threshold)  # dedup
    categorization = categorize_rows(merged, category)  # edges + structural nodes
    return NormalizationResult(
        nodes=[*merged, *categorization.nodes], edges=categorization.edges
    )


def _is_pinakes_export(category: CategorySpec) -> bool:
    """Whether *category* is ingested through the pinakes export adapter."""
    return category.source.params.get("adapter") == PINAKES_EXPORT_ADAPTER


def _is_insimul_export(category: CategorySpec) -> bool:
    """Whether *category* is ingested through the insimul world-export adapter."""
    return category.source.params.get("adapter") == INSIMUL_EXPORT_ADAPTER


def _normalize_insimul(records: Iterable[RawRecord]) -> NormalizationResult:
    """Normalize Insimul world-export records (canonical shape, **final** csids).

    Records are mapped via
    :func:`~pinakes_engine.schema.mapper.map_insimul_records` — which preserves
    each shipped ``csid`` / endpoint verbatim — then split into node rows
    (carrying a ``:LABEL``) and edge rows (carrying a ``:TYPE``). The csids were
    minted world-scoped and deterministically by
    :mod:`pinakes_engine.acquire.insimul` while reading the artifact, so no dedup /
    re-mint runs: re-ingesting the same world export produces byte-identical rows
    (idempotent, 0 changes) and every edge endpoint resolves against a node of the
    same run. A generated world is a *closed* KB — there is nothing outside it for
    an entity to reconcile to — so the generic map/anchor/reconcile path would
    have nothing to add and could only fork identities.
    """
    rows = map_insimul_records(records)
    node_rows = [row for row in rows if ":LABEL" in row]
    edge_rows = [row for row in rows if ":TYPE" in row]
    return NormalizationResult(nodes=node_rows, edges=edge_rows)


def _normalize_pinakes(
    records: Iterable[RawRecord], *, fuzzy_threshold: float
) -> NormalizationResult:
    """Normalize pinakes export records (already canonically shaped).

    Records are mapped via
    :func:`~pinakes_engine.schema.mapper.map_pinakes_records` — which re-mints
    each ``csid`` deterministically (QID- then ``pinakes_id``-anchored) so a
    re-run is idempotent — then split into node rows (carrying a ``:LABEL``) and
    edge rows (carrying a ``:TYPE``). Node rows are deduped, and each edge is
    redirected onto the surviving csid of any endpoint the dedup collapsed
    (:func:`_redirect_edges`) so no edge is left dangling.
    """
    rows = map_pinakes_records(records)
    node_rows = [row for row in rows if ":LABEL" in row]
    edge_rows = [row for row in rows if ":TYPE" in row]
    merged = merge_rows(node_rows, fuzzy_threshold=fuzzy_threshold)
    edges = _redirect_edges(edge_rows, merged)
    return NormalizationResult(nodes=merged, edges=edges)


def _redirect_edges(edges: Sequence[Row], nodes: Sequence[Row]) -> list[Row]:
    """Redirect pinakes edge endpoints onto merge survivors.

    Dedup (:func:`~pinakes_engine.schema.merge.merge_rows`) collapses duplicate
    pinakes nodes to one csid per real-world thing, but the export's edges
    were minted against the pre-dedup csids, so an endpoint that lost out to a
    merge would dangle and fail :mod:`~pinakes_engine.schema.validate` (breaking
    ``neo4j-admin import`` downstream). Each ``:START_ID`` / ``:END_ID`` is
    rewritten through the merge remap; an edge is dropped when — even after the
    redirect — an endpoint names no surviving node, or the redirect turns it into
    a self-loop (the two entities it joined are now one node, so it says nothing).
    """
    remap = merged_csid_remap(nodes)
    surviving = {
        csid for row in nodes if isinstance((csid := row.get("csid")), str) and csid
    }
    redirected: list[Row] = []
    for edge in edges:
        start = _redirect_endpoint(edge, ":START_ID", remap)
        end = _redirect_endpoint(edge, ":END_ID", remap)
        if start not in surviving or end not in surviving or start == end:
            continue
        redirected.append(edge)
    return redirected


def _redirect_endpoint(edge: Row, key: str, remap: dict[str, str]) -> str:
    """Rewrite *edge*'s *key* endpoint through *remap* in place; return its csid."""
    value = edge.get(key)
    if not isinstance(value, str):
        return ""
    mapped = remap.get(value, value)
    if mapped != value:
        edge[key] = mapped
    return mapped


def write_result(
    result: NormalizationResult, out_dir: str | Path
) -> tuple[list[Path], list[Path]]:
    """Write *result* as ``nodes/<type>.tsv`` / ``edges/<type>.tsv`` under *out_dir*.

    Node rows are grouped into one file per primary ``:LABEL`` and edge rows into
    one file per ``:TYPE`` (each filename a slug of that type), then written in
    the schema's canonical column and row order so the output is byte-stable.
    Returns the node and edge file paths written, each sorted by path.

    Each edge file's header is chosen by :func:`edge_schema_for` over the rows
    actually going into it, so a file with no learned-inference values is
    byte-identical to its pre-v1.4 self and one carrying them keeps them.
    """
    out_dir = Path(out_dir)
    schema = node_schema()

    node_files: list[Path] = []
    for type_name, rows in _group(result.nodes, _primary_label).items():
        path = out_dir / "nodes" / f"{_slug(type_name)}.tsv"
        write_node_rows(path, schema, rows)
        node_files.append(path)

    edge_files: list[Path] = []
    for type_name, rows in _group(result.edges, _edge_type).items():
        path = out_dir / "edges" / f"{_slug(type_name)}.tsv"
        write_edge_rows(path, edge_schema_for(rows), rows)
        edge_files.append(path)

    return sorted(node_files), sorted(edge_files)


def edge_schema_for(rows: Iterable[Row]) -> EdgeSchema:
    """The narrowest edge header that writes *rows* without losing a cell.

    The canonical header unless some row carries the optional learned-inference
    extension (canonical schema v1.4, ``docs/reference/canonical-schema.md``
    §4.5), in which case the extended one. :func:`write_rows` writes only the
    columns its schema names, so a learned probability arriving on a row would
    otherwise be dropped *silently* — the failure mode that makes an extension
    column worse than no column at all.

    Widening only when a value is present keeps every existing output
    byte-identical: no corpus edge carries these cells today, so no committed
    golden moves.
    """
    rows = list(rows)
    if any(
        row.get(LEARNED_PROBABILITY_KEY) or row.get(REASONING_SCOPE_KEY)
        for row in rows
    ):
        return EdgeSchema.canonical_with_inference()
    return EdgeSchema.canonical()


def _group(rows: Iterable[Row], key: Callable[[Row], str]) -> dict[str, list[Row]]:
    """Bucket *rows* by *key*, raising on any row *key* cannot classify."""
    grouped: dict[str, list[Row]] = {}
    for row in rows:
        grouped.setdefault(key(row), []).append(row)
    return grouped


def _primary_label(row: Row) -> str:
    """The row's first ``:LABEL`` (its type), as the node-file name source."""
    labels = row.get(":LABEL")
    if isinstance(labels, list):
        for label in labels:
            if label.strip():
                return label.strip()
    raise PipelineError("node row has no primary :LABEL to file it under")


def _edge_type(row: Row) -> str:
    """The edge's ``:TYPE``, as the edge-file name source."""
    value = row.get(":TYPE")
    if isinstance(value, str) and value.strip():
        return value.strip()
    raise PipelineError("edge row has no :TYPE to file it under")


def _slug(type_name: str) -> str:
    """Slugify *type_name* into a filesystem-safe TSV file stem."""
    try:
        return normalize_type(type_name)
    except IdError as exc:
        raise PipelineError(f"cannot derive a file name from {type_name!r}") from exc
