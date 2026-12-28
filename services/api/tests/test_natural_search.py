"""`server/services/natural-language-search.ts`'s parser and spatial search.

The route half lives in `test_search_routes.py`; what is here is the reading of a
question, and what the live corpus answers.
"""

from __future__ import annotations

import re

import pytest
from pinakes_contracts import contracts_dir

from pinakes.lexicons import record
from pinakes.search import natural
from pinakes.search.periods import read_period

LIVE_LEXICONS = contracts_dir().parent / "data" / "source" / "lexicons"


# ── Parsing (pure) ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("3000 BCE", -3000),
        ("3000bc", -3000),
        ("500 CE", 500),
        ("500ad", 500),
        ("in 1200", 1200),
        ("in 99", 99),
        ("99 languages", None),  # a count, for want of a word that dates it
        ("1,200 CE", 1200),
        ("in 3,000 BCE", -3000),
        ("100000 BCE", -100000),
        ("near Rome in 200?", 200),
        ("in the year 50", 50),
        ("AD 50", 50),
        ("5 b.c.e.", -5),
        ("the 13th century", 1251),
        ("the third century", 251),
        ("in 1,000,000 BCE", -1000000),
        ("35.5, 44.2", None),  # a coordinate is not a date
    ],
)
def test_year_parsing(text: str, expected: int | None) -> None:
    assert natural.parse_year(text) == expected


@pytest.mark.parametrize(
    ("text", "start", "end"),
    [
        ("in the 13th century", 1201, 1300),
        ("2nd millennium BCE", -2000, -1001),
        ("the 1800s", 1800, 1899),
        ("the 1920s", 1920, 1929),
        ("after 1500 CE", 1501, None),
        ("since 1500", 1500, None),
        ("before 1200", None, 1199),
        ("between 500 and 300 BCE", -500, -300),
        ("3000 BCE to 500 CE", -3000, 500),
    ],
)
def test_a_longer_time(text: str, start: int | None, end: int | None) -> None:
    found = read_period(text)
    assert found is not None
    assert (found[0].start, found[0].end) == (start, end)


def test_bce_wins_over_a_bare_four_digit_year() -> None:
    assert natural.parse_year("1200 BCE") == -1200


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("35.5, 44.2", {"lat": 35.5, "lng": 44.2}),
        ("-35.5,-44.2", {"lat": -35.5, "lng": -44.2}),
        ("200, 44.2", None),  # out of range
        ("no numbers here", None),
    ],
)
def test_coordinate_parsing(text: str, expected: dict[str, float] | None) -> None:
    assert natural.parse_coordinates(text) == expected


def test_the_longest_matching_location_wins() -> None:
    """Otherwise "south africa" would resolve as "africa"."""
    match = natural.parse_location_name("cultures of south africa")
    assert match is not None and match[0] == "south africa"


def test_the_first_word_for_a_kind_wins_and_the_longest_there() -> None:
    assert natural.detect_entity_type("battles in the Roman Empire") == "battle"
    assert natural.detect_entity_type("trade routes in China") == "trade-route"
    assert natural.detect_entity_type("music and art") == "music-tradition"
    assert natural.detect_entity_type("art in egypt") == "art-tradition"
    assert natural.detect_entity_type("nothing relevant") is None


def test_an_explicit_coordinate_beats_the_named_locations_point() -> None:
    parsed = natural.parse_natural_language_query(
        "civilizations in egypt at 10.5, 20.5"
    )
    assert parsed["locationName"] == "egypt"
    assert parsed["coordinates"] == {"lat": 10.5, "lng": 20.5}


def test_a_blank_query_parses_to_the_empty_shape() -> None:
    assert natural.parse_natural_language_query("  ") == {
        "raw": "",
        "entityType": None,
        "locationName": None,
        "coordinates": None,
        "year": None,
        "radiusKm": natural.DEFAULT_RADIUS_KM,
    }


# ── Time-range reading ───────────────────────────────────────────────────────


def test_a_query_with_no_year_matches_every_range() -> None:
    assert natural.in_time_range(None, 100, 200) is True


@pytest.mark.parametrize(
    ("year", "start", "end", "expected"),
    [
        (150, 100, 200, True),
        (50, 100, 200, False),
        (150, 100, None, True),
        (50, None, 200, True),
        (50, None, None, False),  # nothing says when it was
    ],
)
def test_range_filtering(
    year: int, start: int | None, end: int | None, expected: bool
) -> None:
    assert natural.in_time_range(year, start, end) is expected


@pytest.mark.parametrize(
    ("year", "expected"), [(-3000, "3000 BCE"), (500, "500 CE"), (None, None)]
)
def test_year_formatting(year: int | None, expected: str | None) -> None:
    assert natural.format_year(year) == expected


# ── Spatial search, against the live corpus ──────────────────────────────────


def test_an_empty_parse_short_circuits_rather_than_returning_the_corpus() -> None:
    empty = natural.parse_natural_language_query("")
    assert natural.spatial_search(empty, LIVE_LEXICONS) == {
        "results": [],
        "query": empty,
        "totalCount": 0,
    }


def test_a_typed_query_searches_exactly_that_domain() -> None:
    parsed = natural.parse_natural_language_query(
        "What languages were spoken in Mesopotamia in 3000 BCE?"
    )
    assert parsed["entityType"] == "language"
    assert parsed["locationName"] == "mesopotamia"
    assert parsed["year"] == -3000
    answer = natural.spatial_search(parsed, LIVE_LEXICONS)
    assert answer["totalCount"] > 0
    assert {result["entityType"] for result in answer["results"]} == {"language"}


def test_results_are_nearest_first_and_capped() -> None:
    answer = natural.what_was_here(33.3, 44.4, None, LIVE_LEXICONS, radius_km=5000)
    distances = [result["distanceKm"] for result in answer["results"]]
    assert distances == sorted(distances)
    assert len(answer["results"]) <= natural.RESULT_LIMIT
    assert answer["totalCount"] >= len(answer["results"])


def test_a_point_query_drops_everything_with_no_coordinates() -> None:
    """There is no distance to compare, so the record cannot be ranked."""
    answer = natural.what_was_here(33.3, 44.4, None, LIVE_LEXICONS)
    assert all(result["coordinates"] is not None for result in answer["results"])
    assert all(result["distanceKm"] is not None for result in answer["results"])


def test_the_map_click_query_carries_its_own_two_decimal_label() -> None:
    answer = natural.what_was_here(33.333, -44.005, None, LIVE_LEXICONS, radius_km=1)
    assert answer["query"]["raw"] == "What was here? (33.33, -44.01)"
    assert answer["query"]["radiusKm"] == 1


def _ask(question: str) -> dict[str, tuple[str | None, float | None]]:
    """What a question finds, by name, with its years and distance."""
    results = natural.answer(question, LIVE_LEXICONS)["results"]
    return {r["displayName"]: (r["timePeriod"], r["distanceKm"]) for r in results}


def test_a_battle_stands_where_it_was_fought() -> None:
    near = _ask("Battles near Rome")
    assert "Battle of Cannae" in near and "Battle of Adwa" not in near
    here = natural.what_was_here(50.9, -0.48, None, LIVE_LEXICONS, radius_km=50)
    assert "Battle of Hastings" in [each["displayName"] for each in here["results"]]


def test_a_year_leaves_out_what_was_not_there() -> None:
    assert set(_ask("What civilizations existed in 3000 BCE?")) == {
        "Ancient Egypt",
        "Indus Valley Civilization",
        "Sumer",
    }
    assert set(_ask("empires in India in 1600")) == {
        "Mughal Empire",
        "Vijayanagara Empire",
    }
    assert set(_ask("battles in 1066")) == {"Battle of Hastings"}
    assert "Sumerian" not in _ask("languages in Mesopotamia in 1000")
    assert _ask("languages in Mesopotamia in 2500 BCE")["Sumerian"][0] == (
        "3100 BCE to 1800 BCE"
    )


def test_a_battle_near_the_year_answers_when_none_was_in_it() -> None:
    assert "Battle of Hastings" in _ask("battles in 1070")


@pytest.mark.parametrize(
    ("question", "first"),
    [
        ("what is sushi", "Sushi"),
        ("Who was Zeus?", "Zeus"),
        ("who was Zues", "Zeus"),
        ("where is Petra", "Petra"),
        ("who wrote the Iliad", "Iliad"),
        ("What is the Silk Road?", "Silk Road"),
        ("Where is Rome?", "Rome"),
        ("What was Babylon?", "Babylon"),
        ("When did Rome fall?", "Rome"),
        ("When did the Roman Empire end?", "Roman Empire"),
        ("Where was silk invented?", "Silk"),
        ("battles 1066", "Battle of Hastings"),
        ("Roman Empire in 100 CE", "Roman Empire"),
        ("Battle of Hastings in 1066", "Battle of Hastings"),
        ("who spoke Latin in Gaul", "Latin"),
        ("cities near Babylon in the 6th century BCE", "Babylon"),
    ],
)
def test_a_question_finds_what_it_names(question: str, first: str) -> None:
    assert next(iter(_ask(question))) == first


def test_a_number_with_a_comma_is_one_number_and_no_place() -> None:
    assert _ask("What was in Rome in 1,200 CE?") == _ask("What was in Rome in 1200 CE?")
    assert "Ancient Egypt" in _ask("What was in Egypt in 3,000 BCE?")
    assert _ask("Civilizations in Egypt in 100000 BCE") == {}


@pytest.mark.parametrize(
    ("question", "found", "not_found"),
    [
        ("Languages in Britain in the year 500", "English", "Welsh English"),
        ("What civilizations existed after 1500 CE?", "Mughal Empire", "Sumer"),
        ("Empires in 2nd millennium BCE", "Hittite Empire", "Roman Empire"),
        ("Battles in the 13th century", "Battle of Ain Jalut", "Battle of Hastings"),
        ("What trade routes passed through Samarkand?", "Silk Road", "Fur Trade Route"),
        ("Writing systems in Crete in 1500 BCE", "Linear A", "Hieratic"),
        ("What was in Romania in 100 CE?", "Tomis", "Romanian"),
        ("What haplogroups are found in Europe?", "R1b", "Vandal Migration"),
        ("What instruments come from India?", "Sitar", "Hindustani Classical"),
        ("Which architectural styles come from Rome?", "Roman Imperial", "Rome"),
    ],
)
def test_a_question_is_answered_with_its_kind_place_and_time(
    question: str, found: str, not_found: str
) -> None:
    answers = _ask(question)
    assert found in answers and not_found not in answers


@pytest.mark.parametrize(
    ("question", "kind", "found", "not_found"),
    [
        ("battles during the Roman Empire", "battle", "Adrianople", "Cannae"),
        ("cities in the Roman Empire", "settlement", "Athens", "Tenochtitlan"),
        ("deities in the Kingdom of Axum", "deity", None, "Zeus"),
        ("civilizations before Rome", "civilization", "Sumer", "Byzantine Empire"),
        ("religions before Christianity", "religion", "Judaism", "Christianity"),
        ("religions of India", "religion", "Hinduism", "Christianity"),
        ("gods of Greece", "deity", "Demeter", "Anubis"),
        ("languages in South India", "language", None, "Southern Balochi"),
    ],
)
def test_the_kind_is_not_read_from_the_place_or_time(
    question: str, kind: str, found: str | None, not_found: str
) -> None:
    results = natural.answer(question, LIVE_LEXICONS)["results"]
    assert {each["entityType"] for each in results} <= {kind}
    names = " / ".join(each["displayName"] for each in results)
    assert (found or "") in names and not_found not in names.split(" / ")


def test_a_name_that_reads_like_a_question_still_finds_its_record() -> None:
    known = record.records(LIVE_LEXICONS)
    like_one = re.compile(r"\b(in|of|from|through|before|after|between)\s+\w", re.I)
    lost = []
    for kind, identifier in known.all():
        name = known.name(kind, identifier)
        if kind in ("language", "language-family") or not like_one.search(name):
            continue
        hits = natural.answer(name, LIVE_LEXICONS)["results"]
        if name not in [hit["displayName"] for hit in hits]:
            lost.append((kind, name))
    assert lost == []


def test_languages_of_a_country_are_those_recorded_in_it() -> None:
    known = record.records(LIVE_LEXICONS)
    found = natural.answer("languages in India", LIVE_LEXICONS)["results"]
    assert {"Hindi", "Tamil"} <= {each["displayName"] for each in found}
    for each in found:
        assert "IN" in known.text("language", each["id"], "countries") or not (
            known.text("language", each["id"], "countries")
        )
    assert natural.answer("languages in Canada", LIVE_LEXICONS)["totalCount"] > 50


def test_a_god_is_asked_for_by_what_it_is_god_of() -> None:
    gods = set(_ask("god of war"))
    assert "Ares" in gods and "Demeter" not in gods
    greek = set(_ask("Greek gods"))
    assert {"Zeus", "Demeter"} <= greek and "Thor" not in greek
    assert _ask("Chinese inventions") and "Chinese" not in _ask("Chinese inventions")


def test_what_happened_in_a_year_begins_with_what_began_in_it() -> None:
    assert next(iter(_ask("What happened in 1066?"))) == "Battle of Hastings"


@pytest.mark.parametrize(
    ("question", "said"),
    [
        ("who spoke Latin in Gaul", {"unknownPlace": "Gaul"}),
        ("religions in the Bronze Age", {"unknownPeriod": "the Bronze Age"}),
        ("What did merchants trade in China?", {"ignored": "merchants"}),
        ("What is the Epic of Gilgamesh?", {"ignored": "Gilgamesh"}),
        ("Buddhism in Japan", {"elsewhere": True}),
        ("wars in 1939 CE", {"widenedYears": 50}),
        ("Civilizations in Egpyt", {"readAs": "egypt"}),
        ("Religions in India", {}),
    ],
)
def test_what_could_not_be_used_is_said(question: str, said: dict[str, object]) -> None:
    query = natural.answer(question, LIVE_LEXICONS)["query"]
    notes = {"unknownPlace", "unknownPeriod", "ignored", "elsewhere"}
    notes |= {"widenedYears", "readAs"}
    assert {key: query[key] for key in notes & set(query)} == said


def test_an_unknown_place_is_said_to_be_unknown() -> None:
    answer = natural.answer("languages near Zagreb", LIVE_LEXICONS)
    assert answer["results"] == [] and answer["query"]["unknownPlace"] == "Zagreb"
    assert natural.answer("list flurbs", LIVE_LEXICONS)["results"] == []


def test_every_answer_has_a_page_and_the_years_of_it() -> None:
    known = record.records(LIVE_LEXICONS)
    for kind, words in natural.ENTITY_TYPE_KEYWORDS.items():
        for question in (words[0], f"{words[0]} in Europe", f"{words[0]} in 1200"):
            for hit in natural.answer(question, LIVE_LEXICONS)["results"]:
                assert hit["entityType"] == kind, question
                page = known.describe(kind, hit["id"])
                assert page is not None
                start = natural.format_year(page["years"]["start"])
                assert start is None or start in hit["timePeriod"]


# ── Suggestions ──────────────────────────────────────────────────────────────


def test_no_input_offers_nothing() -> None:
    assert natural.query_suggestions("  ") == []


def test_suggestions_are_deduped_and_capped_at_eight() -> None:
    suggestions = natural.query_suggestions("me")
    assert len(suggestions) == len(set(suggestions))
    assert len(suggestions) <= 8


def test_the_location_pass_matches_a_prefix_or_a_three_letter_stem() -> None:
    """Which is what makes "me" offer both Mesopotamia and the Mediterranean."""
    suggestions = natural.query_suggestions("me")
    assert any("mesopotamia" in item.lower() for item in suggestions)


def test_a_what_query_falls_through_to_the_canned_examples() -> None:
    suggestions = natural.query_suggestions("what")
    assert "What civilizations existed in 3000 BCE?" in suggestions


def test_an_unmatched_stem_falls_back_to_the_query_patterns() -> None:
    assert natural.query_suggestions("reli") == ["Religions in {location}"]
