"""The Grambank category spec ingests the CLDF release without losing a fact.

``categories/grambank.yml`` folds Grambank v1.0's 195 grammatical features into the
corpus as language-keyed **Typology** attribute facts with no new adapter code (118
US-2) — the reusable ``cldf-dump`` adapter reads the release's own
StructureDataset. These tests pin the whole category-only path offline over a
committed slice of the real release (``tests/fixtures/grambank``: 4 languages x 6
features, rows copied verbatim from v1.0):

* the spec parses, stamps the **verified** SPDX licence from
  :mod:`pinakes_engine.schema.cldf_licenses`, and lifts the glottocode onto
  ``language_code``;
* the **fixture-count assertion** — every one of the 24 datapoints survives
  ``normalize_records``, i.e. ``merge_rows`` collapses none of them;
* the *counterfactual*, so that assertion can never pass vacuously: the same fixture
  under the WALS-style spec (a name synthesised from the feature question, fuzzy
  dedup left on) collapses those 24 facts to 3.

The fixture is deliberately adversarial: GB051/GB052/GB053/GB054 are the
"…where **sex** / **shape** / **animacy** / **plant status** is a factor in class
assignment?" quadruplets, and English/Mandarin/Hawaiian/Abadi all code them
identically, so any name derived from the feature text fuzzy-merges.
"""

from __future__ import annotations

import csv
from dataclasses import replace
from pathlib import Path

import pytest

from pinakes_engine.acquire.categories import SourceSpec, load_category
from pinakes_engine.acquire.factory import build_adapter
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.acquire.writer import write_records
from pinakes_engine.schema.cldf_licenses import license_for
from pinakes_engine.schema.glottolog_reconcile import LexiconLanguage
from pinakes_engine.schema.merge import DEFAULT_FUZZY_THRESHOLD
from pinakes_engine.schema.pipeline import (
    PipelineError,
    category_fuzzy_threshold,
    normalize_records,
    read_raw_records,
)
from pinakes_engine.schema.typology_reconcile import build_coverage

_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_SPEC_PATH = _PACKAGE_ROOT / "inputs" / "categories" / "grambank.yml"
_FIXTURE = _PACKAGE_ROOT / "tests" / "fixtures" / "grambank"


def _spec():
    return load_category(_SPEC_PATH)


def _fetch(spec, tmp_path: Path):
    adapter = build_adapter(spec, http_factory=lambda: HttpClient(cache_dir=tmp_path))
    return list(adapter.fetch(spec))


def _fixture_rows() -> list[dict[str, str]]:
    with (_FIXTURE / "values.csv").open(encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def _typology_nodes(nodes):
    return [row for row in nodes if row.get(":LABEL") == ["Typology"]]


def test_category_rides_the_shared_cldf_adapter() -> None:
    spec = _spec()
    assert spec.id == "grambank"
    assert spec.label == "Typology"
    assert spec.source.type == "dump"
    # AC1: the 106 adapter, no Grambank-specific acquisition module.
    assert spec.source.params["adapter"] == "cldf-dump"
    assert spec.source.params["records"] == "values"
    assert "linguistic" in spec.dimensions


def test_adapter_stamps_the_verified_license_and_lifts_the_glottocode(
    tmp_path: Path,
) -> None:
    spec = _spec()
    records = _fetch(spec, tmp_path)

    assert len(records) == len(_fixture_rows()) == 24
    # The licence is the one 118 US-1 verified from the release's own dc:license.
    assert {r.provenance.license for r in records} == {license_for("grambank")}
    assert {r.provenance.source for r in records} == {"grambank"}
    # Grambank's language key is the glottocode; the adapter lifts it from
    # languages.csv onto language_code without a per-source mapping.
    assert all(r.fields["language_code"] for r in records)
    assert {r.fields["language_code"] for r in records} == {
        "stan1293",
        "mand1415",
        "hawa1245",
        "abad1241",
    }
    # The readable payload survives even though `name` is the valueset id.
    first = records[0]
    assert first.fields["name"] == "GB020-stan1293"
    assert first.fields["parameter_name"] == "Are there definite or specific articles?"
    assert first.fields["value"] == "1"
    assert (
        first.provenance.source_url
        == "https://grambank.clld.org/valuesets/GB020-stan1293"
    )


def test_grambank_v1_ships_no_iso_codes_so_lang_is_blank(tmp_path: Path) -> None:
    """The first typology gotcha cannot be honoured the WALS way — and why.

    WALS/PHOIBLE block the fuzzy merge per language by mapping ISO 639-3 to
    ``lang``. Grambank v1.0's ``languages.csv`` *declares* ``ISO639P3code`` and
    leaves it empty for every one of its 2,467 languages, so there is no ISO code
    to map and ``lang`` is blank. The adapter's mapping is automatic (pinned by
    ``test_cldf.py``), so the day upstream populates the column this test fails and
    the note in ``categories/grambank.yml`` gets revisited.
    """
    with (_FIXTURE / "languages.csv").open(encoding="utf-8") as handle:
        languages = list(csv.DictReader(handle))
    assert languages, "language fixture is empty"
    assert all("ISO639P3code" in row for row in languages)
    assert not any(row["ISO639P3code"].strip() for row in languages)

    records = _fetch(_spec(), tmp_path)
    assert not any(r.fields.get("lang") for r in records)


def test_every_datapoint_survives_normalization(tmp_path: Path) -> None:
    """Fixture-count assertion (AC2): 24 datapoints in, 24 Typology nodes out."""
    spec = _spec()
    records = _fetch(spec, tmp_path)
    nodes = _typology_nodes(normalize_records(records, spec).nodes)

    assert len(nodes) == len(records) == 24
    # One node per (language, feature): the valueset id makes `name` identifying,
    # so neither the exact-name pass nor the csid mint can collide with `lang` blank.
    assert len({row["name"] for row in nodes}) == 24
    assert len({row["csid"] for row in nodes}) == 24
    assert {row["license"] for row in nodes} == {license_for("grambank")}
    # The four near-twin gender features of ONE language all survive.
    english = sorted(
        row["name"] for row in nodes if row["language_code"] == "stan1293"
    )
    assert english == [
        "GB020-stan1293",
        "GB021-stan1293",
        "GB051-stan1293",
        "GB052-stan1293",
        "GB053-stan1293",
        "GB054-stan1293",
    ]


def test_the_wals_style_spec_would_lose_most_of_the_same_fixture(
    tmp_path: Path,
) -> None:
    """The counterfactual that stops the assertion above being vacuous.

    Drop the two knobs — take the adapter's default ``"<Feature>: <Value>"`` name
    and leave fuzzy dedup at its 0.85 floor, i.e. exactly what ``wals.yml`` does —
    and the same 24 real datapoints collapse to 3.
    """
    spec = _spec()
    naive_params = {
        key: value
        for key, value in spec.source.params.items()
        if key not in {"field.name", "fuzzy_threshold"}
    }
    naive = replace(
        spec,
        source=SourceSpec(
            type=spec.source.type, query=spec.source.query, params=naive_params
        ),
    )
    records = _fetch(naive, tmp_path)
    assert records[0].fields["name"] == "Are there definite or specific articles?: 1"

    nodes = _typology_nodes(normalize_records(records, naive).nodes)
    assert len(records) == 24
    assert len(nodes) == 3


def test_the_spec_turns_fuzzy_entity_resolution_off() -> None:
    assert category_fuzzy_threshold(_spec()) == 1.0


def test_a_category_without_the_knob_keeps_the_default_floor() -> None:
    spec = _spec()
    bare = replace(
        spec,
        source=SourceSpec(
            type=spec.source.type,
            query=spec.source.query,
            params={
                key: value
                for key, value in spec.source.params.items()
                if key != "fuzzy_threshold"
            },
        ),
    )
    assert category_fuzzy_threshold(bare) == DEFAULT_FUZZY_THRESHOLD


@pytest.mark.parametrize("bad", ["", "  ", "later", "1.5", "-0.1"])
def test_a_malformed_threshold_is_rejected_not_guessed(bad: str) -> None:
    spec = _spec()
    broken = replace(
        spec,
        source=SourceSpec(
            type=spec.source.type,
            query=spec.source.query,
            params={**spec.source.params, "fuzzy_threshold": bad},
        ),
    )
    if bad.strip():
        with pytest.raises(PipelineError):
            category_fuzzy_threshold(broken)
    else:
        # A blank cell is "unset", not "0.0" — a 0.0 floor would merge everything.
        assert category_fuzzy_threshold(broken) == DEFAULT_FUZZY_THRESHOLD


def test_a_unicode_line_separator_does_not_truncate_the_acquired_jsonl(
    tmp_path: Path,
) -> None:
    """Regression: acquire → normalize survives U+2028 inside a source value.

    ``record_to_jsonl`` uses ``ensure_ascii=False``, so U+2028 / U+2029 / U+0085
    stay raw — legal inside a JSON string, but :meth:`str.splitlines` treats them
    as line breaks. Reading the acquired ``records.jsonl`` back with ``splitlines``
    therefore truncated the record and failed the whole normalize stage. Grambank
    v1.0 has exactly one such value (a U+2028 in a Samoan example sentence on
    ``GB301-samo1305``), which is how this surfaced; the reader now splits on
    ``\\n`` alone.
    """
    spec = _spec()
    records = _fetch(spec, tmp_path)
    records[0].fields["Comment"] = "before after"

    path = tmp_path / "records.jsonl"
    assert write_records(records, path) == len(records)
    assert " " in path.read_text(encoding="utf-8")

    round_tripped = read_raw_records(path)
    assert len(round_tripped) == len(records)
    assert round_tripped[0].fields["Comment"] == "before after"


def test_coverage_rolls_facts_up_per_language(tmp_path: Path) -> None:
    """AC3's reconciliation path: the glottocode tier of the shared cascade."""
    from pinakes_engine.schema.typology_reconcile import FactNode

    spec = _spec()
    nodes = _typology_nodes(normalize_records(_fetch(spec, tmp_path), spec).nodes)
    facts = [
        FactNode(
            csid=row["csid"],
            name=row["name"],
            glottocode=row["language_code"],
            iso=row.get("lang", ""),
            license=row["license"],
            node_type="typology",
            language_name="",
        )
        for row in nodes
    ]
    coverage = build_coverage(
        facts,
        [
            LexiconLanguage("cs:language:eng", "English", "stan1293", "eng"),
            LexiconLanguage("cs:language:haw", "Hawaiian", "hawa1245", "haw"),
        ],
        domain="grambank",
    )
    assert coverage.total_facts == 24
    assert coverage.distinct_languages == 4
    assert coverage.facts_by_license == {license_for("grambank"): 24}
    # English + Hawaiian match on the glottocode tier; Mandarin + Abadi are new.
    assert (coverage.reconciliation.matched, coverage.reconciliation.new) == (2, 2)
    assert coverage.reconciliation.ambiguous == 0
