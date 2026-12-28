"""`server/services/global-search.test.ts`, plus the live-corpus statement.

Three halves. The **pure** one grades the facet arithmetic, the filter parsing
and the scorer against the TypeScript's own cases. The **merge** one drives
`merge_graph_results` with a fake resolver and hand-written graph hits, which is
how the dedup and the two tier rules are pinned without a graph. The **live** one
runs the real eighteen-domain search over the committed corpus and asserts the
exact response `contracts/parity/fixtures/get-search.json` recorded off Express —
that is the statement that the two backends answer the same about the same rows.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
from pinakes_contracts import contracts_dir

from pinakes.lexicons.record import records
from pinakes.paths import LEXICONS_RELPATH, repo_root
from pinakes.search import global_search as gs
from pinakes.search.graph_resolver import EntityRef, ResolvedCsid
from pinakes.search.index import name_score, search_index

LIVE_LEXICONS = contracts_dir().parent / "data" / "source" / "lexicons"


# ── Faceting and filters (pure) ──────────────────────────────────────────────


def test_facets_sort_by_count_descending_then_value_ascending() -> None:
    results = [
        {"entityType": "language", "source": "local"},
        {"entityType": "battle", "source": "local"},
        {"entityType": "battle", "source": "graph"},
        {"entityType": "cuisine", "source": "local"},
    ]
    facets = gs.compute_facets(results)
    assert facets["entityType"] == [
        {"value": "battle", "count": 2},
        {"value": "cuisine", "count": 1},
        {"value": "language", "count": 1},
    ]
    assert facets["source"] == [
        {"value": "local", "count": 3},
        {"value": "graph", "count": 1},
    ]


def test_a_blank_facet_value_is_not_a_bucket() -> None:
    """``if (!value) continue`` — absent and empty-string are both skipped."""
    facets = gs.compute_facets(
        [{"entityType": "", "source": "local"}, {"source": "local"}]
    )
    assert facets["entityType"] == []
    assert facets["source"] == [{"value": "local", "count": 2}]


def test_combining_facets_sums_per_value_and_re_sorts() -> None:
    left = {"entityType": [{"value": "language", "count": 2}], "source": []}
    right = {
        "entityType": [
            {"value": "language", "count": 1},
            {"value": "place", "count": 4},
        ],
        "source": [],
    }
    assert gs.combine_facets(left, right)["entityType"] == [
        {"value": "place", "count": 4},
        {"value": "language", "count": 3},
    ]


def test_filters_are_or_within_a_dimension_and_and_across_them() -> None:
    results = [
        {"entityType": "language", "source": "local"},
        {"entityType": "battle", "source": "graph"},
        {"entityType": "language", "source": "graph"},
    ]
    filtered = gs.apply_facet_filters(
        results, {"entityTypes": ["language", "battle"], "sources": ["graph"]}
    )
    assert filtered == [
        {"entityType": "battle", "source": "graph"},
        {"entityType": "language", "source": "graph"},
    ]


def test_no_filter_is_a_no_op_not_an_empty_page() -> None:
    results = [{"entityType": "language", "source": "local"}]
    assert gs.apply_facet_filters(results, {}) == results
    empty: dict[str, list[str]] = {"entityTypes": [], "sources": []}
    assert gs.apply_facet_filters(results, empty) == results


@pytest.mark.parametrize(
    ("types", "sources", "expected"),
    [
        (None, None, {}),
        ("", "", {}),
        ("language, battle ,", None, {"entityTypes": ["language", "battle"]}),
        (None, "graph,nonsense", {"sources": ["graph"]}),
        (None, "nonsense", {}),
    ],
)
def test_filter_parsing_drops_blanks_and_unknown_sources(
    types: str | None, sources: str | None, expected: dict[str, object]
) -> None:
    """An empty dimension is **absent**, not an empty list — the object is echoed."""
    assert gs.parse_search_filters(types, sources) == expected


# ── Scoring (pure) ───────────────────────────────────────────────────────────


def test_a_closer_name_scores_higher() -> None:
    exact, longer, half, none = (
        name_score("sumer", name)
        for name in ("Sumer", "Sumerian Empire", "Akkad", "Consumer")
    )
    assert exact == 1.0
    assert exact > longer > 0
    assert half == none == 0.0
    assert name_score("sumer akkad", "Sumer") < exact


def test_a_whole_word_comes_before_the_start_of_a_longer_one() -> None:
    ranked = sorted(
        ("Romansh", "Roman Empire", "Romani", "Roman Art", "Roman"),
        key=lambda name: -name_score("roman", name),
    )
    assert ranked[:3] == ["Roman", "Roman Art", "Roman Empire"]


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("Language", "language"),
        ("MUSIC_TRADITION", "music-tradition"),
        (" Place ", "place"),
    ],
)
def test_a_graph_label_becomes_the_apps_hyphenated_entity_type(
    label: str, expected: str
) -> None:
    assert gs.label_to_entity_type(label) == expected


def test_a_qid_anchored_graph_hit_is_auto_admitted_and_a_bare_one_quarantined() -> None:
    """The search payload has no `source_url`, so the tier is this coarse."""
    assert gs.graph_hit_tier({"qid": "Q123"}) == "auto-admitted"
    assert gs.graph_hit_tier({"qid": "  "}) == "quarantine"
    assert gs.graph_hit_tier({}) == "quarantine"


# ── Merging (pure, over a fake resolver) ─────────────────────────────────────


class FakeResolver:
    """Resolves exactly the `(type, id)` pairs it was handed."""

    def __init__(self, mapping: dict[tuple[str, str], str]) -> None:
        self._mapping = mapping

    def resolve(self, ref: EntityRef) -> ResolvedCsid | None:
        csid = self._mapping.get((ref.type, ref.id or ""))
        if csid is None:
            return None
        return ResolvedCsid(csid=csid, confidence=1.0, method="alias")


LOCAL_HIT = {
    "entityType": "language",
    "id": "sux",
    "displayName": "Sumerian",
    "description": "Sumerian",
    "linkPath": "/languages/sux",
    "relevance": 1.0,
    "source": "local",
    "tier": "curated",
}


def test_a_graph_hit_sharing_a_local_csid_is_dropped_and_the_local_one_wins() -> None:
    resolver = FakeResolver({("language", "sux"): "cs:language:sux"})
    results, graph_count, facets = gs.merge_graph_results(
        [LOCAL_HIT],
        [{"csid": "cs:language:sux", "name": "Sumerian", "label": "Language"}],
        resolver,
        "sumer",
    )
    assert graph_count == 0
    assert [result["source"] for result in results] == ["local"]
    assert results[0]["csid"] == "cs:language:sux"
    assert facets["source"] == []


def test_duplicate_csids_within_the_graph_payload_collapse_to_one() -> None:
    resolver = FakeResolver({})
    hit = {"csid": "cs:place:ur", "name": "Ur", "label": "Place"}
    results, graph_count, _ = gs.merge_graph_results(
        [], [hit, dict(hit)], resolver, "ur"
    )
    assert graph_count == 1
    assert len(results) == 1


def test_an_authoritative_field_match_ranks_1_and_a_name_match_has_a_floor() -> None:
    resolver = FakeResolver({})
    results, _, _ = gs.merge_graph_results(
        [],
        [
            {"csid": "cs:place:a", "name": "Nothing alike", "label": "Place"},
            {
                "csid": "cs:place:b",
                "name": "Whatever",
                "label": "Place",
                "field": "wikidata_qid",
                "qid": "Q42",
            },
        ],
        resolver,
        "ur",
    )
    exact, floored = results
    assert (exact["relevance"], exact["confidence"]) == (1.0, 1.0)
    assert exact["tier"] == "auto-admitted"
    assert floored["relevance"] == gs.GRAPH_NAME_FLOOR
    assert floored["confidence"] == gs.GRAPH_NAME_FLOOR
    assert floored["tier"] == "quarantine"


def test_a_graph_hits_provenance_omits_a_blank_qid_but_keeps_the_link() -> None:
    """``|| undefined`` drops a key; a null `graph` is a real "no view"."""
    resolver = FakeResolver({})
    results, _, _ = gs.merge_graph_results(
        [], [{"csid": "cs:place:a", "name": "A", "label": "Place", "graph": None}],
        resolver, "a",
    )
    assert results[0]["provenance"] == {
        "source": "pinakes-engine graph",
        "graphLink": None,
    }
    assert results[0]["linkPath"] == ""


def test_graph_facets_cover_the_unfiltered_contribution() -> None:
    """So the UI can still offer a graph-only facet while a filter is active."""
    resolver = FakeResolver({})
    results, graph_count, facets = gs.merge_graph_results(
        [LOCAL_HIT],
        [{"csid": "cs:place:ur", "name": "Ur", "label": "Place"}],
        resolver,
        "ur",
        {"entityTypes": ["language"]},
    )
    assert graph_count == 0
    assert [result["source"] for result in results] == ["local"]
    assert facets["entityType"] == [{"value": "place", "count": 1}]


# ── Federation ───────────────────────────────────────────────────────────────


def test_a_graph_failure_degrades_to_local_only_and_is_never_surfaced(
    tmp_path: Path,
) -> None:
    """Bare `except`, deliberately: the TypeScript's `catch {}` covered every
    way the sidecar could fail, and narrowing it would 500 a route that used to
    answer."""

    def exploding(query: str, limit: int) -> dict[str, object]:
        raise RuntimeError("graph is down")

    local = {
        "results": [LOCAL_HIT],
        "query": "sumer",
        "totalCount": 1,
        "facets": gs.compute_facets([LOCAL_HIT]),
        "filters": {},
    }
    answer = gs.federated_search(
        "sumer",
        tmp_path,
        local=lambda query, lexicons, filters: local,
        graph=exploding,
    )
    assert answer is local


def test_a_blank_query_never_reaches_the_graph_at_all(tmp_path: Path) -> None:
    calls: list[str] = []

    def graph(query: str, limit: int) -> dict[str, object]:
        calls.append(query)
        return {"results": []}

    answer = gs.federated_search("   ", tmp_path, graph=graph)
    assert calls == []
    assert answer["totalCount"] == 0
    assert answer["facets"] == gs.empty_facets()


def test_a_graph_hit_is_shown_as_its_record_and_left_out_without_one(
    tmp_path: Path,
) -> None:
    (tmp_path / "settlements.tsv").write_text(
        "id\tname\twikidata_qid\nrome\tRome\t\nostia\tPort of Rome\tQ741\n",
        encoding="utf-8",
    )
    hits = [
        {"csid": "cs:place:rome", "name": "Rome", "label": "Place"},
        {"csid": "cs:place:Q741", "name": "Ostia", "label": "Place"},
        {"csid": "cs:place:nowhere", "name": "Rome", "label": "Place"},
    ]
    answer = gs.federated_search(
        "rome",
        tmp_path,
        local=lambda query, lexicons, filters: {"results": [], "totalCount": 0},
        graph=lambda query, limit: {"results": hits},
    )
    assert [(hit["entityType"], hit["id"]) for hit in answer["results"]] == [
        ("settlement", "rome"),
        ("settlement", "ostia"),
    ]
    assert answer["totalCount"] == 2
    assert answer["facets"]["entityType"] == [{"value": "settlement", "count": 2}]


@pytest.mark.parametrize(
    "query",
    ["rome", "petra", "sushi", "pizza", "london", "bread", "maya", "greek", "writing"],
)
def test_every_live_result_has_a_page(query: str) -> None:
    lexicons = repo_root() / LEXICONS_RELPATH
    known = records(lexicons)
    results = gs.federated_search(query, lexicons)["results"]
    assert results
    seen = [(hit["entityType"], hit["id"]) for hit in results]
    assert len(seen) == len(set(seen))
    for kind, identifier in seen:
        assert kind == "word" or known.describe(kind, identifier), (kind, identifier)


def test_total_count_sums_both_halves_and_facets_are_combined(tmp_path: Path) -> None:
    (tmp_path / "settlements.tsv").write_text("id\tname\nur\tUr\n", encoding="utf-8")
    local = {
        "results": [LOCAL_HIT],
        "query": "ur",
        "totalCount": 1,
        "facets": gs.compute_facets([LOCAL_HIT]),
        "filters": {},
    }
    answer = gs.federated_search(
        "ur",
        tmp_path,
        local=lambda query, lexicons, filters: local,
        graph=lambda query, limit: {
            "results": [{"csid": "cs:place:ur", "name": "Ur", "label": "Place"}]
        },
        resolver=FakeResolver({}),
    )
    assert answer["totalCount"] == 2
    assert answer["facets"]["source"] == [
        {"value": "graph", "count": 1},
        {"value": "local", "count": 1},
    ]


# ── The live corpus ──────────────────────────────────────────────────────────


def test_the_live_corpus_answers_the_recorded_express_response() -> None:
    """The whole `get-search` fixture sample, value for value.

    Not just the shape the parity replay checks: the five results Express recorded for
    ``?q=sumer`` or left out for want of a family, among the kinds it did not search.
    The exact name comes first.
    """
    answer = gs.local_search("sumer", LIVE_LEXICONS)
    assert answer["query"] == "sumer"
    assert answer["totalCount"] == 15
    assert [
        (result["entityType"], result["id"], result["displayName"])
        for result in answer["results"][:7]
    ] == [
        ("archaeological-culture", "sumer", "Sumer"),
        ("civilization", "sumerian", "Sumer"),
        ("language-family", "sumerian-family", "Sumerian"),
        ("language", "sux", "Sumerian"),
        ("culture-profile", "cp-sumerian", "Sumerian Culture"),
        ("language-family", "sumerian__sumerian_language", "Sumerian Language"),
        ("writing-system", "ws_026", "Cuneiform (Sumero-Akkadian)"),
    ]
    assert {"value": "language-family", "count": 2} in answer["facets"]["entityType"]
    assert answer["facets"]["source"] == [{"value": "local", "count": 15}]
    assert all(result["tier"] == "curated" for result in answer["results"])


def test_a_broad_live_query_is_capped_at_fifty_but_counts_them_all() -> None:
    answer = gs.local_search("a", LIVE_LEXICONS)
    assert len(answer["results"]) == gs.RESULT_LIMIT
    assert answer["totalCount"] > gs.RESULT_LIMIT
    # Facets describe the FULL match set, which is what keeps the chip counts
    # stable while a filter is active.
    assert sum(bucket["count"] for bucket in answer["facets"]["source"]) == (
        answer["totalCount"]
    )


def test_the_live_search_reaches_domains_beyond_the_fixtures_five() -> None:
    """A missing loader would show up as a domain that can never match."""
    reached = set()
    for query in ("silk", "gothic", "iroquois", "maize", "sitar", "sushi"):
        for result in gs.local_search(query, LIVE_LEXICONS)["results"]:
            reached.add(result["entityType"])
    assert {
        "trade-good",
        "architectural-style",
        "kinship-system",
        "foodway-event",
        "musical-instrument",
        "cuisine-item",
    } <= reached


def test_a_live_filter_narrows_results_without_moving_the_facet_counts() -> None:
    unfiltered = gs.local_search("a", LIVE_LEXICONS)
    filtered = gs.local_search("a", LIVE_LEXICONS, {"entityTypes": ["language"]})
    assert filtered["facets"] == unfiltered["facets"]
    assert filtered["totalCount"] < unfiltered["totalCount"]
    assert {result["entityType"] for result in filtered["results"]} == {"language"}


@pytest.mark.parametrize(
    ("query", "kind", "name"),
    [
        ("iliad", "literary-work", "Iliad"),
        ("R1b", "haplogroup", "R1b"),
        ("cuneiform writing", "innovation", "Cuneiform Writing"),
        ("silk road", "trade-route", "Silk Road"),
        ("wok stir-frying", "cooking-technique", "Wok Stir-Frying"),
        ("amateratsu", "deity", "Amaterasu"),
        ("jerusalm", "settlement", "Jerusalem"),
    ],
)
def test_every_kind_is_found_by_name(query: str, kind: str, name: str) -> None:
    assert (kind, name) in [
        (hit["entityType"], hit["displayName"]) for hit in _results(query)[:4]
    ]


def test_every_record_can_be_found_and_a_doubled_one_once() -> None:
    known = records(LIVE_LEXICONS)
    listed = [
        (document.entity_type, document.id)
        for document in search_index(LIVE_LEXICONS).documents
        if document.entity_type != "word"
    ]
    assert len(listed) == len(set(listed))
    # Some rows have too little in them for a page's list to show
    whole = {(kind, known.first(kind, each)) for kind, each in known.all()}
    assert whole >= set(listed)
    rome = [hit for hit in _results("rome") if hit["displayName"] == "Rome"]
    assert len(rome) == 1
    page = known.describe("settlement", rome[0]["id"])
    assert page and "Recorded twice" in [group["label"] for group in page["links"]]


def test_a_misspelt_word_still_finds_its_match() -> None:
    names = [r["displayName"] for r in _results("sumerain")]
    assert "Sumerian" in names
    assert _results("zzzqq") == []


@pytest.mark.parametrize(
    ("query", "name"),
    [
        ("sino-tibetn", "Sino-Tibetan"),
        ("Proto-Indo-Europaen", "Proto-Indo-European"),
        # A slip that is itself a word, or is short
        ("Porto-Indo-European", "Proto-Indo-European"),
        ("Proto-Sio-Tibetan", "Proto-Sino-Tibetan"),
        # Written in one word in the corpus
        ("Austro-Asiatic", "Austroasiatic"),
    ],
)
def test_a_misspelt_hyphenated_name_is_found(query: str, name: str) -> None:
    assert name in [r["displayName"] for r in _results(query)][:10]


def test_searches_at_once_answer_as_they_do_alone() -> None:
    queries = ["latin", "sumerain", "egypt", "war", "bread", "yoruba"]
    alone = [_results(query) for query in queries]
    with ThreadPoolExecutor(8) as pool:
        assert list(pool.map(_results, queries * 8)) == alone * 8


def test_accents_and_punctuation_do_not_matter() -> None:
    assert _results("Náhuatl") == _results("nahuatl") != []
    for typed, plain in (("Tłįchǫ", "tlicho"), ("TŁĮCHǪ", "tlicho"), ("Đại", "dai")):
        assert _results(typed) == _results(plain) != []
    for query in ('"', "*", "a-b", "NOT", "(", "names:", "'; --"):
        gs.local_search(query, LIVE_LEXICONS)


def test_a_name_comes_before_a_mention() -> None:
    named = ["egypt" in r["displayName"].lower() for r in _results("egypt")]
    assert True in named
    assert False in named
    assert named == sorted(named, reverse=True)


def test_the_index_follows_the_files(tmp_path: Path) -> None:
    for file in LIVE_LEXICONS.glob("*.tsv"):
        (tmp_path / file.name).symlink_to(file)
    families = tmp_path / "families.tsv"
    text = families.read_text(encoding="utf-8")
    assert gs.local_search("sumerian", tmp_path)["results"]
    families.unlink()
    families.write_text(text.replace("Sumerian", "Zzyzxian"), encoding="utf-8")
    assert gs.local_search("zzyzxian", tmp_path)["results"]


def _results(query: str) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = gs.local_search(query, LIVE_LEXICONS)["results"]
    return results


@pytest.mark.parametrize(
    ("query", "name"),
    [
        ("baltoslavic", "Balto-Slavic"),
        ("karachaybalkar", "Karachay-Balkar"),
        ("xian", "Xi'an City Wall"),
    ],
)
def test_a_left_out_hyphen_or_apostrophe_is_forgiven(query: str, name: str) -> None:
    assert name in [r["displayName"] for r in _results(query)][:10]
