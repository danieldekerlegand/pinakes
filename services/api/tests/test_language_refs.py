"""Tables that name a language by code or by English name reach its record."""

from __future__ import annotations

from pathlib import Path

import pytest
from pinakes_contracts import contracts_dir

from pinakes.analytics import corpus, cross_domain, tsv
from pinakes.lexicons import storage

LIVE_LEXICONS = contracts_dir().parent / "data" / "source" / "lexicons"


@pytest.fixture
def lexicons(tmp_path: Path) -> Path:
    rows = [
        "id\tname\tiso639_1\tiso639_2",
        "san\tSanskrit\tsa\tsan",
        "urdu1\tUrdu\tur\turd",
        "lat\tLatin\t\tlat",
        "lat-classical\tLatin\tla\tlat",
        "mnw\tMon\t\tmnw",
        "non\tOld Norse\t\tnon",
        "a1\tGondi\t\t",
        "a2\tGondi\t\t",
    ]
    (tmp_path / "languages.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    return tmp_path


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("san", "san"),
        ("sanskrit", "san"),
        ("urd", "urdu1"),
        ("ur", "urdu1"),
        ("old-norse", "non"),
        # Two rows for one language: the one whose id is the ISO code.
        ("latin", "lat"),
        # A code for Mongolian, never the language whose name it happens to be.
        ("mon", "mon"),
        # Two languages of one name: nothing says which.
        ("gondi", "gondi"),
        ("wheel-of-law", "wheel-of-law"),
        ("", ""),
    ],
)
def test_a_reference_resolves_only_when_certain(
    lexicons: Path, raw: str, expected: str
) -> None:
    assert tsv.language_ref(lexicons, raw) == expected


def test_an_array_lists_a_language_once(lexicons: Path) -> None:
    row = ['["sanskrit", "san", "urd"]']
    assert tsv.language_array(lexicons, row, 0) == ["san", "urdu1"]


def test_a_corpus_without_languages_keeps_what_it_says(tmp_path: Path) -> None:
    assert tsv.language_ref(tmp_path, "sanskrit") == "sanskrit"


def test_an_edited_language_table_is_read_again(lexicons: Path) -> None:
    assert tsv.language_ref(lexicons, "hittite") == "hittite"
    with (lexicons / "languages.tsv").open("a", encoding="utf-8") as handle:
        handle.write("hit\tHittite\t\thit\n")
    assert tsv.language_ref(lexicons, "hittite") == "hit"


def test_a_haplogroup_reaches_the_families_it_names() -> None:
    known = {row["id"] for row in storage.load_language_families(LIVE_LEXICONS)}
    named = [
        family
        for row in storage.load_haplogroups(LIVE_LEXICONS)
        for family in row["associatedLanguageFamilyIds"]
    ]
    assert sum(family in known for family in named) >= 80
    assert {
        "sino_tibetan",
        "niger_congo",
        "hmong_mien",
        "nilo_saharan",
        "austroasiatic",
    } <= set(named)


def test_the_live_corpus_reaches_languages_it_names() -> None:
    """Deities and cuisines mostly name their languages in English."""
    lexicons = LIVE_LEXICONS
    known = {row["id"] for row in storage.load_languages(lexicons)}
    deities = storage.load_deities(lexicons)
    linked = [d for d in deities if set(d["associatedLanguageIds"]) & known]
    # The rest name a family or a macrolanguage, such as Greek or Egyptian.
    assert len(linked) >= 50
    cuisines = corpus.load_cuisines(lexicons)
    assert sum(bool(set(c.associated_language_ids) & known) for c in cuisines) >= 15


def test_a_miscoded_language_is_not_given_a_wrong_name() -> None:
    sites = {
        row["properties"]["siteId"]: row
        for row in storage.load_archaeological_sites(LIVE_LEXICONS)
    }
    meroe = sites["meroe-site"]["properties"]["associatedLanguageIds"]
    assert meroe == ["mro"]
    for code in sorted(tsv.MISUSED_CODES):
        assert tsv.language_ref(LIVE_LEXICONS, code) == code


@pytest.mark.parametrize(
    ("query", "least"),
    [("latin", 4), ("hindi", 4), ("sanskrit", 4), ("tamil", 3), ("yoruba", 1)],
)
def test_a_search_finds_records_by_the_name_of_their_language(
    query: str, least: int
) -> None:
    found = cross_domain.search_entities(
        cross_domain.get_all_entities(LIVE_LEXICONS),
        query,
        100,
        tsv.language_names(LIVE_LEXICONS),
    )
    assert len(found) >= least
