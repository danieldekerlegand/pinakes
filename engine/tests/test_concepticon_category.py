"""The Concepticon category spec ingests the CLDF release and reconciles, not rewrites.

``categories/concepticon.yml`` folds Concepticon v3.4.0's concept sets into the corpus
as **ConceptSet** nodes with no new adapter code (118 US-3) — the reusable
``cldf-dump`` adapter reads the release's own CLDF Wordlist. These tests pin the whole
category-only path offline over a committed slice of the real release
(``tests/fixtures/concepticon``: 14 concept sets, rows copied verbatim from v3.4.0):

* the spec parses, names the release's *parameter* table as its row source, and stamps
  the **verified** SPDX licence from :mod:`pinakes_engine.schema.cldf_licenses`;
* every concept set survives ``normalize_records`` — and the *counterfactual*, so that
  cannot pass vacuously: at the default 0.85 fuzzy floor ``MONKEY`` is swallowed by
  ``MONEY``;
* the reconciliation against the **real** ``data/source/lexicons/words-base.tsv``
  classifies matched / new / ambiguous, never auto-merges an ambiguous set, and leaves
  the curated file byte-identical (Guiding Principle #8).

The fixture is deliberately adversarial: it carries all four *crossed pairs* the full
run turns up — where a curated row's ``concepticon_id`` and its ``concepticon`` gloss
name **different** concept sets (``MONEY``/1350 is really ``MONKEY``; ``DRIVE``/808 is
really ``DRIP``; ``BRANCH``/826 is really ``BRANCH (BIFURCATION)``;
``THINK_(REFLECT)``/2271 is really ``THINK``) — plus Concepticon's reserved unmapped
set (id ``0``, gloss ``<NA>``), which 249 curated rows point at.
"""

from __future__ import annotations

import csv
import hashlib
from dataclasses import replace
from pathlib import Path

import pytest
import yaml

from pinakes_engine.acquire.categories import SourceSpec, load_category
from pinakes_engine.acquire.factory import build_adapter
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.schema.cldf_licenses import license_for
from pinakes_engine.schema.concepticon_reconcile import (
    AMBIGUOUS,
    MATCHED,
    NEW,
    UNMAPPED_ID,
    ConceptSetNode,
    build_coverage,
    normalize_gloss,
    read_concept_set_nodes,
    read_words_base,
    reconcile_concepticon_against_words_base,
    render_markdown,
)
from pinakes_engine.schema.mapper import node_schema
from pinakes_engine.schema.pipeline import category_fuzzy_threshold, normalize_records
from pinakes_engine.schema.tsvio import write_rows

_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_REPO_ROOT = _PACKAGE_ROOT.parent
_SPEC_PATH = _PACKAGE_ROOT / "inputs" / "categories" / "concepticon.yml"
_JOB_PATH = _PACKAGE_ROOT / "inputs" / "jobs" / "concepticon.yml"
_FIXTURE = _PACKAGE_ROOT / "tests" / "fixtures" / "concepticon"
_WORDS_BASE = _REPO_ROOT / "data" / "source" / "lexicons" / "words-base.tsv"


def _spec():
    return load_category(_SPEC_PATH)


def _fetch(spec, tmp_path: Path):
    adapter = build_adapter(spec, http_factory=lambda: HttpClient(cache_dir=tmp_path))
    return list(adapter.fetch(spec))


def _fixture_rows() -> list[dict[str, str]]:
    with (_FIXTURE / "concepticon.csv").open(encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def _concept_set_nodes(nodes):
    return [row for row in nodes if row.get(":LABEL") == ["ConceptSet"]]


def _built_nodes(tmp_path: Path) -> Path:
    """Normalize the fixture and write it out as a built ``conceptset.tsv``."""
    spec = _spec()
    nodes = _concept_set_nodes(normalize_records(_fetch(spec, tmp_path), spec).nodes)
    path = tmp_path / "corpus" / "nodes" / "conceptset.tsv"
    write_rows(path, node_schema().columns, nodes)
    return path


def test_category_rides_the_shared_cldf_adapter() -> None:
    spec = _spec()
    assert spec.id == "concepticon"
    assert spec.label == "ConceptSet"
    assert spec.source.type == "dump"
    # AC1: the 106 adapter, no Concepticon-specific acquisition module.
    assert spec.source.params["adapter"] == "cldf-dump"
    assert spec.source.params["records"] == "values"
    # Concepticon's payload is its PARAMETER table, and both table knobs must name it:
    # `values_table` so the row source is the concept sets rather than glosses.csv,
    # `parameters_table` so a full run does not read the 55 MB concepts.csv fallback.
    assert spec.source.params["values_table"] == "concepticon.csv"
    assert spec.source.params["parameters_table"] == "concepticon.csv"
    assert "linguistic" in spec.dimensions


def test_the_spec_and_job_yaml_parse() -> None:
    """AC3: every new category/job YAML parses (the job beyond ``load_category``)."""
    job = yaml.safe_load(_JOB_PATH.read_text(encoding="utf-8"))
    assert job["name"] == "concepticon"
    assert job["categories"] == ["../categories/concepticon.yml"]
    assert (_JOB_PATH.parent / job["categories"][0]).resolve() == _SPEC_PATH
    assert job["min_component_fraction"] == 0.0


def test_adapter_stamps_the_verified_license_and_the_concept_set_payload(
    tmp_path: Path,
) -> None:
    spec = _spec()
    records = _fetch(spec, tmp_path)

    assert len(records) == len(_fixture_rows()) == 14
    # The licence is the one 118 US-1 verified from the release's own dc:license —
    # which is the whole reason this ingest runs for real: the *curation* repo
    # concepticon-data ships no LICENSE at all.
    assert {r.provenance.license for r in records} == {license_for("concepticon")}
    assert {r.provenance.source for r in records} == {"concepticon"}

    by_id = {r.fields["ID"]: r for r in records}
    nape = by_id["1347"]
    assert nape.fields["name"] == "NAPE (OF NECK)"
    assert nape.fields["description"] == "The back part of the neck."
    assert nape.fields["Semantic_Field"] == "The body"
    assert (
        nape.provenance.source_url == "https://concepticon.clld.org/parameters/1347"
    )


def test_a_concept_set_is_cross_linguistic_so_it_carries_no_language(
    tmp_path: Path,
) -> None:
    """The `records: languages` route would stamp a concept id into `language_code`.

    A concept set belongs to no language, so both language columns must stay blank —
    the adapter only infers them for rows that reference the release's language table,
    and a ParameterTable row does not.
    """
    records = _fetch(_spec(), tmp_path)
    assert not any(r.fields.get("language_code") for r in records)
    assert not any(r.fields.get("lang") for r in records)


def test_every_concept_set_survives_normalization(tmp_path: Path) -> None:
    """Fixture-count assertion: 14 concept sets in, 14 ConceptSet nodes out."""
    spec = _spec()
    records = _fetch(spec, tmp_path)
    nodes = _concept_set_nodes(normalize_records(records, spec).nodes)

    assert len(nodes) == len(records) == 14
    assert len({row["name"] for row in nodes}) == 14
    assert len({row["csid"] for row in nodes}) == 14
    assert {row["license"] for row in nodes} == {license_for("concepticon")}
    # The near-twins the catalogue exists to keep apart all survive as separate nodes.
    assert {"MONEY", "MONKEY", "BRANCH", "BRANCH (BIFURCATION)"} <= {
        row["name"] for row in nodes
    }


def test_the_default_fuzzy_floor_would_merge_money_into_monkey(
    tmp_path: Path,
) -> None:
    """The counterfactual that stops the assertion above being vacuous.

    Drop the ``fuzzy_threshold`` knob — i.e. leave dedup at its 0.85 Jaro floor, what
    every pre-118 category does — and the fixture loses a concept set. Over the real
    4 034 sets that floor proposes 223 merges spanning 299 sets.
    """
    spec = _spec()
    naive_params = {
        key: value
        for key, value in spec.source.params.items()
        if key != "fuzzy_threshold"
    }
    naive = replace(
        spec,
        source=SourceSpec(
            type=spec.source.type, query=spec.source.query, params=naive_params
        ),
    )
    records = _fetch(naive, tmp_path)
    nodes = _concept_set_nodes(normalize_records(records, naive).nodes)

    assert len(records) == 14
    assert len(nodes) == 13
    survivors = {row["name"] for row in nodes}
    assert "MONEY" in survivors and "MONKEY" not in survivors


def test_the_spec_turns_fuzzy_entity_resolution_off() -> None:
    assert category_fuzzy_threshold(_spec()) == 1.0


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("NAPE_(OF_NECK)", "nape (of neck)"),
        ("NAPE (OF NECK)", "nape (of neck)"),
        ("  THINK_(REFLECT) ", "think (reflect)"),
        # The parenthetical is a meaning-bearing distinction, never stripped.
        ("BRANCH (BIFURCATION)", "branch (bifurcation)"),
    ],
)
def test_gloss_normalisation_folds_only_the_underscore_convention(
    raw: str, expected: str
) -> None:
    assert normalize_gloss(raw) == expected
    assert normalize_gloss("BRANCH") != normalize_gloss("BRANCH (BIFURCATION)")


def test_built_nodes_round_trip_through_the_reconciler(tmp_path: Path) -> None:
    """The catalogue id has no schema column, so it must survive in the overflow."""
    concept_sets = read_concept_set_nodes(_built_nodes(tmp_path))

    assert len(concept_sets) == 14
    assert all(c.concepticon_id for c in concept_sets)
    by_id = {c.concepticon_id: c for c in concept_sets}
    assert by_id["1350"].gloss == "MONKEY"
    assert by_id["1350"].semantic_field == "Animals"
    assert by_id["1350"].license == license_for("concepticon")


def test_reconciliation_classifies_the_fixture_against_the_real_words_base(
    tmp_path: Path,
) -> None:
    """AC2: matched / ambiguous / new against the curated lexicon, id-first."""
    coverage = reconcile_concepticon_against_words_base(
        _built_nodes(tmp_path), _WORDS_BASE
    )
    r = coverage.reconciliation

    assert coverage.total_concept_sets == 14
    assert coverage.curated_rows == 1016
    assert coverage.concept_sets_by_license == {license_for("concepticon"): 14}
    assert (r.matched, r.ambiguous, r.new) == (4, 9, 1)
    assert r.matched + r.ambiguous + r.new == 14

    decisions = {d.concepticon_id: d for d in coverage.ambiguous_details}
    # Both sides of every crossed pair are withheld — id side and gloss side.
    assert set(decisions) == {
        UNMAPPED_ID,  # <NA>: 249 curated rows point here and none carries a mapping
        "1350",  # curated MONEY -> 1350, which is MONKEY
        "1559",  # ...and MONEY is really 1559
        "808",  # curated DRIVE -> 808, which is DRIP (FALL IN GLOBULES)
        "741",  # ...and DRIVE is really 741
        "826",  # curated BRANCH -> 826, which is BRANCH (BIFURCATION)
        "1531",  # ...and BRANCH is really 1531
        "2271",  # curated THINK_(REFLECT) -> 2271, which is THINK
        "1415",  # ...and THINK (REFLECT) is really 1415
    }
    assert decisions["1350"].curated_glosses == ("MONEY [1350]",)
    # The underscore convention is folded, so NAPE_(OF_NECK) is a match, not drift.
    assert "NAPE (OF NECK) [1347]" in {s.name for s in r.matched_samples}
    # CONTEMPTIBLE is breadth words-base does not reference at all.
    assert [s.name for s in r.new_samples] == ["CONTEMPTIBLE [1]"]
    assert render_markdown(coverage).startswith("# Concepticon concept-set coverage")


def test_the_unmapped_sentinel_is_never_matched(tmp_path: Path) -> None:
    """Concepticon id 0 (``<NA>``) means "not yet mapped" — it cannot be a match."""
    curated = read_words_base(_WORDS_BASE)
    unmapped = [row for row in curated if row.concepticon_id == UNMAPPED_ID]
    assert len(unmapped) == 249
    assert {row.concepticon for row in unmapped} == {"<NA>"}

    sentinel = ConceptSetNode(
        csid="cs:conceptset:na",
        concepticon_id=UNMAPPED_ID,
        gloss="<NA>",
        definition="Set of all concepts not yet mapped to a meaningful concept set",
        semantic_field="",
        license=license_for("concepticon"),
    )
    coverage = build_coverage([sentinel], curated)
    assert coverage.reconciliation.ambiguous == 1
    assert coverage.ambiguous_details[0].outcome == AMBIGUOUS


def test_an_agreeing_row_matches_and_an_unreferenced_set_is_new() -> None:
    """The two ends of the cascade, in isolation from the fixture."""
    curated = read_words_base(_WORDS_BASE)
    eye = ConceptSetNode(
        csid="cs:conceptset:eye",
        concepticon_id="1248",
        gloss="EYE",
        definition="",
        semantic_field="The body",
        license=license_for("concepticon"),
    )
    invented = replace(
        eye,
        csid="cs:conceptset:x",
        concepticon_id="999999",
        gloss="NOT A CURATED CONCEPT",
    )
    coverage = build_coverage([eye, invented], curated)
    r = coverage.reconciliation

    assert (r.matched, r.new, r.ambiguous) == (1, 1, 0)
    assert coverage.ambiguous_details == []
    assert {s.name for s in r.matched_samples} == {"EYE [1248]"}
    assert {s.name for s in r.new_samples} == {"NOT A CURATED CONCEPT [999999]"}
    assert {MATCHED, NEW, AMBIGUOUS} == {"matched", "new", "ambiguous"}


def test_reconciling_never_writes_to_the_curated_lexicon(tmp_path: Path) -> None:
    """Guiding Principle #8: curated cells are never overwritten by acquisition."""
    before = hashlib.sha256(_WORDS_BASE.read_bytes()).hexdigest()
    coverage = reconcile_concepticon_against_words_base(
        _built_nodes(tmp_path), _WORDS_BASE
    )
    assert coverage.total_concept_sets == 14
    assert hashlib.sha256(_WORDS_BASE.read_bytes()).hexdigest() == before
