"""Tests for the FAMILY half of the Glottolog reconciliation (113 US-1).

Glottolog's family-level languoids reconcile against ``families.tsv``, which carries
no ISO code — so the cascade is **glottocode first, then normalised name** rather
than the language half's glottocode → ISO. These tests pin that cascade, the level
split that feeds it (the languoid ``Level`` rides in the node overflow, exactly like
``ISO639P3code``), and the two things it must never do: auto-merge an ambiguous name,
or match a family whose name only *nearly* agrees.
"""

from __future__ import annotations

import json
from pathlib import Path

from pinakes_engine.schema.glottolog_reconcile import (
    GlottologNode,
    LexiconFamily,
    normalize_family_name,
    read_family_lexicon,
    read_glottolog_nodes_by_level,
    reconcile_glottolog_against_families,
    reconcile_glottolog_families,
)

_CORPUS_HEADER = (
    "csid:ID\t:LABEL\tname\tlanguage_code\tlang\tsource\tconfidence:float\t"
    "license\textra"
)


def _corpus_row(csid: str, name: str, glottocode: str, level: str) -> str:
    extra = json.dumps({"Level": level})
    return (
        f"{csid}\tLanguage\t{name}\t{glottocode}\t\tglottolog\t0.8\tCC-BY-4.0\t{extra}"
    )


def _write(path: Path, header: str, rows: list[str]) -> Path:
    path.write_text("\n".join([header, *rows]) + "\n", encoding="utf-8")
    return path


def _node(name: str, glottocode: str) -> GlottologNode:
    return GlottologNode(
        csid=f"cs:language:{glottocode}", name=name, glottocode=glottocode, iso=""
    )


def test_the_level_split_reads_the_overflow_not_a_column(tmp_path: Path) -> None:
    path = _write(
        tmp_path / "language.tsv",
        _CORPUS_HEADER,
        [
            _corpus_row("cs:language:a", "Sino-Tibetan", "sino1245", "family"),
            _corpus_row("cs:language:b", "Mandarin Chinese", "mand1415", "language"),
            _corpus_row("cs:language:c", "Beijing Mandarin", "beij1234", "dialect"),
        ],
    )
    grouped = read_glottolog_nodes_by_level(path)
    assert sorted(grouped) == ["dialect", "family", "language"]
    assert [n.name for n in grouped["family"]] == ["Sino-Tibetan"]


def test_glottocode_wins_over_the_name_tier(tmp_path: Path) -> None:
    families = [
        LexiconFamily(
            csid="cs:language-family:x", name="Something Else", glottocode="sino1245"
        ),
        LexiconFamily(csid="cs:language-family:y", name="Sino-Tibetan", glottocode=""),
    ]
    summary = reconcile_glottolog_families(
        [_node("Sino-Tibetan", "sino1245")], families
    )
    assert (summary.matched, summary.new, summary.ambiguous) == (1, 0, 0)
    assert summary.matched_samples[0].matched_csid == "cs:language-family:x"
    assert summary.matched_samples[0].confidence == 1.0


def test_the_name_tier_matches_the_curated_rows_that_carry_no_code() -> None:
    families = [
        LexiconFamily(csid="cs:language-family:st", name="Sino-Tibetan", glottocode="")
    ]
    summary = reconcile_glottolog_families(
        [_node("sino-tibetan", "sino1245")], families
    )
    assert (summary.matched, summary.new) == (1, 0)
    assert summary.matched_samples[0].confidence == 0.9


def test_a_name_two_curated_rows_share_is_ambiguous_and_never_auto_merged() -> None:
    families = [
        LexiconFamily(csid="cs:language-family:a", name="Tibetic", glottocode=""),
        LexiconFamily(csid="cs:language-family:b", name="Tibetic", glottocode=""),
    ]
    summary = reconcile_glottolog_families([_node("Tibetic", "tibe1272")], families)
    assert (summary.matched, summary.new, summary.ambiguous) == (0, 0, 1)


def test_a_near_miss_is_new_not_a_guessed_merge() -> None:
    """Hyphens are meaning-bearing here: a near-miss is triaged, not merged."""
    families = [
        LexiconFamily(csid="cs:language-family:a", name="Tane Omotic", glottocode="")
    ]
    summary = reconcile_glottolog_families(
        [_node("Ta-Ne-Omotic", "tane1240")], families
    )
    assert (summary.matched, summary.new) == (0, 1)
    assert normalize_family_name("Ta-Ne-Omotic") != normalize_family_name("Tane Omotic")


def test_end_to_end_reads_both_sides_and_ignores_non_family_levels(
    tmp_path: Path,
) -> None:
    corpus = _write(
        tmp_path / "language.tsv",
        _CORPUS_HEADER,
        [
            _corpus_row("cs:language:a", "Sino-Tibetan", "sino1245", "family"),
            _corpus_row("cs:language:b", "Tibetic", "tibe1272", "family"),
            _corpus_row("cs:language:c", "Mandarin Chinese", "mand1415", "language"),
        ],
    )
    lexicon = tmp_path / "families.tsv"
    lexicon.write_text(
        "id\tname\tparent_id\tglottocode\n"
        "sino_tibetan__sino_tibetan\tSino-Tibetan\t\t\n",
        encoding="utf-8",
    )
    summary = reconcile_glottolog_against_families(corpus, lexicon)
    assert summary.incoming_total == 2  # the language-level row is not a family
    assert (summary.matched, summary.new, summary.ambiguous) == (1, 1, 0)
    assert summary.union_distinct == 2


def test_read_family_lexicon_tolerates_a_file_with_no_glottocode_column(
    tmp_path: Path,
) -> None:
    lexicon = tmp_path / "families.tsv"
    lexicon.write_text(
        "id\tname\tparent_id\nindo_european\tIndo-European\t\n", encoding="utf-8"
    )
    families = read_family_lexicon(lexicon)
    assert [(f.name, f.glottocode) for f in families] == [("Indo-European", "")]
