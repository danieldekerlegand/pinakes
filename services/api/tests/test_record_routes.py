"""`/api/record/{domain}/{id}`: everything the corpus says about one record."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from pinakes.lexicons import record
from pinakes.paths import repo_root
from pinakes.routers import entity_resolver
from pinakes.search import index

REAL = repo_root() / "data" / "source" / "lexicons"
LANGUAGES = "id\tname\tfamily_id\tlatitude\tlongitude\tlicense\tconfidence\tsources"


@pytest.fixture
def corpus(tmp_path: Path) -> Path:
    def table(name: str, *lines: str) -> None:
        (tmp_path / f"{name}.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")

    table(
        "languages",
        LANGUAGES,
        'lat\tLatin\titalic\t41.9\t12.4\tCC-BY-4.0\t0.9\t["A grammar"]',
        "lat-classical\tLatin\titalic\t0\t0\tunknown\t\t",
        "grc\tGreek\titalic\t\t\t\t\t",
        "ell\tGreek\titalic\t\t\t\t\t",
    )
    table(
        "families",
        "id\tname\tparent_id",
        "indo\tIndo-European\t",
        "italic\tItalic\tindo",
    )
    table(
        "civilizations",
        "id\tname\ttime_period_start\ttime_period_end\tassociated_language_ids\tpopulation\tlicense\tconfidence",
        'rome\tRome\t-27\t476\t["latin","greek","lost-tongue"]\t60000000\tCC0-1.0\t80',
    )
    table(
        "cultural-lineages",
        "id\tsource_id\tsource_name\ttarget_id\ttarget_name\trelationship_type\ttime_start\ttime_end\tconfidence\tsources\tlicense",
        "1\tproto\tProto-Italic\tlatin\tLatin\tsplit-from\t-900\t\t90\t\tunknown",
        "2\trome_c\tRome Culture\tlatin\tLatin\tinfluenced\t\t\t\t\tunknown",
    )
    return tmp_path


def _links(described: dict[str, object] | None) -> dict[str, list[str | None]]:
    assert described
    groups = described["links"]
    assert isinstance(groups, list)
    return {g["label"]: [item["id"] for item in g["items"]] for g in groups}


def test_ids_are_followed_both_ways(corpus: Path) -> None:
    records = record.records(corpus)
    assert _links(records.describe("civilization", "rome"))["Languages"] == [
        None,
        "lat",
        None,
    ]
    assert _links(records.describe("language", "lat")) == {
        "Language family": ["italic"],
        "Civilization": ["rome"],
    }
    assert _links(records.describe("language-family", "indo")) == {
        "Branches": ["italic"]
    }
    assert _links(records.describe("language-family", "italic"))[
        "Parent language family"
    ] == ["indo"]


def test_a_shared_name_means_a_record_only_when_the_others_are_its_variants(
    corpus: Path,
) -> None:
    records = record.records(corpus)
    assert records.find("language", "latin") == "lat"
    assert records.find("language", "greek") is None


def test_what_is_not_recorded_is_not_filled_in(corpus: Path) -> None:
    greek = record.records(corpus).describe("language", "grc")
    assert greek
    assert greek["place"] is None
    assert greek["years"] == {"start": None, "end": None}
    assert greek["provenance"] == {
        "sources": [],
        "sourceUrl": None,
        "retrievedAt": None,
        "confidence": None,
        "license": None,
        "licenseTier": "unstamped",
        "wikidataQid": None,
    }
    # 0, 0 is how the corpus writes a place nobody recorded
    variant = record.records(corpus).describe("language", "lat-classical")
    assert variant and variant["place"] is None


def test_confidence_is_one_scale_whatever_the_table_writes(corpus: Path) -> None:
    records = record.records(corpus)
    for domain, identifier, expected in (
        ("language", "lat", 0.9),
        ("civilization", "rome", 0.8),
    ):
        described = records.describe(domain, identifier)
        assert described and described["provenance"]["confidence"] == expected


def test_a_lineage_reads_from_its_own_end(corpus: Path) -> None:
    latin = record.records(corpus).describe("language", "lat")
    assert latin
    split, influence = latin["lineage"]
    assert (split["subject"]["name"], split["verb"], split["object"]["name"]) == (
        "Latin",
        "split from",
        "Proto-Italic",
    )
    assert split["subject"]["self"] and not split["object"]["self"]
    # The lineages say "Rome Culture" where the record is "Rome"
    assert influence["subject"]["link"]["id"] == "rome"


def test_a_script_has_no_share_in_the_descent_of_a_language_of_its_name() -> None:
    latin = record.records(REAL).describe("writing-system", "ws_001")
    assert latin and latin["name"] == "Latin"
    assert latin["lineage"] == []
    derived = next(each for each in latin["links"] if each["label"] == "Derived from")
    assert [item["name"] for item in derived["items"]] == ["Etruscan"]


def test_a_period_is_read_as_years() -> None:
    salt = record.records(REAL).describe("trade-good", "tg-001")
    assert salt and salt["years"] == {"start": -3000, "end": 1500}
    assert "Time period" not in {fact["label"] for fact in salt["facts"]}


def test_a_changed_file_is_read_again(corpus: Path) -> None:
    assert record.records(corpus).describe("language", "osc") is None
    with (corpus / "languages.tsv").open("a", encoding="utf-8") as file:
        file.write("osc\tOscan\titalic\t\t\t\t\t\n")
    assert record.records(corpus).describe("language", "osc")


def test_the_route_answers_and_names_the_kinds_it_has(
    unbuilt_client: TestClient,
) -> None:
    for path in ("/api/record/language/no-such", "/api/record/no-such/lat"):
        missing = unbuilt_client.get(path)
        assert missing.status_code == 404
        assert missing.json()["kinds"] == list(record.KINDS)


def test_a_name_only_one_record_has_answers_for_its_id(
    unbuilt_client: TestClient, corpus: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(entity_resolver, "lexicons_dir", lambda: corpus)
    assert unbuilt_client.get("/api/record/language/greek").status_code == 404
    named = unbuilt_client.get("/api/record/language/latin")
    assert named.status_code == 200
    assert named.json()["id"] == "lat"


def test_every_search_result_has_a_page() -> None:
    lexicons = REAL
    records = record.records(lexicons)
    lost = [
        (document.entity_type, document.id)
        for document in index._documents(lexicons)
        # A word opens its etymology.
        if document.entity_type != "word"
        and records.find(document.entity_type, document.id) != document.id
    ]
    assert lost == []


def test_every_record_of_the_corpus_can_be_described_in_words() -> None:
    lexicons = REAL
    records = record.records(lexicons)
    code = re.compile(r"true|false|null|LTR|RTL|TTB|cp-.+|[a-z]+(_[a-z]+)+")
    raw = set()
    for domain, rows in records._rows.items():
        assert rows, f"{domain}: no records"
        for identifier in list(rows)[:300]:
            described = records.describe(domain, identifier)
            assert described and described["name"], (domain, identifier)
            for fact in described["facts"]:
                for value in fact["values"]:
                    if code.fullmatch(value):
                        raw.add((domain, fact["label"], value))
    assert raw == set()


#: Columns whose own name is what a reader would call them.
PLAIN_ALREADY = {
    "Author", "Capital", "Countries", "Findings", "Form", "Gender", "Outcome",
    "Peoples", "Region", "Sacred texts", "Scales", "Status",
}  # fmt: skip


def test_no_record_shows_a_column_or_a_raw_value() -> None:
    parts = {label for named in record.PARTS.values() for label in named.values()}
    said = {*record.HEADINGS.values(), *parts, *PLAIN_ALREADY}
    records = record.records(REAL)
    seen: dict[str, int] = {}
    for domain, identifier in records.all():
        seen[domain] = seen.get(domain, 0) + 1
        if seen[domain] > 300:
            continue
        described = records.describe(domain, identifier)
        assert described
        labels = [fact["label"] for fact in described["facts"]]
        assert set(labels) <= said, (domain, set(labels) - said)
        assert len(labels) == len(set(labels)), (domain, labels)
        for fact in described["facts"]:
            for value in fact["values"]:
                assert not re.fullmatch(r"~.*|-\d+|0\.\d+|-|unknown", value), fact
                assert "narrative:" not in value, fact


def test_a_route_of_trade_is_not_called_a_migration() -> None:
    """`migration-routes.tsv` holds every kind of journey."""
    records = record.records(REAL)
    for identifier, kind in [
        ("silk-road", "Trade route"),
        ("indo-european-expansion", "Migration"),
    ]:
        described = records.describe("migration-route", identifier)
        assert described and described["kind"] == kind
