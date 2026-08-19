"""Tests for the Bridge-2 consumer over Insimul's canonical TSV world export.

The sibling of ``test_insimul.py``: that one covers the ``CanonicalWorldExport``
JSON envelope pinakes projects itself, this one covers the artifact Insimul's own
emitter writes — ``nodes.tsv`` + ``edges.tsv`` already in pinakes's canonical
column contract. When the producer did the projection, the ingest's whole job is
**admission**, so that is what is pinned here:

* the ``synthetic`` trust tier, the proprietary SPDX id and the ``worldId`` /
  ``seed`` generative provenance are *found on the row*, never defaulted onto it;
* the vocabulary is resolved through ``contracts/bridge-insimul.json`` + the
  vendored koine registry mirror, so an unauthorized ``:LABEL`` / ``:TYPE`` is a
  named rejection rather than a silently coined type;
* a malformed row goes down the bad-record path — counted, named, skipped — and
  never aborts the run, while a *contract* fault (a header that is not the
  canonical one) still raises.
"""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path

import pytest
from pinakes_contracts import canonical_schema

from pinakes_engine.acquire import insimul
from pinakes_engine.acquire.categories import CategorySpec, SourceSpec
from pinakes_engine.acquire.insimul import (
    INSIMUL_LICENSE,
    INSIMUL_SOURCE,
    REJECT_COLUMN_COUNT,
    REJECT_IDENTITY_MERGE,
    REJECT_LICENSE,
    REJECT_MALFORMED_PROVENANCE,
    REJECT_NON_SYNTHETIC_SOURCE,
    REJECT_UNAUTHORIZED,
    REJECT_UNSCOPED_CSID,
    REJECT_UNSCOPED_ENDPOINT,
    REJECT_WORLD_MISMATCH,
    REJECT_WORLD_PROVENANCE,
    REJECTION_REASONS,
    WORLD_EDGES_FILE,
    WORLD_NODES_FILE,
    InsimulExportError,
    InsimulWorldAdapter,
    read_world_tsv,
)
from pinakes_engine.acquire.insimul_bridge import (
    UnauthorizedByBridgeError,
    return_leg_authority,
)
from pinakes_engine.acquire.records import RawRecord
from pinakes_engine.orchestrate.tiers import TIER_SYNTHETIC, classify_tier
from pinakes_engine.schema.license_class import classify_license
from pinakes_engine.schema.license_gate import UnknownLicenseError, admit_records
from pinakes_engine.schema.pipeline import normalize_records
from pinakes_engine.schema.tsvio import Row

FIXTURES = Path(__file__).parent / "fixtures" / "insimul"
WORLD_TSV = FIXTURES / "world-tsv"
MALFORMED_TSV = FIXTURES / "world-tsv-malformed"

_WORLD = "w-laterre"
_SEED = "seed-4711"
_REAL_PERSON = "cs:person:Q7259"
_MARIE = f"cs:character:insimul:{_WORLD}:c1"
_LUC = f"cs:character:insimul:{_WORLD}:c3"
_HOUSE = f"cs:building:insimul:{_WORLD}:b1"


def _spec(
    query: str | None, params: Mapping[str, str] | None = None
) -> CategorySpec:
    merged = {"adapter": "insimul", **dict(params or {})}
    return CategorySpec(
        id="insimul-world-tsv",
        label="Character",
        description="an insimul canonical TSV world export",
        source=SourceSpec(type="dump", query=query, params=merged),
        dimensions=("structural",),
        links=(),
    )


def _fetch(path: Path) -> list[RawRecord]:
    return list(InsimulWorldAdapter().fetch(_spec(str(path))))


def _normalize(path: Path) -> tuple[list[Row], list[Row]]:
    spec = _spec(str(path))
    result = normalize_records(_fetch(path), spec)
    return result.nodes, result.edges


def _copy_export(
    root: Path, *, nodes: str | None = None, edges: str | None = None
) -> Path:
    """The good fixture export, with either half's text replaced."""
    out = root / "export"
    out.mkdir()
    node_text = (WORLD_TSV / WORLD_NODES_FILE).read_text(encoding="utf-8")
    edge_text = (WORLD_TSV / WORLD_EDGES_FILE).read_text(encoding="utf-8")
    (out / WORLD_NODES_FILE).write_text(nodes or node_text, encoding="utf-8")
    (out / WORLD_EDGES_FILE).write_text(edges or edge_text, encoding="utf-8")
    return out


# --- the adapter -------------------------------------------------------------


def test_a_directory_selects_the_tsv_pair_and_a_file_the_json_envelope() -> None:
    # One adapter, two artifact shapes; the path's kind is the discriminator.
    tsv = _fetch(WORLD_TSV)
    envelope = _fetch(FIXTURES / "world-export.json")
    assert {r.fields.get(":LABEL") for r in tsv if ":LABEL" in r.fields}
    assert len(tsv) == 8  # 5 nodes + 3 edges
    assert len(envelope) == 24  # the JSON path's own projection, unchanged


def test_the_committed_export_is_read_whole() -> None:
    ingest = read_world_tsv(WORLD_TSV)
    assert ingest.world_id == _WORLD
    assert ingest.seed == _SEED
    assert ingest.rejections == ()
    nodes = [r for r in ingest.records if ":LABEL" in r.fields]
    edges = [r for r in ingest.records if ":TYPE" in r.fields]
    assert len(nodes) == 5
    assert len(edges) == 3


def test_re_reading_the_same_export_is_byte_identical() -> None:
    first = read_world_tsv(WORLD_TSV)
    second = read_world_tsv(WORLD_TSV)
    assert first == second


# --- tier, licence and generative provenance ---------------------------------


def test_every_record_carries_world_id_and_seed_provenance() -> None:
    records = _fetch(WORLD_TSV)
    assert records
    for record in records:
        prov = record.provenance
        assert prov.source == INSIMUL_SOURCE
        assert prov.source_url == f"insimul:world:{_WORLD}"
        assert f"worldId={_WORLD}" in prov.source_query
        assert f"seed={_SEED}" in prov.source_query
        assert prov.license == INSIMUL_LICENSE


def test_every_ingested_row_classifies_synthetic() -> None:
    nodes, edges = _normalize(WORLD_TSV)
    assert nodes and edges
    for row in [*nodes, *edges]:
        assert classify_tier(row) == TIER_SYNTHETIC


def test_the_licence_is_proprietary_and_never_redistributable() -> None:
    assert classify_license(INSIMUL_LICENSE) == "unknown"
    for record in _fetch(WORLD_TSV):
        assert record.provenance.license == INSIMUL_LICENSE


def test_admission_takes_the_contained_bridge_path_not_the_open_one() -> None:
    # The proprietary SPDX id is unregistered on purpose, so ordinary fail-closed
    # admission refuses it; only the contained bridge path admits these rows.
    records = _fetch(WORLD_TSV)
    with pytest.raises(UnknownLicenseError):
        admit_records(records)
    assert admit_records(records, allow_unknown=True) == records


def test_a_row_whose_source_is_not_synthetic_is_rejected_not_restamped() -> None:
    ingest = read_world_tsv(MALFORMED_TSV)
    reasons = {r.reason for r in ingest.rejections}
    assert REJECT_NON_SYNTHETIC_SOURCE in reasons
    # ...and nothing that would have classified into a real tier got through.
    for record in ingest.records:
        assert record.provenance.source == INSIMUL_SOURCE


def test_a_row_without_world_provenance_is_rejected_not_defaulted() -> None:
    ingest = read_world_tsv(MALFORMED_TSV)
    assert REJECT_WORLD_PROVENANCE in {r.reason for r in ingest.rejections}


def test_a_row_carrying_the_wrong_licence_is_rejected() -> None:
    ingest = read_world_tsv(MALFORMED_TSV)
    assert REJECT_LICENSE in {r.reason for r in ingest.rejections}


def test_a_row_from_another_world_cannot_ride_along(tmp_path: Path) -> None:
    text = (WORLD_TSV / WORLD_NODES_FILE).read_text(encoding="utf-8")
    stowaway = text.splitlines()[1].replace(
        f"worldId={_WORLD};seed={_SEED}", "worldId=w-other;seed=seed-9"
    )
    export = _copy_export(tmp_path, nodes=text + stowaway + "\n")
    ingest = read_world_tsv(export)
    assert [r.reason for r in ingest.rejections] == [REJECT_WORLD_MISMATCH]
    assert ingest.world_id == _WORLD


# --- the bridge-authorized vocabulary ----------------------------------------


def test_the_authorized_vocabulary_is_the_bridge_mapping_return_leg() -> None:
    authority = return_leg_authority()
    assert set(authority.labels) == {
        canonical_schema.LABEL_BY_NODE_TYPE[t]
        for t in insimul.CANONICAL_NODE_TYPES
    }
    assert set(authority.tokens) == set(insimul.CANONICAL_EDGE_TYPES)
    # Every row of the return leg cites an entry the vendored mirror declares.
    assert authority.registry_entries
    assert authority.registry_version


def test_the_ingested_shape_is_bridge_resolved() -> None:
    authority = return_leg_authority()
    for record in _fetch(WORLD_TSV):
        if ":LABEL" in record.fields:
            assert authority.node_type_for_label(record.fields[":LABEL"])
        else:
            assert authority.edge_type_for_token(record.fields[":TYPE"])


def test_an_unauthorized_type_is_a_named_rejection_never_coined() -> None:
    ingest = read_world_tsv(MALFORMED_TSV)
    unauthorized = [r for r in ingest.rejections if r.reason == REJECT_UNAUTHORIZED]
    # One node `:LABEL` and one edge `:TYPE` the return leg does not declare.
    assert len(unauthorized) == 2
    assert any("Language" in r.detail for r in unauthorized)
    assert any("INFLUENCED_BY" in r.detail for r in unauthorized)
    for rejection in unauthorized:
        assert "bridge-insimul.json" in rejection.detail
    admitted = {r.fields.get(":LABEL") or r.fields[":TYPE"] for r in ingest.records}
    assert "Language" not in admitted and "INFLUENCED_BY" not in admitted


def test_the_authority_names_what_it_refuses() -> None:
    authority = return_leg_authority()
    with pytest.raises(UnauthorizedByBridgeError, match="Language"):
        authority.node_type_for_label("Language")
    with pytest.raises(UnauthorizedByBridgeError, match="INFLUENCED_BY"):
        authority.edge_type_for_token("INFLUENCED_BY")


# --- the bad-record path -----------------------------------------------------


def test_a_malformed_export_yields_its_good_rows_and_names_the_rest() -> None:
    ingest = read_world_tsv(MALFORMED_TSV)
    # The run is not aborted: the one good node and the one good edge land.
    assert len(ingest.records) == 2
    assert {r.fields.get("csid") for r in ingest.records} == {_MARIE, None}
    counted = ingest.rejections_by_reason()
    assert counted == {
        REJECT_COLUMN_COUNT: 1,
        REJECT_UNAUTHORIZED: 2,
        REJECT_NON_SYNTHETIC_SOURCE: 1,
        REJECT_LICENSE: 1,
        REJECT_WORLD_PROVENANCE: 1,
        REJECT_MALFORMED_PROVENANCE: 1,
        REJECT_UNSCOPED_CSID: 2,
        REJECT_UNSCOPED_ENDPOINT: 1,
        REJECT_IDENTITY_MERGE: 1,
    }
    assert set(counted) <= set(REJECTION_REASONS)


def test_the_adapter_itself_never_raises_on_a_bad_row() -> None:
    # `acquire.run` cannot resume a generator that raised, so a bad row has to be
    # skipped here rather than surfaced as an exception mid-iteration.
    records = _fetch(MALFORMED_TSV)
    assert len(records) == 2


def test_every_rejection_names_its_file_line_and_reason() -> None:
    for rejection in read_world_tsv(MALFORMED_TSV).rejections:
        assert rejection.file in {WORLD_NODES_FILE, WORLD_EDGES_FILE}
        assert rejection.line >= 2
        assert rejection.reason in REJECTION_REASONS
        assert rejection.detail
        assert str(rejection).startswith(f"{rejection.file}:{rejection.line}")


def test_a_rejection_is_logged_not_swallowed(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level("WARNING", logger=insimul.LOGGER.name):
        read_world_tsv(MALFORMED_TSV)
    assert any("rejected" in record.message for record in caplog.records)


# --- contract faults still raise ---------------------------------------------


def test_a_non_export_directory_is_refused(tmp_path: Path) -> None:
    with pytest.raises(InsimulExportError, match="canonical TSV world export"):
        read_world_tsv(tmp_path)


def test_a_missing_export_is_refused(tmp_path: Path) -> None:
    with pytest.raises(InsimulExportError, match="not a directory"):
        read_world_tsv(tmp_path / "absent")


def test_a_header_that_is_not_the_canonical_one_is_refused(tmp_path: Path) -> None:
    export = _copy_export(tmp_path, nodes="id\tname\n1\tMarie\n")
    with pytest.raises(InsimulExportError, match="invalid canonical header"):
        read_world_tsv(export)


def test_an_export_with_no_provenance_columns_is_refused(tmp_path: Path) -> None:
    export = _copy_export(tmp_path, nodes="csid:ID\t:LABEL\tname\n")
    with pytest.raises(InsimulExportError, match="cannot be tier-classified"):
        read_world_tsv(export)


# --- the identity firewall (KINP §4.3), consumer side ------------------------


def test_lineage_rides_in_derived_from_csid_and_never_merges() -> None:
    nodes, _ = _normalize(WORLD_TSV)
    marie = next(node for node in nodes if node["csid"] == _MARIE)
    # `based_on` a real person — recorded as lineage, never as identity.
    assert marie["derived_from_csid"] == _REAL_PERSON
    assert marie["csid"] != _REAL_PERSON
    assert _REAL_PERSON not in {node["csid"] for node in nodes}


def test_a_qid_bearing_world_row_is_refused_as_an_identity_merge() -> None:
    rejections = read_world_tsv(MALFORMED_TSV).rejections
    merge = [r for r in rejections if r.reason == REJECT_IDENTITY_MERGE]
    assert len(merge) == 1
    assert "same_as" in merge[0].detail


def test_a_row_landing_on_a_real_csid_is_refused() -> None:
    rejections = read_world_tsv(MALFORMED_TSV).rejections
    unscoped = [r for r in rejections if r.reason == REJECT_UNSCOPED_CSID]
    assert {_REAL_PERSON, "cs:character:insimul:other-world:c9"} == {
        r.detail.split(" ", 1)[0] for r in unscoped
    }


def test_an_edge_into_a_real_node_is_refused() -> None:
    rejections = read_world_tsv(MALFORMED_TSV).rejections
    endpoints = [r for r in rejections if r.reason == REJECT_UNSCOPED_ENDPOINT]
    assert len(endpoints) == 1
    assert _REAL_PERSON in endpoints[0].detail


def test_every_admitted_endpoint_resolves_inside_the_world() -> None:
    nodes, edges = _normalize(WORLD_TSV)
    csids = {str(node["csid"]) for node in nodes}
    for edge in edges:
        assert str(edge[":START_ID"]) in csids
        assert str(edge[":END_ID"]) in csids
    assert (_MARIE, _LUC) in {
        (str(e[":START_ID"]), str(e[":END_ID"])) for e in edges
    }
    assert _HOUSE in csids
