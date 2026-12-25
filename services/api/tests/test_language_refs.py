"""Tables that name a language by code or by English name reach its record."""

from __future__ import annotations

import re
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
        # Arabic is filed under the family's code, which is also Proto-Semitic's.
        ("sem", "semitic"),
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
        # Codes for a group of languages are not its one member with a record.
        ("nah", "nahuatl"),
        ("trk", "turkic-languages"),
        ("aym", "aymara"),
        ("cre", "cree"),
        ("grn", "guarani"),
        ("per", "persian"),
        ("fas", "persian"),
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


def test_a_code_of_an_unrelated_language_is_left_out() -> None:
    """`sum` is Sumo-Mayangna, so Uruk must not be given it; Mocoví keeps `moc`."""
    settlements = {r["id"]: r for r in storage.load_settlements(LIVE_LEXICONS)}
    assert settlements["uruk-settlement"]["associatedLanguages"] == []
    assert settlements["alalakh"]["associatedLanguages"] == ["akk"]
    grammar = {r["languageId"] for r in storage.load_grammar_features(LIVE_LEXICONS)}
    assert "srb" not in grammar
    assert "moc" in grammar


def test_every_miscoded_record_is_in_the_corpus_with_its_code() -> None:
    """A corrected record must come off the list."""
    rows: dict[str, str] = {}
    for path in LIVE_LEXICONS.glob("*.tsv"):
        if path.name in {"words.tsv", "words-base.tsv", "language-range-polygons.tsv"}:
            continue
        for line in path.read_text(encoding="utf-8").splitlines():
            rows[line.split("\t", 1)[0]] = line
    for code, records in tsv.MISCODED_RECORDS.items():
        for record in records:
            assert re.search(rf'["\t]{code}["\t]', rows[record]), (code, record)


def test_no_faith_is_tied_to_pygmy_music_by_the_akan_code() -> None:
    music = {m.id: m for m in corpus.load_music_traditions(LIVE_LEXICONS)}
    assert "aka" not in music["pygmy-polyphony"].associated_language_ids


def test_families_under_another_name_and_split_names() -> None:
    assert tsv.family_ref(LIVE_LEXICONS, "south-caucasian") == "kartvelian"
    served = {
        family
        for row in storage.load_haplogroups(LIVE_LEXICONS)
        for family in row["associatedLanguageFamilyIds"]
    }
    assert {"east1426", "west2792", "abkhaz_adyge", "nakh_daghestanian"} <= served
    assert not [family for family in served if ("(" in family) != (")" in family)]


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


def test_a_group_of_languages_is_not_shown_as_one_of_them() -> None:
    names = tsv.language_names(LIVE_LEXICONS)
    aztec = next(
        row
        for row in storage.load_civilizations(LIVE_LEXICONS)
        if row["properties"]["civilizationId"] == "aztec-empire"
    )
    labels = [
        tsv.language_label(names, ref)
        for ref in aztec["properties"]["associatedLanguageIds"]
    ]
    assert "Nahuatl" in labels
    assert "Huasteca Nahuatl" not in labels
    # One language's own code still reaches its record, wherever it is filed.
    assert names[tsv.language_ref(LIVE_LEXICONS, "yua")] == "Yucatec Maya"
    assert names[tsv.language_ref(LIVE_LEXICONS, "swh")] == "Swahili"
