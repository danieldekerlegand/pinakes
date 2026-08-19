"""Containment and the identity firewall for the synthetic (Insimul) tier.

US-1 proved a generated world can be *admitted*. This module proves the two
promises that admission is only safe under:

* **Containment** — a ``synthetic``/proprietary row is excluded from every
  open-data surface *by construction*, not by a filter someone must remember to
  pass. Three surfaces are pinned here: the canonical export's licence-class
  partition (:func:`~pinakes_engine.schema.license_gate.partition_rows`), the
  release/DOI-snapshot packaging path
  (:func:`~pinakes_engine.orchestrate.package.package_corpus` →
  :func:`~pinakes_engine.orchestrate.publish.publish_corpus`), and the public
  Datalog program. The grounding/KGP pack builder is the TypeScript half of the
  same promise and is pinned by ``scripts/export-entity-grounding.test.ts``.
* **The identity firewall (KINP §4.3)** — a generated entity is ``based_on`` a
  real one and is *never* the same entity. US-1 closed the admission half (a
  world row may not carry a ``wikidata_qid``, land on a real csid, or point an
  edge at one); this closes the **merge** half, which is where the collapse
  would actually have happened: the real "Marie Laterre" and the generated one
  share a name, and name similarity is exactly what
  :func:`~pinakes_engine.schema.merge.merge_rows` clusters on.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pinakes_engine.acquire.insimul import INSIMUL_LICENSE, INSIMUL_SOURCE
from pinakes_engine.datalog.export import SYNTHETIC_TIER, tier_row_filter
from pinakes_engine.orchestrate.package import PackageError, package_corpus
from pinakes_engine.orchestrate.publish import publish_corpus
from pinakes_engine.orchestrate.tiers import (
    CONTAINED_TIERS,
    TIER_SYNTHETIC,
    SyntheticTierContainmentError,
    assert_no_contained_records,
    classify_tier,
    contained_records,
    containment_partition,
)
from pinakes_engine.schema.license_gate import (
    CONTAINED_TIER,
    CORE_TIER,
    LICENSE_TIERS,
    partition_rows,
)
from pinakes_engine.schema.merge import merge_rows
from pinakes_engine.schema.tsvio import Row

_WORLD = "w-laterre"
_OTHER_WORLD = "w-fontaine"
_SEED = "seed-4711"
_REAL_PLACE = "cs:place:Q1075989"
_WORLD_QUERY = f"worldId={_WORLD};seed={_SEED};contractVersion=insimul-grounding-v1"

#: The node header the fixture corpus (and every canonical export) carries, cut
#: to the columns these tests read.
_NODE_HEADER = (
    "csid:ID\t:LABEL\tname\twikidata_qid\tderived_from_csid\tsource\tlicense"
)


def _synthetic(
    csid: str = f"cs:place:insimul:{_WORLD}:s1",
    *,
    name: str = "Bellevue",
    world: str = _WORLD,
    derived_from: str = "",
) -> Row:
    """One admitted world row, exactly as US-1's reader hands it on.

    A ``Place``, deliberately: the bridge's two ``typeReuseOnly`` rows (``place``
    and ``myth-motif``) anchor a world node on a **real** canonical type, so a
    generated settlement and a real one share a ``:LABEL`` — and both the exact-
    name link and Splink's blocking key on ``(:LABEL, lang)``. That is where a
    generated entity would actually have been collapsed onto a real one, so it is
    what these tests use.
    """
    return {
        "csid": csid,
        ":LABEL": ["Place"],
        "name": name,
        "derived_from_csid": derived_from,
        "source": INSIMUL_SOURCE,
        "source_url": f"insimul:world:{world}",
        "source_query": f"worldId={world};seed={_SEED}",
        "license": INSIMUL_LICENSE,
        "confidence": "0.6",
    }


def _real(csid: str = _REAL_PLACE, *, name: str = "Bellevue") -> Row:
    """A curated, QID-anchored real-world row of the same type and name."""
    return {
        "csid": csid,
        ":LABEL": ["Place"],
        "name": name,
        "wikidata_qid": "Q1075989",
        "source": "pinakes",
        "source_url": "https://www.wikidata.org/wiki/Q1075989",
        "license": "CC0-1.0",
        "confidence": "0.9",
    }


# --- the licence-class partition ---------------------------------------------


def test_a_synthetic_row_is_diverted_before_its_licence_is_read() -> None:
    partition = partition_rows([_real(), _synthetic()])

    assert [row["csid"] for row in partition[CORE_TIER]] == [_REAL_PLACE]
    assert [row["csid"] for row in partition[CONTAINED_TIER]] == [
        f"cs:place:insimul:{_WORLD}:s1"
    ]


def test_no_redistributable_partition_can_hold_a_synthetic_row() -> None:
    partition = partition_rows([_synthetic()])

    redistributable = [tier for tier in LICENSE_TIERS if tier != CONTAINED_TIER]
    assert all(tier not in partition for tier in redistributable)
    # The excluded record stays *counted* — containment is not silent deletion.
    assert len(partition[CONTAINED_TIER]) == 1


def test_the_divert_ignores_the_spdx_id_entirely() -> None:
    # Even a world row wearing a permissive licence stays contained: the
    # containment partition is decided by provenance, and outranks the licence.
    laundered = {**_synthetic(), "license": "CC0-1.0"}

    assert list(partition_rows([laundered])) == [CONTAINED_TIER]


def test_an_ordinary_corpus_partitions_exactly_as_before() -> None:
    rows = [_real(), {**_real(csid="cs:person:Q1"), "license": "CC-BY-SA-4.0"}]

    assert set(partition_rows(rows)) == {CORE_TIER, "share-alike"}


# --- the packaging / DOI-snapshot path ----------------------------------------


def _corpus(root: Path, *, synthetic: bool) -> Path:
    """A bare corpus dataset directory, optionally holding one world row."""
    corpus = root / "corpus"
    (corpus / "nodes").mkdir(parents=True)
    (corpus / "edges").mkdir(parents=True)
    lines = [
        _NODE_HEADER,
        f"{_REAL_PLACE}\tPlace\tBellevue\tQ1075989\t\tpinakes\tCC0-1.0",
    ]
    if synthetic:
        lines.append(
            f"cs:place:insimul:{_WORLD}:s1\tPlace\tBellevue\t\t"
            f"{_REAL_PLACE}\t{INSIMUL_SOURCE}\t{INSIMUL_LICENSE}"
        )
    (corpus / "nodes" / "entities.tsv").write_text(
        "\n".join(lines) + "\n", encoding="utf-8"
    )
    (corpus / "edges" / "edges.tsv").write_text(
        ":START_ID\t:END_ID\t:TYPE\tsource\n", encoding="utf-8"
    )
    return corpus


def test_a_clean_corpus_still_packages(tmp_path: Path) -> None:
    result = package_corpus(_corpus(tmp_path, synthetic=False), tmp_path / "dist")

    assert result.archive.is_file()
    manifest = json.loads(result.manifest.read_text(encoding="utf-8"))
    assert manifest["licenses"]["records_by_class"] == {"public-domain": 1}


def test_packaging_refuses_a_corpus_holding_a_world_row(tmp_path: Path) -> None:
    with pytest.raises(PackageError, match="synthetic-tier record"):
        package_corpus(_corpus(tmp_path, synthetic=True), tmp_path / "dist")


def test_the_doi_snapshot_path_refuses_it_too(tmp_path: Path) -> None:
    # `publish_corpus` is the producer half of the DOI/release handoff: it names
    # the artifact, packages it and writes the checksum a DOI is minted over. It
    # delegates to `package_corpus`, so no synthetic row can reach a DOI.
    with pytest.raises(PackageError, match="synthetic-tier record"):
        publish_corpus(_corpus(tmp_path, synthetic=True), tmp_path / "dist")

    assert not (tmp_path / "dist").exists()


def test_the_doi_snapshot_path_publishes_a_clean_corpus(tmp_path: Path) -> None:
    result = publish_corpus(_corpus(tmp_path, synthetic=False), tmp_path / "dist")

    assert result.checksum.is_file()
    assert result.archive.name == f"corpus-{result.version}.tar.gz"


# --- the public Datalog program ------------------------------------------------


def test_the_public_program_drops_world_rows_and_the_scoped_one_keeps_them() -> None:
    rows = [_real(), _synthetic()]

    assert [row["csid"] for row in rows if tier_row_filter(None)(row)] == [
        _REAL_PLACE
    ]
    assert [row["csid"] for row in rows if tier_row_filter(SYNTHETIC_TIER)(row)] == [
        f"cs:place:insimul:{_WORLD}:s1"
    ]


# --- the containment vocabulary -------------------------------------------------


def test_contained_records_and_the_assertion_agree() -> None:
    rows = [_real(), _synthetic()]

    assert [row["csid"] for row in contained_records(rows)] == [
        f"cs:place:insimul:{_WORLD}:s1"
    ]
    assert_no_contained_records([_real()], context="the open corpus")
    with pytest.raises(SyntheticTierContainmentError, match="the open corpus"):
        assert_no_contained_records(rows, context="the open corpus")


def test_the_synthetic_tier_is_one_of_the_contained_tiers() -> None:
    assert TIER_SYNTHETIC in CONTAINED_TIERS
    assert classify_tier(_synthetic()) == TIER_SYNTHETIC


# --- the identity firewall on the merge path ------------------------------------


def test_a_world_entity_is_never_name_collapsed_onto_the_real_one() -> None:
    # Same `:LABEL`, same name, same normalized key: without the firewall this is
    # a textbook EXACT_NAME merge, and the generated Bellevue would inherit
    # Q1075989 — the real settlement's identity.
    merged = merge_rows([_real(), _synthetic(derived_from=_REAL_PLACE)])

    assert [row["csid"] for row in merged] == [
        _REAL_PLACE,
        f"cs:place:insimul:{_WORLD}:s1",
    ]
    real, generated = merged
    assert real["source"] == "pinakes"
    assert generated["source"] == INSIMUL_SOURCE
    assert "wikidata_qid" not in generated


def test_the_lineage_survives_the_merge_as_lineage(  # not as identity
) -> None:
    merged = merge_rows([_real(), _synthetic(derived_from=_REAL_PLACE)])

    generated = merged[1]
    # `based_on` rides in `derived_from_csid` — which the Datalog projection emits
    # as a `derived_from/2` fact, so the link to the real entity is a first-class
    # *relation*, never a shared identity.
    assert generated["derived_from_csid"] == _REAL_PLACE
    assert generated["csid"] != _REAL_PLACE


def test_two_worlds_do_not_merge_with_each_other_either() -> None:
    one = _synthetic(f"cs:place:insimul:{_WORLD}:s1")
    other = _synthetic(f"cs:place:insimul:{_OTHER_WORLD}:s1", world=_OTHER_WORLD)

    assert len(merge_rows([one, other])) == 2


def test_duplicates_inside_one_world_still_merge() -> None:
    # The firewall partitions; it is not a blanket ban on dedup. A world's own
    # duplicates must still collapse — the `synthetic` tier gate demands a 0%
    # duplicate rate, which only a working merge can deliver.
    first = _synthetic(f"cs:place:insimul:{_WORLD}:s1")
    second = {**_synthetic(f"cs:place:insimul:{_WORLD}:s1"), "confidence": "0.5"}

    assert len(merge_rows([first, second])) == 1


def test_the_real_corpus_still_dedupes_across_sources() -> None:
    # The open partition is a single bucket, so ordinary cross-source merging is
    # untouched by the firewall.
    curated = _real()
    acquired = {
        **_real(csid="cs:place:acquired"),
        "source": "wikidata",
        "license": "CC0-1.0",
    }

    assert len(merge_rows([curated, acquired])) == 1


def test_the_partition_key_names_the_tier_and_the_world() -> None:
    assert containment_partition(_real()) == ""
    assert containment_partition(_synthetic()) == f"{TIER_SYNTHETIC}:{_WORLD}"
    assert (
        containment_partition({**_synthetic(), "source_query": _WORLD_QUERY})
        == f"{TIER_SYNTHETIC}:{_WORLD}"
    )
    # A world row whose provenance names no world still partitions away from the
    # open corpus — containment never depends on the scope being parseable.
    assert containment_partition({**_synthetic(), "source_query": ""}) == (
        f"{TIER_SYNTHETIC}:"
    )
