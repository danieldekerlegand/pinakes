"""Hermetic Glottolog CLDF category and genealogy tests."""

from __future__ import annotations

import json
from pathlib import Path

from pinakes_engine.acquire import build_adapter, load_category
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.ontology import run_linkers, select_linkers
from pinakes_engine.schema.pipeline import normalize_records

_ENGINE = Path(__file__).parent.parent
_CATEGORY = _ENGINE / "inputs" / "categories" / "glottolog.yml"
_FIXTURE = _ENGINE / "tests" / "fixtures" / "glottolog"


def test_glottolog_cldf_emits_anchored_nodes_and_genealogy() -> None:
    spec = load_category(_CATEGORY)
    assert spec.source.params["adapter"] == "cldf-dump"
    assert spec.source.params["records"] == "languages"
    metadata = json.loads((_FIXTURE / "cldf-metadata.json").read_text(encoding="utf-8"))
    assert metadata["dc:license"] == "https://creativecommons.org/licenses/by/4.0/"
    assert spec.source.params["license"] == "CC-BY-4.0"

    adapter = build_adapter(spec, http_factory=lambda: HttpClient(cache_dir=_FIXTURE))
    records = list(adapter.fetch(spec))

    assert len(records) == 8
    assert {record.provenance.source for record in records} == {"glottolog"}
    assert {record.provenance.license for record in records} == {"CC-BY-4.0"}
    assert all(
        record.provenance.source_url.startswith(
            "https://glottolog.org/resource/languoid/id/"
        )
        for record in records
    )

    by_code = {record.fields["language_code"]: record for record in records}
    assert by_code["mand1415"].fields["lang"] == "cmn"
    assert by_code["beij1234"].fields["parent_code"] == "mand1415"
    assert by_code["beij1234"].fields["Family_ID"] == "sino1245"

    normalized = normalize_records(records, spec)
    linked = run_linkers(normalized.nodes, normalized.edges, select_linkers(None))
    language_nodes = {
        row["language_code"]: row
        for row in linked.nodes
        if row.get(":LABEL") == ["Language"]
    }
    assert len(language_nodes) == 8
    assert language_nodes["mand1415"]["lang"] == "cmn"
    assert language_nodes["mand1415"]["license"] == "CC-BY-4.0"

    descent_edges = {
        (edge[":START_ID"], edge[":END_ID"])
        for edge in linked.edges
        if edge.get(":TYPE") == "DESCENDS_FROM"
    }
    assert {
        (language_nodes["mand1415"]["csid"], language_nodes["sino1245"]["csid"]),
        (language_nodes["beij1234"]["csid"], language_nodes["mand1415"]["csid"]),
        (language_nodes["dzon1239"]["csid"], language_nodes["tibe1272"]["csid"]),
    } <= descent_edges
    assert all(
        edge["license"] == "CC-BY-4.0"
        for edge in linked.edges
        if edge.get(":TYPE") == "DESCENDS_FROM"
    )
