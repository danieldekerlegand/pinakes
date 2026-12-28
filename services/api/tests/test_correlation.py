"""`server/services/cross-domain-correlation*.test.ts`, case for case.

The shared-fixture idea is the TypeScript's and is what makes this a parity
suite rather than a re-derivation: **one** set of :class:`DomainEntity` records
feeds both the reference scorer and the graph path (as nodes rebuilt from them),
so if the projection is faithful the two paths must produce identical ranked
results. That is the guarantee the ``source`` field rests on.
"""

from __future__ import annotations

import itertools
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pinakes_contracts import contracts_dir

from conftest import FakeNode, FakeResult
from pinakes.analytics import correlation
from pinakes.analytics.correlation import DomainEntity
from pinakes.engine import graph as engine_graph
from pinakes.engine.errors import EngineFailure, EngineUnavailable
from pinakes.paths import LEXICONS_RELPATH, repo_root

LIVE_LEXICONS = contracts_dir().parent / "data" / "source" / "lexicons"

NOW_YEAR = 2026

LANGUAGES = [
    DomainEntity(
        id="lat",
        name="Latin",
        domain="language",
        language_ids=["lat"],
        region="Southern Europe",
        coordinates={"lat": 41.9, "lng": 12.5},
        time_start=-700,
        time_end=600,
    ),
    DomainEntity(
        id="grc",
        name="Ancient Greek",
        domain="language",
        language_ids=["grc"],
        region="Southern Europe",
        coordinates={"lat": 38.0, "lng": 23.7},
        time_start=-800,
        time_end=300,
    ),
]

CUISINES = [
    DomainEntity(
        id="roman",
        name="Roman Cuisine",
        domain="cuisine",
        language_ids=["lat"],
        region="Southern Europe",
        coordinates={"lat": 41.9, "lng": 12.5},
        time_start=-500,
        time_end=400,
    ),
    DomainEntity(
        id="greek",
        name="Greek Cuisine",
        domain="cuisine",
        language_ids=["grc"],
        region="Southern Europe",
        coordinates={"lat": 38.0, "lng": 23.7},
        time_start=-600,
        time_end=200,
    ),
]


def to_graph_node(entity: DomainEntity) -> dict[str, Any]:
    """Rebuild a graph node from a fixture entity — the projection's inverse."""
    properties: dict[str, Any] = {
        "pinakes_id": entity.id,
        "associated_language_ids": entity.language_ids,
    }
    if entity.region:
        properties["region"] = entity.region
    if entity.coordinates:
        properties["lat"] = entity.coordinates["lat"]
        properties["lon"] = entity.coordinates["lng"]
    if entity.time_start is not None:
        properties["time_start"] = entity.time_start
    if entity.time_end is not None:
        properties["time_end"] = entity.time_end
    return {
        "csid": f"cs:{entity.domain}:{entity.id}",
        "labels": [correlation.DOMAIN_LABELS.get(entity.domain, "Entity")],
        "name": entity.name,
        "properties": properties,
    }


class RecordingLoader:
    """A fake node loader that answers each domain's label from the fixture."""

    def __init__(self) -> None:
        self.labels: list[str] = []
        self._by_label = {
            correlation.DOMAIN_LABELS["language"]: [
                to_graph_node(entity) for entity in LANGUAGES
            ],
            correlation.DOMAIN_LABELS["cuisine"]: [
                to_graph_node(entity) for entity in CUISINES
            ],
        }

    def __call__(self, label: str) -> list[dict[str, Any]]:
        self.labels.append(label)
        return self._by_label.get(label, [])


def reference(relationship_type: str) -> dict[str, Any]:
    """What the in-memory path computes for the fixture."""
    return correlation.rank_correlations(
        "language",
        "cuisine",
        relationship_type,
        correlation.score_correlations(
            relationship_type, LANGUAGES, CUISINES, NOW_YEAR
        ),
    )


# ── The scorers ──────────────────────────────────────────────────────────────


def test_co_occurrence_scores_jaccard_similarity_of_language_sets() -> None:
    scored = list(correlation.compute_co_occurrence(LANGUAGES, CUISINES))
    by_pair = {
        (entry["entityA"]["id"], entry["entityB"]["id"]): entry for entry in scored
    }
    assert set(by_pair) == {("lat", "roman"), ("grc", "greek")}
    # One shared id out of a one-element union.
    assert by_pair[("lat", "roman")]["score"] == 1
    assert by_pair[("lat", "roman")]["evidence"] == [
        "Shared languages: lat",
        "Jaccard similarity: 1/1",
    ]


def test_an_entity_with_no_languages_never_co_occurs() -> None:
    orphan = DomainEntity(
        id="x",
        name="X",
        domain="cuisine",
        language_ids=[],
        region=None,
        coordinates=None,
        time_start=None,
        time_end=None,
    )
    assert list(correlation.compute_co_occurrence(LANGUAGES, [orphan])) == []


def test_temporal_correlation_needs_a_start_and_scores_the_overlap() -> None:
    scored = list(
        correlation.compute_temporal_correlation(LANGUAGES, CUISINES, NOW_YEAR)
    )
    latin_roman = next(
        entry
        for entry in scored
        if (entry["entityA"]["id"], entry["entityB"]["id"]) == ("lat", "roman")
    )
    # -500..400 inside -700..600: 900 of the 1300-year span, plus a 0.05 boost
    # for the shared `lat` id.
    assert latin_roman["score"] == 0.74
    assert latin_roman["evidence"] == [
        "Temporal overlap: 900 years (-500 to 400)",
        "Shared languages: lat",
    ]


def test_an_open_ended_span_is_closed_at_now_year() -> None:
    living = DomainEntity(
        id="ita",
        name="Italian",
        domain="language",
        language_ids=["ita"],
        region=None,
        coordinates=None,
        time_start=1000,
        time_end=None,
    )
    modern = DomainEntity(
        id="pizza",
        name="Pizza",
        domain="cuisine",
        language_ids=[],
        region=None,
        coordinates=None,
        time_start=1700,
        time_end=None,
    )
    (scored,) = correlation.compute_temporal_correlation([living], [modern], NOW_YEAR)
    assert scored["evidence"] == [
        f"Temporal overlap: {NOW_YEAR - 1700} years (1700 to {NOW_YEAR})",
        "No end on record: Italian and Pizza",
    ]


def test_the_diagonal_is_dropped_on_id_and_domain_together() -> None:
    """Correlating a domain with itself is legal; only the self-pair goes."""
    scored = list(correlation.compute_co_occurrence(LANGUAGES, LANGUAGES))
    assert all(
        entry["entityA"]["id"] != entry["entityB"]["id"] for entry in scored
    )


def test_geographic_overlap_reads_distance_region_and_shared_languages() -> None:
    scored = list(correlation.compute_geographic_overlap(LANGUAGES, CUISINES))
    latin_roman = next(
        entry
        for entry in scored
        if (entry["entityA"]["id"], entry["entityB"]["id"]) == ("lat", "roman")
    )
    # Same coordinates ⇒ proximity 1, capped after the shared-language boost.
    assert latin_roman["score"] == 1
    assert latin_roman["evidence"] == [
        "Geographic distance: 0 km",
        "Shared region: Southern Europe",
        "Shared languages: lat",
    ]


@pytest.mark.parametrize(
    ("region", "score"), [("Andes", 0.5), ("South America", 0.25), ("Europe", 0.25)]
)
def test_a_continent_in_common_counts_half_what_a_region_does(
    region: str, score: float
) -> None:
    a, b = (
        DomainEntity(
            id=name,
            name=name,
            domain="cuisine",
            language_ids=[],
            region=region,
            coordinates=None,
            time_start=None,
            time_end=None,
        )
        for name in ("a", "b")
    )
    assert [e["score"] for e in correlation.compute_geographic_overlap([a], [b])] == [
        score
    ]


def test_a_pair_with_no_evidence_is_not_a_correlation() -> None:
    far = DomainEntity(
        id="far",
        name="Far",
        domain="cuisine",
        language_ids=[],
        region="Oceania",
        coordinates={"lat": -30.0, "lng": 150.0},
        time_start=None,
        time_end=None,
    )
    assert list(correlation.compute_geographic_overlap(LANGUAGES, [far])) == []


def test_ranking_sorts_descending_caps_at_fifty_and_summarizes() -> None:
    many = [
        {
            "entityA": {"id": f"a{i}", "name": "A", "domain": "language"},
            "entityB": {"id": f"b{i}", "name": "B", "domain": "cuisine"},
            "score": i / 100,
            "evidence": [],
        }
        for i in range(60)
    ]
    ranked = correlation.rank_correlations("language", "cuisine", "co-occurrence", many)
    assert len(ranked["correlations"]) == correlation.RESULT_LIMIT
    assert ranked["correlations"][0]["score"] == 0.59
    assert ranked["summary"] == (
        "Showing the top 50 of 60 co-occurrence correlations between language "
        "and cuisine domains (avg score: 0.35)."
    )


def test_a_scan_that_stopped_early_does_not_claim_a_total(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(correlation, "COUNT_LIMIT", 55)
    perfect = (
        {
            "entityA": {"id": f"a{i}", "name": "A", "domain": "language"},
            "entityB": {"id": f"b{i}", "name": "B", "domain": "cuisine"},
            "score": 1.0,
            "evidence": [],
        }
        for i in range(60)
    )
    ranked = correlation.rank_correlations(
        "language", "cuisine", "co-occurrence", perfect
    )
    assert ranked["summary"].startswith("Showing the top 50 of at least 55 ")


def test_an_empty_result_still_summarizes() -> None:
    ranked = correlation.rank_correlations("language", "music", "co-occurrence", [])
    assert ranked["correlations"] == []
    assert ranked["summary"].endswith("(avg score: 0.00).")


# ── The graph projection ─────────────────────────────────────────────────────


def test_the_projection_reads_the_canonical_node_properties() -> None:
    node = {
        "csid": "cs:language:lat",
        "labels": ["Language"],
        "name": "Latin",
        "properties": {
            "pinakes_id": "lat",
            "associated_language_ids": ["lat"],
            "region": "Southern Europe",
            "lat": 41.9,
            "lon": 12.5,
            "time_start": -700,
            "time_end": 600,
        },
    }
    assert correlation.graph_node_to_domain_entity(node, "language") == LANGUAGES[0]


def test_the_projection_falls_back_to_csid_and_drops_partial_coordinates() -> None:
    node = {
        "csid": "cs:cuisine:roman",
        "labels": ["Cuisine"],
        "name": "Roman Cuisine",
        "properties": {"lat": 41.9},  # no lon ⇒ no coordinates
    }
    assert correlation.graph_node_to_domain_entity(node, "cuisine") == DomainEntity(
        id="cs:cuisine:roman",
        name="Roman Cuisine",
        domain="cuisine",
        language_ids=[],
        region=None,
        coordinates=None,
        time_start=None,
        time_end=None,
    )


# ── Parity: the graph path equals the in-memory path ─────────────────────────


@pytest.mark.parametrize("relationship_type", correlation.RELATIONSHIP_TYPES)
def test_the_graph_path_matches_the_in_memory_path(relationship_type: str) -> None:
    from_graph = correlation.correlate_via_graph(
        "language",
        "cuisine",
        relationship_type,
        load_nodes=RecordingLoader(),
        now_year=NOW_YEAR,
    )
    expected = reference(relationship_type)
    assert from_graph == {**expected, "comparable": True}
    # Sanity: the fixture really does correlate, so this is not a trivial match.
    assert from_graph["correlations"]


def test_each_domain_is_loaded_from_its_canonical_label() -> None:
    loader = RecordingLoader()
    correlation.correlate_via_graph(
        "language", "cuisine", "co-occurrence", load_nodes=loader, now_year=NOW_YEAR
    )
    assert loader.labels == ["Language", "Cuisine"]


def test_a_domain_with_no_graph_label_is_unavailable() -> None:
    with pytest.raises(EngineUnavailable):
        correlation.correlate_via_graph(
            "music", "cuisine", "co-occurrence", load_nodes=RecordingLoader()
        )


# ── The feature flag and the degradation ─────────────────────────────────────


def _fallback() -> dict[str, Any]:
    return reference("co-occurrence")


def test_the_flag_is_off_by_default_and_reads_the_usual_truthy_words() -> None:
    enabled = correlation.is_graph_correlation_enabled
    assert enabled({}) is False
    assert enabled({"CORRELATION_GRAPH_ENABLED": "false"}) is False
    assert enabled({"CORRELATION_GRAPH_ENABLED": "true"}) is True


def test_domains_map_to_canonical_labels() -> None:
    assert correlation.graph_domain_label("civilization") == "Culture"
    assert correlation.graph_domain_label("music") is None
    assert correlation.is_graph_eligible("language", "religion") is True
    assert correlation.is_graph_eligible("language", "music") is False


def test_a_disabled_flag_never_touches_the_graph() -> None:
    loader = RecordingLoader()
    result, source = correlation.correlate_with_graph_fallback(
        "language",
        "cuisine",
        "co-occurrence",
        _fallback,
        load_nodes=loader,
        now_year=NOW_YEAR,
        env={},
    )
    assert source == "memory"
    assert loader.labels == []
    assert result == _fallback()


def test_an_ineligible_domain_never_touches_the_graph() -> None:
    loader = RecordingLoader()
    _, source = correlation.correlate_with_graph_fallback(
        "haplogroup",
        "cuisine",
        "co-occurrence",
        _fallback,
        load_nodes=loader,
        now_year=NOW_YEAR,
        env={"CORRELATION_GRAPH_ENABLED": "true"},
    )
    assert source == "memory"
    assert loader.labels == []


def test_an_enabled_eligible_query_is_served_from_the_graph() -> None:
    result, source = correlation.correlate_with_graph_fallback(
        "language",
        "cuisine",
        "co-occurrence",
        _fallback,
        load_nodes=RecordingLoader(),
        now_year=NOW_YEAR,
        env={"CORRELATION_GRAPH_ENABLED": "1"},
    )
    assert source == "graph"
    assert result == {**_fallback(), "comparable": True}


def test_an_unreachable_graph_degrades_to_the_in_memory_path() -> None:
    def unavailable(_label: str) -> list[dict[str, Any]]:
        raise EngineUnavailable("Neo4j down")

    result, source = correlation.correlate_with_graph_fallback(
        "language",
        "cuisine",
        "co-occurrence",
        _fallback,
        load_nodes=unavailable,
        now_year=NOW_YEAR,
        env={"CORRELATION_GRAPH_ENABLED": "yes"},
    )
    assert source == "memory"
    assert result == _fallback()


def test_any_other_failure_propagates_rather_than_being_masked() -> None:
    def boom(_label: str) -> list[dict[str, Any]]:
        raise RuntimeError("boom")

    with pytest.raises(RuntimeError, match="boom"):
        correlation.correlate_with_graph_fallback(
            "language",
            "cuisine",
            "co-occurrence",
            _fallback,
            load_nodes=boom,
            env={"CORRELATION_GRAPH_ENABLED": "on"},
        )


# ── The corpus loaders ───────────────────────────────────────────────────────


def write_correlation_corpus(lexicons: Path) -> None:
    (lexicons / "languages.tsv").write_text(
        "id\tname\tfamily_id\tregion\tstatus\tlatitude\tlongitude\n"
        "lat\tLatin\titalic\tSouthern Europe\thistorical\t41.9\t12.5\n"
        "grc\tAncient Greek\thellenic\tSouthern Europe\thistorical\t38.0\t23.7\n"
        # No family_id ⇒ not a language.
        "xxx\tOrphan\t\tNowhere\tliving\t0\t0\n",
        encoding="utf-8",
    )
    (lexicons / "cuisines.tsv").write_text(
        "id\tname\tregion\tcoordinates\tassociated_language_ids\ttime_origin\ttime_end\n"
        'roman\tRoman Cuisine\tSouthern Europe\t{"lat": 41.9, "lng": 12.5}\t'
        '["lat"]\t-500\t400\n'
        # A blank coordinate cell is the origin, not nothing — see corpus.py.
        "nowhere\tNowhere Cuisine\t\t\t[]\tnull\tnull\n",
        encoding="utf-8",
    )


def test_the_language_loader_keeps_a_row_with_no_family(
    isolated_data_trees: dict[str, Path],
) -> None:
    lexicons = isolated_data_trees["lexicons"]
    write_correlation_corpus(lexicons)
    entities = correlation.load_domain("language", lexicons)
    assert [entity.id for entity in entities] == ["lat", "grc", "xxx"]
    assert entities[0].coordinates == {"lat": 41.9, "lng": 12.5}
    # A language's only "associated language" is itself.
    assert entities[0].language_ids == ["lat"]


def test_a_blank_coordinate_cell_is_no_place(
    isolated_data_trees: dict[str, Path],
) -> None:
    lexicons = isolated_data_trees["lexicons"]
    write_correlation_corpus(lexicons)
    nowhere = next(
        entity
        for entity in correlation.load_domain("cuisine", lexicons)
        if entity.id == "nowhere"
    )
    assert nowhere.coordinates is None
    # The literal "null" cell is the corpus's absent-year sentinel.
    assert nowhere.time_start is None


def test_an_unknown_domain_loads_nothing(tmp_path: Path) -> None:
    assert correlation.load_domain("not-a-domain", tmp_path) == []


# ── The routes ───────────────────────────────────────────────────────────────


def test_correlate_answers_from_the_in_memory_path_by_default(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    write_correlation_corpus(isolated_data_trees["lexicons"])
    response = unbuilt_client.post(
        "/api/cross-domain/correlate",
        json={
            "domainA": "language",
            "domainB": "cuisine",
            "relationshipType": "co-occurrence",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "memory"
    assert payload["domainA"] == "language"
    assert payload["correlations"][0]["entityA"]["id"] == "lat"
    assert payload["summary"].startswith("Found 1 co-occurrence correlations")


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"domainA": "language"},
        {"domainA": "language", "domainB": "cuisine"},
        {"domainA": "", "domainB": "cuisine", "relationshipType": "co-occurrence"},
        [1, 2, 3],
    ],
)
def test_a_missing_field_is_a_400_naming_all_three(
    unbuilt_client: TestClient, body: Any
) -> None:
    response = unbuilt_client.post("/api/cross-domain/correlate", json=body)
    assert response.status_code == 400
    assert response.json() == {
        "message": "Missing required fields: domainA, domainB, relationshipType"
    }


def test_ranking_stops_once_nothing_can_beat_what_it_holds() -> None:
    """Languages against languages is 75 million pairs, and once ran out of memory."""
    taken = 0

    def endless() -> Any:
        nonlocal taken
        while True:
            taken += 1
            yield {"score": 1.0 if taken % 2 else 0.5, "n": taken}

    ranked = correlation.rank_correlations("a", "b", "geographic-overlap", endless())
    assert [entry["n"] for entry in ranked["correlations"]] == list(range(1, 100, 2))
    assert taken == correlation.COUNT_LIMIT


def test_the_live_corpus_answers_every_prebuilt_query(
    unbuilt_client: TestClient,
) -> None:
    """They once came back empty."""
    payload = unbuilt_client.get("/api/cross-domain/prebuilt-queries").json()
    assert payload["count"] == len(payload["queries"]) == 3
    for query in payload["queries"]:
        asked = query["request"]
        answer = correlation.query_correlation(
            asked["domainA"],
            asked["domainB"],
            asked["relationshipType"],
            LIVE_LEXICONS,
        )
        assert len(answer["correlations"]) >= 10, query["id"]


# ── The graph read behind it ─────────────────────────────────────────────────


def test_nodes_by_label_matches_on_the_label_and_projects_each_node(
    fake_graph: Any,
) -> None:
    """`graph.nodes_by_label` is the one engine read not addressed by csid."""
    node = FakeNode(
        "4:n:1",
        ["Language", "Entity"],
        {"csid": "cs:language:lat", "name": "Latin", "pinakes_id": "lat"},
    )
    driver = fake_graph(lambda _cypher, _params: FakeResult([{"n": node}], ["n"]))

    assert engine_graph.nodes_by_label("Language") == [
        {
            "csid": "cs:language:lat",
            "labels": ["Language", "Entity"],
            "name": "Latin",
            "properties": {"pinakes_id": "lat"},
        }
    ]
    ((cypher, _params),) = driver.queries
    assert cypher == "MATCH (n:`Language`) RETURN n"


def test_a_label_that_is_not_an_identifier_never_reaches_cypher(
    fake_graph: Any,
) -> None:
    """A `:LABEL` has no parameter slot, so refusing the string is the defence."""
    driver = fake_graph(lambda _cypher, _params: FakeResult([], ["n"]))
    with pytest.raises(EngineFailure):
        engine_graph.nodes_by_label("Language` ) DETACH DELETE n //")
    assert driver.queries == []


def test_dated_languages_and_placed_civilizations_can_be_compared(
    tmp_path: Path,
) -> None:
    (tmp_path / "languages.tsv").write_text(
        "id\tname\tfamily_id\tregion\tlatitude\tlongitude\ttime_origin\ttime_end\n"
        "lat\tLatin\tital\tEurope\t41.9\t12.5\t-700\t600\n"
        "new\tUndated\tital\tEurope\t41.9\t12.5\t\t\n",
        encoding="utf-8",
    )
    (tmp_path / "civilizations.tsv").write_text(
        "id\tname\ttime_period_start\ttime_period_end\tassociated_language_ids\n"
        'rome\tRome\t-27\t476\t["lat"]\n'
        "nowhere\tNowhere\t\t\t[]\n",
        encoding="utf-8",
    )
    ring = [[12, 41], [13, 41], [13, 42], [12, 42]]
    (tmp_path / "civilization-boundaries.tsv").write_text(
        "id\tcivilization_id\tgeometry\ttime_period_start\ttime_period_end\n"
        f"b\trome\t{json.dumps({'type': 'Polygon', 'coordinates': [ring]})}\t\t\n",
        encoding="utf-8",
    )

    def found(tie: str) -> list[tuple[str, str]]:
        result = correlation.query_correlation(
            "language", "civilization", tie, tmp_path
        )
        return [
            (match["entityA"]["id"], match["entityB"]["id"])
            for match in result["correlations"]
        ]

    assert found("temporal-correlation") == [("lat", "rome")]
    assert sorted(found("geographic-overlap")) == [("lat", "rome"), ("new", "rome")]


def test_a_shared_language_alone_places_nothing_near_anything() -> None:
    def record(identifier: str) -> correlation.DomainEntity:
        return correlation.DomainEntity(
            id=identifier,
            name=identifier,
            domain="religion",
            language_ids=["gle", "cym"],
            region=None,
            coordinates=None,
            time_start=None,
            time_end=None,
        )

    a, b = record("a"), record("b")
    assert list(correlation.compute_geographic_overlap([a], [b])) == []


@pytest.mark.parametrize(
    ("a", "b", "both"),
    [
        ("East Asia", "East Asia", ("East Asia", False)),
        ("East Asia", "Southeast Asia", None),
        ("East Africa", "Africa", ("Africa", True)),
        ("Africa;Eurasia", "West Africa / Sahel", ("Africa", True)),
        ("Veracruz, Mexico", "Puebla, Mexico", ("Mexico", False)),
        ("Guinea", "Papua New Guinea", None),
        ("North America", "North America", ("North America", True)),
        ("Western North America", "North America", ("North America", True)),
        ("Oceania", "Oceania", ("Oceania", True)),
        (None, "Africa", None),
        ("", "Africa", None),
    ],
)
def test_a_region_is_shared_only_when_both_places_are_in_it(
    a: str | None, b: str | None, both: tuple[str, bool] | None
) -> None:
    assert correlation.shared_region(a, b) == both
    assert correlation.shared_region(b, a) == both


def test_a_civilization_stands_where_it_first_was(tmp_path: Path) -> None:
    (tmp_path / "civilizations.tsv").write_text(
        "id\tname\nsafavid\tSafavid Empire\n", encoding="utf-8"
    )
    rows = [("late", 60, 1722), ("early", 48, 1501), ("later", 70, 1800)]
    (tmp_path / "civilization-boundaries.tsv").write_text(
        "id\tcivilization_id\tgeometry\ttime_period_start\n"
        + "".join(
            f"{name}\tsafavid\t"
            f"{json.dumps({'type': 'Polygon', 'coordinates': [[[lng, 38]]]})}\t{year}\n"
            for name, lng, year in rows
        ),
        encoding="utf-8",
    )
    [safavid] = correlation.load_domain("civilization", tmp_path)
    assert safavid.coordinates == {"lat": 38, "lng": 48}


def _names_the_places(
    match: dict[str, Any], places: dict[tuple[str, str], str]
) -> None:
    """A distance does not say what is near what, nor a place alone whose it is."""
    if any(line.startswith("Shared region: ") for line in match["evidence"]):
        return
    said = "; ".join(
        f"{end['name']} (capital {place})"
        if end["domain"] == "civilization"
        else f"{end['name']} in {place.replace(';', ',')}"
        for end in (match["entityA"], match["entityB"])
        if (place := places[end["domain"], end["id"]])
    )
    assert not said or f"Places: {said}" in match["evidence"]


def test_every_pair_in_the_corpus_is_answered_or_said_not_to_compare() -> None:
    lexicons = repo_root() / LEXICONS_RELPATH
    regions = {
        (entity.domain, entity.id): entity.region or ""
        for kind in correlation.DOMAIN_TYPES
        for entity in correlation.load_domain(kind, lexicons)
    }
    places = regions | {
        ("civilization", entity.id): entity.seat or ""
        for entity in correlation.load_domain("civilization", lexicons)
    }
    for a, b in itertools.combinations(correlation.DOMAIN_TYPES, 2):
        for tie in correlation.RELATIONSHIP_TYPES:
            answer = correlation.query_correlation(a, b, tie, lexicons)
            assert bool(answer["correlations"]) is answer["comparable"], (a, b, tie)
            for match in answer["correlations"]:
                ends = (match["entityA"], match["entityB"])
                for line in match["evidence"]:
                    if line.startswith("Shared region: "):
                        name = line.removeprefix("Shared region: ")
                        assert all(name in regions[e["domain"], e["id"]] for e in ends)
                if tie == "geographic-overlap":
                    _names_the_places(match, places)
