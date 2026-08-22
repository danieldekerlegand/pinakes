"""Hermetic proofs for the Wikibase import plan."""

from __future__ import annotations

from pathlib import Path

import pytest

from infra.wikibase_import import (
    ImportEntity,
    ImportStatement,
    load_checkpoint,
    plan_import,
    resumable_plan,
    save_checkpoint,
    state_digest,
)


def entity(csid: str, value: str, rank: str = "normal") -> ImportEntity:
    return ImportEntity(
        csid, (ImportStatement("name", value, (("source", "fixture"),), rank),)
    )


def test_unchanged_corpus_is_a_noop() -> None:
    corpus = {"cs:language:a": entity("cs:language:a", "Alpha")}
    plan = plan_import(corpus.values(), corpus)
    assert plan.edits == 0
    assert plan.statement_changes == 0


def test_changed_corpus_contains_only_add_update_and_deprecate_delta() -> None:
    old = {
        "cs:language:a": entity("cs:language:a", "Alpha"),
        "cs:language:removed": entity("cs:language:removed", "Gone"),
    }
    new = {
        "cs:language:a": entity("cs:language:a", "Alfa"),
        "cs:language:added": entity("cs:language:added", "Added"),
    }
    plan = plan_import(new.values(), old)
    assert [item.csid for item in plan.creates] == ["cs:language:added"]
    assert [item.csid for item in plan.updates] == ["cs:language:a"]
    assert [item.csid for item in plan.deprecations] == ["cs:language:removed"]
    assert plan.deprecations[0].statements[0].rank == "deprecated"


def test_checkpoint_resumes_and_rejects_changed_corpus(tmp_path: Path) -> None:
    corpus = {"cs:language:a": entity("cs:language:a", "Alpha")}
    digest = state_digest(corpus)
    checkpoint = tmp_path / "checkpoint.json"
    save_checkpoint(checkpoint, digest, ["cs:language:a"])
    assert load_checkpoint(checkpoint, digest) == {"cs:language:a"}
    plan = plan_import(corpus.values(), {})
    assert resumable_plan(plan, load_checkpoint(checkpoint, digest)).edits == 0
    with pytest.raises(ValueError, match="different corpus"):
        load_checkpoint(checkpoint, state_digest({}))
