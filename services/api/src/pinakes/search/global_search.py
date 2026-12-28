"""Federated, faceted global search — `server/services/global-search.ts`, ported.

`GET /api/search` merges two result sets: every record of the lexicons, from
a full-text index (:mod:`pinakes.search.index`), and the shared graph's own
full-text hits. The merge, the dedup and the facet arithmetic are all here; the
router is an adapter.

**What changed in the port, and it is the story's point.** The graph half used to
be an HTTP call to the engine sidecar (`server/services/engine-client.ts`
``search``). It is now :func:`pinakes.engine.corpus.search` — the same corpus,
the same payload, loaded into this process. The degradation contract is
unchanged and load-bearing: a graph that is unavailable, disabled or malformed is
**swallowed**, and the user still gets the local results. A search box that
errors because a background store is down is worse than one that quietly returns
less.

Four rules that are contract rather than implementation:

* **Facets are computed over the full, unfiltered match set**, before filtering
  and before the 50-result cap, so the chip counts stay stable while a filter is
  active. ``totalCount`` is the *filtered* count. The two disagree on purpose.
* **Dedup is by csid alias, and local wins.** Each local hit is resolved through
  :mod:`pinakes.search.graph_resolver`; a graph hit sharing that csid is dropped,
  because the local record carries an in-app navigable link and the graph one
  does not.
* **A local hit is `curated` by definition** — it came out of the human-curated
  lexicons. A graph-only hit is classified coarsely from the payload, which
  carries no `source_url`: QID-anchored is `auto-admitted`, else `quarantine`.
* **Relevance is not comparable across halves and is compared anyway.** A local
  hit keeps its ``[0, 1]`` token score; a graph hit that matched an authoritative
  field ranks ``1.0`` and a name match ranks by the same scorer with a ``0.4``
  floor. That floor is what stops a real graph hit falling off the end.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path
from typing import Any
from urllib.parse import quote

from pinakes.lexicons.record import KINDS, Records
from pinakes.lexicons.record import records as load_records
from pinakes.search.graph_resolver import EntityRef, Resolver, graph_resolver
from pinakes.search.index import name_score, search_index
from pinakes.search.spans import span

Record = dict[str, Any]

#: How many graph hits to request per federated query.
GRAPH_SEARCH_LIMIT = 25

#: The cap on a merged result page. Facets still describe the whole match set.
RESULT_LIMIT = 50

#: Floor for a graph *name* match, so a real hit is never scored out of the page.
GRAPH_NAME_FLOOR = 0.4


# ── Faceting (pure) ──────────────────────────────────────────────────────────


def _facet_sort_key(bucket: dict[str, Any]) -> tuple[int, str]:
    """Count descending, then value ascending — deterministic either way."""
    return (-int(bucket["count"]), str(bucket["value"]))


def _count_by(
    items: Sequence[Record], key: Callable[[Record], str | None]
) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    for item in items:
        value = key(item)
        if not value:  # skips absent *and* empty-string values, as `!value` did
            continue
        counts[value] = counts.get(value, 0) + 1
    return sorted(
        ({"value": value, "count": count} for value, count in counts.items()),
        key=_facet_sort_key,
    )


def empty_facets() -> dict[str, Any]:
    """An empty facet set (blank query / no results)."""
    return {"entityType": [], "source": []}


def compute_facets(results: Sequence[Record]) -> dict[str, Any]:
    """`entityType` + `source` facet counts over a result set. Pure."""
    return {
        "entityType": _count_by(results, lambda result: result.get("entityType")),
        "source": _count_by(results, lambda result: result.get("source")),
    }


def combine_facets(left: dict[str, Any], right: dict[str, Any]) -> dict[str, Any]:
    """Merge two facet sets by summing counts per value. Pure."""

    def merge(
        first: Sequence[dict[str, Any]], second: Sequence[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        counts: dict[str, int] = {}
        for bucket in [*first, *second]:
            value = str(bucket["value"])
            counts[value] = counts.get(value, 0) + int(bucket["count"])
        return sorted(
            ({"value": value, "count": count} for value, count in counts.items()),
            key=_facet_sort_key,
        )

    return {
        "entityType": merge(left["entityType"], right["entityType"]),
        "source": merge(left["source"], right["source"]),
    }


def matches_filters(result: Record, filters: dict[str, Any]) -> bool:
    """Does a result pass the facet filters? Empty dimensions match all. Pure."""
    entity_types = filters.get("entityTypes")
    if entity_types and result.get("entityType") not in entity_types:
        return False
    sources = filters.get("sources")
    if sources and result.get("source") not in sources:
        return False
    return True


def apply_facet_filters(
    results: Sequence[Record], filters: dict[str, Any]
) -> list[Record]:
    """Keep only results passing the filters (a no-op when none is set). Pure."""
    if not filters.get("entityTypes") and not filters.get("sources"):
        return list(results)
    return [result for result in results if matches_filters(result, filters)]


def parse_search_filters(
    types: str | None = None, sources: str | None = None
) -> dict[str, Any]:
    """``?types=a,b&sources=local,graph`` → the filter object. Pure.

    Unknown source values are dropped and blanks ignored; an empty dimension is
    *absent* from the result rather than an empty list, because the object is
    echoed back to the client and ``JSON.stringify`` omitted the unset key.
    """

    def split_csv(raw: str | None) -> list[str]:
        if not isinstance(raw, str):
            return []
        return [item.strip() for item in raw.split(",") if item.strip()]

    filters: dict[str, Any] = {}
    entity_types = split_csv(types)
    if entity_types:
        filters["entityTypes"] = entity_types
    wanted = [item for item in split_csv(sources) if item in {"local", "graph"}]
    if wanted:
        filters["sources"] = wanted
    return filters


# ── The local corpus half ────────────────────────────────────────────────────


def local_search(
    query: str, lexicons: Path, filters: dict[str, Any] | None = None
) -> dict[str, Any]:
    """The local search, over :mod:`pinakes.search.index`.

    A blank query short-circuits to an empty response *with* empty facets.
    """
    filters = filters or {}
    trimmed = query.strip()
    known = load_records(lexicons)
    hits = [
        {
            "entityType": document.entity_type,
            "id": document.id,
            "displayName": document.names[0],
            "description": document.description,
            "timePeriod": span(**known.years(document.entity_type, document.id))
            if document.entity_type in KINDS
            else None,
            "linkPath": document.link,
            "relevance": relevance,
            "source": "local",
            "tier": "curated",
        }
        for document, relevance in (
            search_index(lexicons).search(trimmed) if trimmed else ()
        )
    ]
    # Facets cover the FULL match set, before filtering and before the cap.
    filtered = apply_facet_filters(hits, filters)
    return {
        "results": filtered[:RESULT_LIMIT],
        "query": trimmed,
        "totalCount": len(filtered),
        "facets": compute_facets(hits) if hits else empty_facets(),
        "filters": filters,
    }


# ── The shared-graph half ────────────────────────────────────────────────────


def graph_hit_tier(hit: Record) -> str:
    """Coarse trust tier for a **graph-only** hit.

    The search payload carries `csid`/`name`/`label`/`qid`/`field` and no
    `source_url`, which an exact node classification needs — so a QID-anchored
    hit is `auto-admitted` (globally identified, already admitted to the shared
    graph) and a QID-less one `quarantine`. The detail panel refines this from
    the node's full provenance. Local hits never use it; they are `curated`.
    """
    qid = hit.get("qid")
    return "auto-admitted" if isinstance(qid, str) and qid.strip() else "quarantine"


def label_to_entity_type(label: str) -> str:
    """A graph ``:LABEL`` → the app's hyphenated `entityType` convention."""
    return re.sub(r"[\s_]+", "-", label.strip().lower())


def merge_graph_results(
    local_results: Sequence[Record],
    graph_hits: Iterable[Record],
    resolver: Resolver,
    query: str,
    filters: dict[str, Any] | None = None,
    records: Records | None = None,
    found: Iterable[tuple[str, str]] = (),
) -> tuple[list[Record], int, dict[str, Any]]:
    """Merge shared-graph hits into an already-computed local result set.

    Returns ``(results, graph_count, graph_facets)``. Pure and deterministic
    given a resolver.

    With *records*, a hit is shown as the record it stands for, which has a page: one
    already *found* locally is not repeated, and one with no record is left out.
    """
    filters = filters or {}

    local_csids: set[str] = set()
    stamped_local: list[Record] = []
    for result in local_results:
        resolved = resolver.resolve(
            EntityRef(
                type=str(result.get("entityType", "")),
                id=str(result.get("id", "")),
                name=str(result.get("displayName", "")),
            )
        )
        merged: Record = {**result, "tier": result.get("tier") or "curated"}
        if resolved is not None:
            local_csids.add(resolved.csid)
            merged["csid"] = resolved.csid
        stamped_local.append(merged)

    seen: set[str] = set()
    listed = set(found) | {(str(r["entityType"]), str(r["id"])) for r in local_results}
    graph_results: list[Record] = []
    for hit in graph_hits:
        csid = str(hit.get("csid", ""))
        if csid in local_csids:  # present in both → deduped, local wins
            continue
        if csid in seen:  # duplicate within the payload
            continue
        seen.add(csid)

        exact = hit.get("field") in {"csid", "wikidata_qid"}
        relevance = (
            1.0
            if exact
            else max(name_score(query, str(hit.get("name") or "")), GRAPH_NAME_FLOOR)
        )
        if records is not None:
            record = records.of_csid(csid)
            if record is None:
                continue
            record = (record[0], records.first(*record))
            if record in listed:
                continue
            listed.add(record)
            domain, identifier = record
            name = records.name(domain, identifier)
            # The graph also finds the query inside an id: every dish of
            # "japanese-…" is no better an answer than one that mentions the word
            ids = (csid, identifier, str(hit.get("qid") or ""))
            meant = query.strip().lower() in {each.lower() for each in ids}
            relevance = 1.0 if meant else name_score(query, name)
            if not relevance:
                # "sushi" is in the middle of "Tsushima", "Q220" begins "Q2201"
                continue
            graph_results.append(
                {
                    "entityType": domain,
                    "id": identifier,
                    "displayName": name,
                    "description": "",
                    "timePeriod": span(**records.years(domain, identifier)),
                    "linkPath": f"/entity/{domain}/{quote(identifier, safe='')}",
                    "relevance": relevance,
                    "source": "graph",
                    "csid": csid,
                    "tier": "curated",
                }
            )
            continue
        qid = hit.get("qid")
        matched_field = hit.get("field")
        graph_results.append(
            {
                "entityType": label_to_entity_type(str(hit.get("label") or "")),
                "id": csid,
                "displayName": hit.get("name"),
                "description": hit.get("label"),
                "linkPath": hit.get("graph") or "",
                "relevance": relevance,
                "source": "graph",
                "csid": csid,
                "confidence": 1.0 if exact else relevance,
                "tier": graph_hit_tier(hit),
                # `qid`/`matchField` are `|| undefined`, so a blank one is an
                # absent key rather than an empty string; `graphLink` is not —
                # a null there means "the sidecar could not resolve a view".
                "provenance": {
                    key: value
                    for key, value in (
                        ("source", "pinakes-engine graph"),
                        ("qid", qid or None),
                        ("matchField", matched_field or None),
                    )
                    if value is not None
                }
                | {"graphLink": hit.get("graph")},
            }
        )

    # Facets cover the full (deduped, unfiltered) graph contribution so the UI
    # can still offer graph-only facets while a filter is active; the merged
    # results themselves are filtered.
    facets = compute_facets(graph_results)
    filtered_graph = apply_facet_filters(graph_results, filters)
    merged_results = sorted(
        [*stamped_local, *filtered_graph],
        key=lambda result: result["relevance"],
        reverse=True,
    )
    return merged_results[:RESULT_LIMIT], len(filtered_graph), facets


# ── Federation ───────────────────────────────────────────────────────────────


def _engine_search(query: str, limit: int) -> dict[str, Any]:
    """The in-process engine search. Imported lazily — see :func:`federated_search`."""
    from pinakes.engine import corpus

    return corpus.search(query, limit)


def federated_search(
    query: str,
    lexicons: Path,
    filters: dict[str, Any] | None = None,
    *,
    local: Callable[[str, Path, dict[str, Any]], dict[str, Any]] | None = None,
    graph: Callable[[str, int], dict[str, Any]] | None = None,
    resolver: Resolver | None = None,
) -> dict[str, Any]:
    """Local corpus results merged with shared-graph hits.

    Degrades to **local-only** whenever the graph is unavailable, disabled or
    answers something unusable — the failure is swallowed and never surfaced, so
    a search still returns the curated corpus. That is why the ``except`` is
    bare: the TypeScript's ``catch {}`` covered a fetch failure, a non-200, a zod
    rejection and a malformed body alike, and narrowing it here would turn one of
    those into a 500 on a route that used to answer.
    """
    filters = filters or {}
    run_local = local or local_search
    graph_search = graph or _engine_search

    trimmed = query.strip()
    local_response = run_local(trimmed, lexicons, filters)
    if not trimmed:
        return local_response

    try:
        graph_hits = graph_search(trimmed, GRAPH_SEARCH_LIMIT)["results"]
    except Exception:  # noqa: BLE001 - the TypeScript's bare `catch`, deliberately
        return local_response

    results, graph_count, graph_facets = merge_graph_results(
        local_response["results"],
        graph_hits,
        resolver if resolver is not None else graph_resolver(lexicons),
        trimmed,
        filters,
        load_records(lexicons),
        (
            (document.entity_type, document.id)
            for document, _ in search_index(lexicons).search(trimmed)
        )
        if local is None
        else (),
    )
    return {
        "results": results,
        "query": trimmed,
        "totalCount": local_response["totalCount"] + graph_count,
        "facets": combine_facets(
            local_response.get("facets") or empty_facets(), graph_facets
        ),
        "filters": filters,
    }


__all__ = [
    "GRAPH_NAME_FLOOR",
    "GRAPH_SEARCH_LIMIT",
    "RESULT_LIMIT",
    "apply_facet_filters",
    "combine_facets",
    "compute_facets",
    "empty_facets",
    "federated_search",
    "graph_hit_tier",
    "label_to_entity_type",
    "local_search",
    "matches_filters",
    "merge_graph_results",
    "parse_search_filters",
]
