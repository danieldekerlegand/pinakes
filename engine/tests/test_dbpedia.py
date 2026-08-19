"""Hermetic tests for the DBpedia influence adapter."""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import UTC, datetime
from pathlib import Path

import pytest

from pinakes_engine.acquire import (
    DBPEDIA_LICENSE,
    DBPEDIA_SPARQL_ENDPOINT,
    DBpediaSparqlAdapter,
    DBpediaSparqlError,
    HttpClient,
    HttpResponse,
    build_adapter,
    load_category,
)
from pinakes_engine.acquire.categories import CategorySpec, SourceSpec
from pinakes_engine.ontology import (
    Dimension,
    run_linkers,
    select_linkers,
    stitch_categories,
)
from pinakes_engine.schema.pipeline import NormalizationResult, normalize_records

_FIXTURE = Path(__file__).parent / "fixtures" / "sparql" / "dbpedia_influenced_by.json"
_CATEGORY = (
    Path(__file__).parent.parent
    / "inputs"
    / "categories"
    / "dbpedia-influenced-by.yml"
)
_FIXED_NOW = datetime(2026, 6, 16, 12, 0, 0, tzinfo=UTC)


class _FakeTransport:
    def __init__(self, body: str) -> None:
        self.body = body
        self.calls: list[tuple[str, str, dict[str, str]]] = []

    def request(
        self,
        method: str,
        url: str,
        *,
        params: Mapping[str, str] | None,
        headers: Mapping[str, str],
        timeout: float,
    ) -> HttpResponse:
        self.calls.append((method, url, dict(params or {})))
        return HttpResponse(url=url, status_code=200, text=self.body, headers={})


def _with_params(spec: CategorySpec, **overrides: str | None) -> CategorySpec:
    """A copy of *spec* with ``source.params`` overridden (the spec is frozen)."""
    params = dict(spec.source.params)
    for key, value in overrides.items():
        if value is None:
            params.pop(key, None)
        else:
            params[key] = value
    source = SourceSpec(type=spec.source.type, query=spec.source.query, params=params)
    return CategorySpec(
        id=spec.id,
        label=spec.label,
        description=spec.description,
        source=source,
        dimensions=spec.dimensions,
        links=spec.links,
    )


def _client(tmp_path: Path, transport: object) -> HttpClient:
    return HttpClient(
        cache_dir=tmp_path,
        min_interval=0.0,
        transport=transport,  # type: ignore[arg-type]
        sleep=lambda _: None,
    )


def test_dbpedia_fixture_lifts_influence_qids_and_license(tmp_path: Path) -> None:
    transport = _FakeTransport(_FIXTURE.read_text(encoding="utf-8"))
    adapter = DBpediaSparqlAdapter(
        _client(tmp_path, transport), now=lambda: _FIXED_NOW
    )
    spec = load_category(_CATEGORY)

    records = list(adapter.fetch(spec))

    assert len(records) == 3
    assert transport.calls[0][0:2] == ("GET", DBPEDIA_SPARQL_ENDPOINT)
    first = records[0]
    assert first.fields["wikidata_qid"] == "Q40477"
    assert first.fields["influenced_by_qid"] == "Q42880"
    assert first.provenance.source == "dbpedia"
    assert first.provenance.source_url.endswith("Impressionism")
    assert first.provenance.source_query == spec.source.query
    assert first.provenance.retrieved_at == _FIXED_NOW.isoformat()
    assert first.provenance.license == DBPEDIA_LICENSE


def test_dbpedia_influence_becomes_canonical_edge_with_share_alike_license(
    tmp_path: Path,
) -> None:
    transport = _FakeTransport(_FIXTURE.read_text(encoding="utf-8"))
    adapter = DBpediaSparqlAdapter(
        _client(tmp_path, transport), now=lambda: _FIXED_NOW
    )
    spec = load_category(_CATEGORY)
    normalized = normalize_records(list(adapter.fetch(spec)), spec)
    linked = run_linkers(
        normalized.nodes,
        normalized.edges,
        select_linkers([Dimension.GENETIC]),
    )

    influence_edges = [
        edge for edge in linked.edges if edge.get(":TYPE") == "INFLUENCED_BY"
    ]
    assert len(influence_edges) == 3
    assert all(edge.get("license") == DBPEDIA_LICENSE for edge in influence_edges)
    assert {
        (edge[":START_ID"], edge[":END_ID"])
        for edge in influence_edges
    } == {
        ("cs:culturalartifact:Q40477", "cs:culturalartifact:Q42880"),
        ("cs:culturalartifact:Q42880", "cs:culturalartifact:Q37063"),
        ("cs:culturalartifact:Q37063", "cs:culturalartifact:Q40477"),
    }


def test_duplicate_dbpedia_edge_merges_with_wikidata_provenance() -> None:
    edge = {
        ":START_ID": "cs:culturalartifact:Q40477",
        ":END_ID": "cs:culturalartifact:Q42880",
        ":TYPE": "INFLUENCED_BY",
    }
    wikidata = {
        **edge,
        "source": "wikidata",
        "source_url": "https://www.wikidata.org/wiki/Q40477",
        "retrieved_at": "2026-06-15T00:00:00+00:00",
        "confidence": "1.0",
    }
    dbpedia = {
        **edge,
        "source": "dbpedia",
        "source_url": "http://dbpedia.org/resource/Impressionism",
        "retrieved_at": "2026-06-16T12:00:00+00:00",
        "confidence": "0.8",
        "license": DBPEDIA_LICENSE,
    }

    result = stitch_categories(
        [
            NormalizationResult(nodes=[], edges=[wikidata]),
            NormalizationResult(nodes=[], edges=[dbpedia]),
        ]
    )

    assert len(result.edges) == 1
    merged = result.edges[0]
    assert merged["source"] == "wikidata;dbpedia"
    assert merged["source_url"] == (
        "https://www.wikidata.org/wiki/Q40477;"
        "http://dbpedia.org/resource/Impressionism"
    )
    assert merged["license"] == DBPEDIA_LICENSE
    assert merged["confidence"] == "1.0"


class _PagingTransport:
    """Serves a fixed number of rows, `page_size` at a time, like the endpoint."""

    def __init__(self, rows: int) -> None:
        self.rows = rows
        self.calls: list[dict[str, str]] = []

    def request(
        self,
        method: str,
        url: str,
        *,
        params: Mapping[str, str] | None,
        headers: Mapping[str, str],
        timeout: float,
    ) -> HttpResponse:
        query = dict(params or {})["query"]
        self.calls.append(dict(params or {}))
        limit = int(query.rsplit("LIMIT ", 1)[1].split()[0])
        offset = int(query.rsplit("OFFSET ", 1)[1].split()[0])
        served = max(0, min(limit, self.rows - offset))
        bindings = [
            {
                "subject": {"value": f"http://dbpedia.org/resource/S{offset + i}"},
                "influencedBy": {"value": "http://dbpedia.org/resource/T"},
                "subjectQid": {
                    "value": f"http://www.wikidata.org/entity/Q{offset + i}"
                },
                "influencedByQid": {"value": "http://www.wikidata.org/entity/Q9"},
            }
            for i in range(served)
        ]
        body = json.dumps({"results": {"bindings": bindings}})
        return HttpResponse(url=url, status_code=200, text=body, headers={})


def test_a_paged_query_walks_the_result_set_past_the_endpoint_row_cap(
    tmp_path: Path,
) -> None:
    """The live endpoint truncates silently; `page_size` is what walks past it."""
    transport = _PagingTransport(rows=25)
    spec = _with_params(load_category(_CATEGORY), page_size="10")
    adapter = DBpediaSparqlAdapter(_client(tmp_path, transport), now=lambda: _FIXED_NOW)

    records = list(adapter.fetch(spec))

    assert len(records) == 25
    # 3 full pages then a short one, which is the stop condition.
    assert [q["query"].rsplit("OFFSET ", 1)[1] for q in transport.calls] == [
        "0",
        "10",
        "20",
    ]
    # The record's provenance cites the CATEGORY's query, not the paged rewrite.
    assert "LIMIT" not in records[0].provenance.source_query


def test_an_unpaged_query_is_still_a_single_request(tmp_path: Path) -> None:
    transport = _FakeTransport(_FIXTURE.read_text(encoding="utf-8"))
    spec = _with_params(load_category(_CATEGORY), page_size=None)
    adapter = DBpediaSparqlAdapter(_client(tmp_path, transport), now=lambda: _FIXED_NOW)

    assert len(list(adapter.fetch(spec))) == 3
    assert len(transport.calls) == 1
    assert "LIMIT" not in transport.calls[0][2]["query"]


def test_a_nonsense_page_size_fails_closed(tmp_path: Path) -> None:
    transport = _FakeTransport(_FIXTURE.read_text(encoding="utf-8"))
    adapter = DBpediaSparqlAdapter(_client(tmp_path, transport), now=lambda: _FIXED_NOW)
    for bad in ("nope", "0", "-5"):
        spec = _with_params(load_category(_CATEGORY), page_size=bad)
        with pytest.raises(DBpediaSparqlError):
            list(adapter.fetch(spec))


def test_factory_builds_dbpedia_adapter_and_category_is_valid(tmp_path: Path) -> None:
    spec = load_category(_CATEGORY)
    adapter = build_adapter(
        spec, http_factory=lambda: HttpClient(cache_dir=tmp_path)
    )

    assert isinstance(adapter, DBpediaSparqlAdapter)
    assert spec.source.type == "dbpedia-sparql"
    json.loads(_FIXTURE.read_text(encoding="utf-8"))
