"""Behaviour of the ported `/api/ai-review` group (pinakes:60 US-1).

The coverage that moved with the code out of `server/routes/ai-review.test.ts`.
The promotion is exercised for real — a row genuinely lands in a TSV — against
the temp corpus `isolated_data_trees` redirects to. Never the live one: a fixture
row in `data/source/lexicons/` is visible to every other reader of it, and the
resulting failure lands somewhere unrelated (`server/CLAUDE.md`).
"""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from pinakes.contributions import ai_review

DRAFT: dict[str, Any] = {
    "entityType": "civilization",
    "action": "add",
    "entityData": {
        "name": "AItlantis",
        "description": "an AI-drafted civ",
        "timePeriodStart": -3000,
        "aiGenerated": True,
        "source": "text-extractor",
        "perFieldConfidence": {"name": 0.9, "description": 0.3},
    },
    "sources": [{"title": "extracted"}],
    "confidence": 60,
}


def queue_draft(client: TestClient, **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {**DRAFT, **overrides}
    response = client.post("/api/contributions", json=payload)
    assert response.status_code == 201, response.text
    contribution: dict[str, Any] = response.json()["contribution"]
    return contribution


#: A decision on every field of `DRAFT`; approval takes nothing less.
ACCEPT_ALL: dict[str, Any] = {
    field: {"decision": "accept"}
    for field in ("name", "description", "timePeriodStart")
}


def queue_plain(client: TestClient) -> dict[str, Any]:
    """A hand-written contribution — not an AI draft."""
    response = client.post(
        "/api/contributions",
        json={
            "entityType": "civilization",
            "action": "add",
            "entityData": {"name": "Handmade"},
            "sources": [{"title": "a book"}],
            "confidence": 80,
        },
    )
    assert response.status_code == 201
    body: dict[str, Any] = response.json()["contribution"]
    return body


# ── Listing and projecting ───────────────────────────────────────────────────


def test_only_ai_drafts_are_listed(unbuilt_client: TestClient) -> None:
    draft = queue_draft(unbuilt_client)
    queue_plain(unbuilt_client)

    body = unbuilt_client.get("/api/ai-review").json()
    assert body["total"] == 1
    assert [d["id"] for d in body["drafts"]] == [draft["id"]]


def test_a_draft_is_projected_field_by_field_with_confidence(
    unbuilt_client: TestClient,
) -> None:
    draft = queue_draft(unbuilt_client)
    view = unbuilt_client.get(f"/api/ai-review/{draft['id']}").json()

    assert view["aiSource"] == "text-extractor"
    assert view["overallConfidence"] == 60
    assert view["promotable"] is True

    fields = {field["field"]: field for field in view["fields"]}
    assert set(fields) == {"name", "description", "timePeriodStart"}, (
        "metadata keys are not reviewable content"
    )
    assert fields["name"]["confidence"] == 0.9
    assert fields["name"]["lowConfidence"] is False
    assert fields["description"]["lowConfidence"] is True
    assert fields["timePeriodStart"]["confidence"] is None


def test_an_unreviewed_draft_carries_no_reviewer_keys(
    unbuilt_client: TestClient,
) -> None:
    draft = queue_draft(unbuilt_client)
    view = unbuilt_client.get(f"/api/ai-review/{draft['id']}").json()
    for absent in ("reviewer", "reviewedAt", "promotion"):
        assert absent not in view


def test_a_non_ai_contribution_is_a_404(unbuilt_client: TestClient) -> None:
    plain = queue_plain(unbuilt_client)
    response = unbuilt_client.get(f"/api/ai-review/{plain['id']}")
    assert response.status_code == 404
    assert response.json() == {"message": f"AI draft '{plain['id']}' not found"}


def test_an_unknown_draft_is_a_404(unbuilt_client: TestClient) -> None:
    assert unbuilt_client.get("/api/ai-review/nope").status_code == 404


# ── Reviewing ────────────────────────────────────────────────────────────────


def test_approving_promotes_the_accepted_draft_into_the_lexicon(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={"decision": "approved", "reviewer": "curator", "fields": ACCEPT_ALL},
    )
    assert response.status_code == 200, response.text
    view = response.json()
    assert view["status"] == "approved"
    assert view["reviewer"] == "curator"
    assert view["promotion"]["file"] == "civilizations.tsv"
    assert view["promotion"]["targetId"] == "aitlantis"

    lexicon = isolated_data_trees["lexicons"] / "civilizations.tsv"
    header, row = lexicon.read_text(encoding="utf-8").splitlines()
    cells = dict(zip(header.split("\t"), row.split("\t"), strict=True))
    assert cells["id"] == "aitlantis"
    assert cells["name"] == "AItlantis"
    assert cells["time_period_start"] == "-3000", "an integer year keeps no decimal"
    assert cells["sources"] == json.dumps(
        ["AI-extracted via text-extractor; reviewed by curator"], separators=(",", ":")
    )


def test_the_promotion_is_recorded_in_the_provenance_ledger(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    """Provenance is uniform across targets whose own columns are not."""
    draft = queue_draft(unbuilt_client)
    unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={"decision": "approved", "reviewer": "curator", "fields": ACCEPT_ALL},
    )
    ledger = isolated_data_trees["lexicons"] / ai_review.PROVENANCE_LEDGER
    header, row = ledger.read_text(encoding="utf-8").splitlines()
    cells = dict(zip(header.split("\t"), row.split("\t"), strict=True))
    assert cells["contribution_id"] == draft["id"]
    assert cells["ai_source"] == "text-extractor"
    assert cells["reviewer"] == "curator"
    assert cells["target_id"] == "aitlantis"


def test_a_repeated_name_gets_a_suffixed_id(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    for _ in range(2):
        draft = queue_draft(unbuilt_client)
        unbuilt_client.patch(
            f"/api/ai-review/{draft['id']}",
            json={"decision": "approved", "reviewer": "curator", "fields": ACCEPT_ALL},
        )
    rows = (
        (isolated_data_trees["lexicons"] / "civilizations.tsv")
        .read_text(encoding="utf-8")
        .splitlines()[1:]
    )
    assert [row.split("\t")[0] for row in rows] == ["aitlantis", "aitlantis-2"]


def test_a_field_edit_is_what_lands_in_the_corpus(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    view = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={
            "decision": "approved",
            "reviewer": "curator",
            "fields": {
                **ACCEPT_ALL,
                "name": {"decision": "edit", "value": "Atlantis"},
                "description": {"decision": "reject"},
            },
        },
    ).json()
    assert view["promotion"]["targetId"] == "atlantis"

    row = (
        (isolated_data_trees["lexicons"] / "civilizations.tsv")
        .read_text(encoding="utf-8")
        .splitlines()[1]
    )
    assert "Atlantis" in row
    assert "an AI-drafted civ" not in row, "a rejected field is not promoted"


def test_rejecting_a_required_field_is_a_400_that_wrote_nothing(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={
            "decision": "approved",
            "reviewer": "curator",
            "fields": {**ACCEPT_ALL, "name": {"decision": "reject"}},
        },
    )
    assert response.status_code == 400
    assert response.json()["message"] == "Cannot approve draft"
    assert response.json()["errors"] == [
        "Required field 'name' was rejected or is empty"
    ]
    assert list(isolated_data_trees["lexicons"].glob("*.tsv")) == []


def test_a_decision_naming_an_unknown_field_is_a_400(
    unbuilt_client: TestClient,
) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={
            "decision": "approved",
            "reviewer": "curator",
            "fields": {"nope": {"decision": "accept"}},
        },
    )
    assert response.status_code == 400
    assert "Unknown field 'nope'" in response.json()["message"]


def test_approval_waits_for_a_decision_on_every_field(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={
            "decision": "approved",
            "reviewer": "curator",
            "fields": {"name": {"decision": "accept"}, "description": {}},
        },
    )
    assert response.status_code == 400
    assert response.json()["errors"] == [
        "'description' has no decision",
        "'timePeriodStart' has no decision",
    ]
    assert list(isolated_data_trees["lexicons"].glob("*.tsv")) == []


def test_a_non_promotable_type_cannot_be_approved(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    """`historical-figure` is reviewable but has no TSV of its own — approving it
    is a 400, not a silent write into the wrong file."""
    draft = queue_draft(
        unbuilt_client,
        entityType="historical-figure",
        entityData={"name": "Someone", "aiGenerated": True, "source": "text-extractor"},
    )
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={
            "decision": "approved",
            "reviewer": "curator",
            "fields": {"name": {"decision": "accept"}},
        },
    )
    assert response.status_code == 400
    assert "No TSV promotion target" in response.json()["message"]
    assert list(isolated_data_trees["lexicons"].glob("*.tsv")) == []


def test_rejecting_a_draft_promotes_nothing(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    view = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={"decision": "rejected", "reviewer": "curator", "note": "hallucinated"},
    ).json()
    assert view["status"] == "rejected"
    assert "promotion" not in view
    assert list(isolated_data_trees["lexicons"].glob("*.tsv")) == []


def test_a_missing_reviewer_is_a_400(unbuilt_client: TestClient) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}", json={"decision": "approved"}
    )
    assert response.status_code == 400
    assert response.json()["message"] == "reviewer is required"


def test_a_bad_decision_is_a_400(unbuilt_client: TestClient) -> None:
    draft = queue_draft(unbuilt_client)
    response = unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}", json={"decision": "maybe", "reviewer": "c"}
    )
    assert response.status_code == 400
    assert response.json()["message"] == "decision must be 'approved' or 'rejected'"


def test_a_promotion_is_logged_into_the_changelog(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    unbuilt_client.patch(
        f"/api/ai-review/{draft['id']}",
        json={"decision": "approved", "reviewer": "curator", "fields": ACCEPT_ALL},
    )
    entries = [
        json.loads(file.read_text(encoding="utf-8"))
        for file in isolated_data_trees["changelog"].glob("*.json")
    ]
    logged = next(e for e in entries if e["contributionId"] == draft["id"])
    assert logged["source"] == "ai-review"
    assert logged["changeType"] == "added"
    assert logged["targetFile"] == "civilizations.tsv"
    assert logged["entityName"] == "AItlantis"
    assert logged["reviewer"] == "curator"


# ── The promotion primitives ─────────────────────────────────────────────────


def test_slugify_matches_the_corpus_id_form() -> None:
    assert ai_review.slugify("Minoan Crete") == "minoan-crete"
    assert ai_review.slugify("Çatalhöyük") == "catalhoyuk"
    assert ai_review.slugify("!!!") == "entity"


def test_a_coordinate_cell_is_the_corpus_json_shape(tmp_path: Path) -> None:
    promotion = ai_review.promote_contribution(
        contribution_id="c1",
        entity_type="archaeological-site",
        accepted_data={"name": "Dig", "coordinates": {"lat": 35.5, "lng": 24.1}},
        reviewer="curator",
        ai_source="url-extractor",
        overall_confidence=42,
        lexicons_dir=tmp_path,
        now="2026-08-05T00:00:00.000Z",
    )
    assert promotion["targetId"] == "dig"
    header, row = (
        (tmp_path / "archaeological-sites.tsv").read_text(encoding="utf-8").splitlines()
    )
    cells = dict(zip(header.split("\t"), row.split("\t"), strict=True))
    assert cells["coordinates"] == '{"lat":35.5,"lng":24.1}'
    assert cells["confidence"] == "42"


def test_a_tab_in_a_cell_cannot_split_the_row(tmp_path: Path) -> None:
    """A TSV has no quoting, so a stray tab would silently become a new column."""
    ai_review.append_row(
        tmp_path / "t.tsv", ("id", "name"), {"id": "x", "name": "a\tb\nc"}
    )
    row = (tmp_path / "t.tsv").read_text(encoding="utf-8").splitlines()[1]
    assert row == "x\ta b c"


def test_a_promoted_row_fits_the_files_own_columns(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    path = isolated_data_trees["lexicons"] / "civilizations.tsv"
    path.write_text("name\tid\tlicense\tsources\n", encoding="utf-8")
    draft = queue_draft(unbuilt_client)
    _review(unbuilt_client, draft["id"], ACCEPT_ALL)
    name, target_id, licence, sources = path.read_text("utf-8").splitlines()[1].split(
        "\t"
    )
    assert (name, target_id, licence) == ("AItlantis", "aitlantis", "")
    assert "reviewed by curator" in sources


@pytest.mark.parametrize(
    ("written", "held"), [("500 BC", "-500"), (" -500 ", "-500"), ("1200", "1200")]
)
def test_a_year_is_written_as_the_corpus_counts_it(
    unbuilt_client: TestClient,
    isolated_data_trees: dict[str, Path],
    written: str,
    held: str,
) -> None:
    draft = queue_draft(
        unbuilt_client,
        entityData={"name": "X", "timePeriodStart": 1, "aiGenerated": True},
    )
    fields = {
        "name": {"decision": "accept"},
        "timePeriodStart": {"decision": "edit", "value": written},
    }
    assert _review(unbuilt_client, draft["id"], fields).status_code == 200
    path = isolated_data_trees["lexicons"] / "civilizations.tsv"
    header, row = (line.split("\t") for line in path.read_text("utf-8").splitlines())
    assert row[header.index("time_period_start")] == held


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("timePeriodStart", "abc"),
        ("timePeriodStart", "nan"),
        ("timePeriodStart", [1]),
        ("timePeriodStart", 1e999),
        ("timePeriodStart", True),
        ("timePeriodStart", "-500 CE"),
        ("name", ["a"]),
        ("name", 0),
        ("name", "x" * 400),
    ],
)
def test_no_other_year_or_name_reaches_the_corpus(field: str, value: Any) -> None:
    draft = {"id": "c", "entityData": {"name": "X", "timePeriodStart": 1}}
    with pytest.raises(ai_review.AiReviewError):
        ai_review.apply_field_reviews(
            draft, {field: {"decision": "edit", "value": value}}
        )


def test_a_draft_that_ends_before_it_starts_is_refused() -> None:
    errors = ai_review.validate_accepted_draft(
        "civilization", {"name": "X", "timePeriodStart": 300, "timePeriodEnd": -500}
    )
    assert errors == ["The start year 300 is later than the end year -500"]


@pytest.mark.parametrize("decision", ["approved", "rejected"])
def test_the_contributions_queue_leaves_ai_drafts_to_this_one(
    unbuilt_client: TestClient, decision: str
) -> None:
    draft = queue_draft(unbuilt_client)
    url = f"/api/contributions/{draft['id']}"
    refused = unbuilt_client.patch(f"{url}/review", json={"decision": decision})
    assert refused.status_code == 409
    assert unbuilt_client.get(url).json()["status"] == "pending"


def test_a_draft_is_reviewed_once(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    assert _review(unbuilt_client, draft["id"], ACCEPT_ALL).status_code == 200
    assert _review(unbuilt_client, draft["id"], ACCEPT_ALL).status_code == 409
    again = _review(unbuilt_client, draft["id"], {}, decision="rejected")
    assert again.status_code == 409
    path = isolated_data_trees["lexicons"] / "civilizations.tsv"
    assert len(path.read_text(encoding="utf-8").splitlines()) == 2


def test_an_edit_needs_a_value(unbuilt_client: TestClient) -> None:
    draft = queue_draft(unbuilt_client)
    fields = {**ACCEPT_ALL, "description": {"decision": "edit"}}
    assert _review(unbuilt_client, draft["id"], fields).status_code == 400


@pytest.mark.parametrize("text", ["12.5, 30", '{"lat":12.5,"lng":30}'])
def test_edited_coordinates_are_kept(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path], text: str
) -> None:
    data = {
        "name": "Dig",
        "coordinates": {"lat": 1, "lng": 2},
        "aiGenerated": True,
        "source": "text-extractor",
    }
    draft = queue_draft(
        unbuilt_client, entityType="archaeological-site", entityData=data
    )
    bad = {
        "name": {"decision": "accept"},
        "coordinates": {"decision": "edit", "value": "somewhere"},
    }
    assert _review(unbuilt_client, draft["id"], bad).status_code == 400
    bad["coordinates"]["value"] = text
    assert _review(unbuilt_client, draft["id"], bad).status_code == 200
    path = isolated_data_trees["lexicons"] / "archaeological-sites.tsv"
    cells = path.read_text(encoding="utf-8").splitlines()[1].split("\t")
    assert json.loads(cells[2]) == {"lat": 12.5, "lng": 30}


@pytest.mark.parametrize(
    "value",
    [
        "nan, 3",
        "  ",
        "91, 0",
        {"lat": 999, "lng": 3},
        [1, 2],
        {"lat": "1", "lng": "2"},
        7,
    ],
)
def test_no_other_coordinates_reach_the_corpus(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path], value: Any
) -> None:
    data = {
        "name": "Dig",
        "coordinates": {"lat": 1, "lng": 2},
        "aiGenerated": True,
        "source": "text-extractor",
    }
    draft = queue_draft(
        unbuilt_client, entityType="archaeological-site", entityData=data
    )
    fields = {
        "name": {"decision": "accept"},
        "coordinates": {"decision": "edit", "value": value},
    }
    assert _review(unbuilt_client, draft["id"], fields).status_code == 400
    assert not (isolated_data_trees["lexicons"] / "archaeological-sites.tsv").exists()


def test_a_field_the_file_cannot_hold_is_not_dropped_in_silence(
    unbuilt_client: TestClient,
) -> None:
    data = {
        "name": "Kush",
        "coordinates": {"lat": 18.5, "lng": 31.8},
        "aiGenerated": True,
        "source": "text-extractor",
    }
    draft = queue_draft(unbuilt_client, entityData=data)
    accept = {"decision": "accept"}
    fields = {"name": accept, "coordinates": accept}
    refused = _review(unbuilt_client, draft["id"], fields)
    assert refused.status_code == 400
    assert "cannot hold 'coordinates'" in refused.json()["errors"][0]
    fields["coordinates"] = {"decision": "reject"}
    assert _review(unbuilt_client, draft["id"], fields).status_code == 200


def test_two_approvals_at_once_write_one_row(
    unbuilt_client: TestClient, isolated_data_trees: dict[str, Path]
) -> None:
    draft = queue_draft(unbuilt_client)
    with ThreadPoolExecutor(4) as pool:
        answers = pool.map(
            lambda _: _review(unbuilt_client, draft["id"], ACCEPT_ALL).status_code,
            range(4),
        )
        assert sorted(answers) == [200, 409, 409, 409]
    path = isolated_data_trees["lexicons"] / "civilizations.tsv"
    assert len(path.read_text(encoding="utf-8").splitlines()) == 2


def _review(
    client: TestClient, draft: str, fields: Any, decision: str = "approved"
) -> Any:
    return client.patch(
        f"/api/ai-review/{draft}",
        json={"decision": decision, "reviewer": "curator", "fields": fields},
    )


def test_confirmations_do_not_approve_a_draft(unbuilt_client: TestClient) -> None:
    draft = queue_draft(unbuilt_client)
    url = f"/api/contributions/{draft['id']}"
    for reviewer in ("one", "two", "three"):
        refused = unbuilt_client.post(f"{url}/confirm", json={"reviewer": reviewer})
        assert refused.status_code == 409
    assert unbuilt_client.get(url).json()["status"] == "pending"
