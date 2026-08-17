"""Tests for running emitted rule programs through Soufflé."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from pinakes_engine.datalog import Fact
from pinakes_engine.datalog.export import Engine, export_dataset
from pinakes_engine.datalog.materialize import MaterializationSummary
from pinakes_engine.datalog.rules import Rule
from pinakes_engine.datalog.souffle import write_souffle_program
from pinakes_engine.datalog.souffle_materialize import materialize_souffle

RULE = Rule(
    name="ancestor",
    intent="",
    example="",
    depends=("descends_from",),
    clauses=(
        "ancestor(X, Y) :- descends_from(X, Y).",
        "ancestor(X, Y) :- descends_from(X, Z), ancestor(Z, Y).",
    ),
)
FACTS = [
    Fact("descends_from", ("a", "b")),
    Fact("descends_from", ("b", "c")),
]


def test_souffle_materialization_summarizes_engine_outputs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    program_dir = tmp_path / "program"
    output_dir = tmp_path / "output"
    write_souffle_program(program_dir, FACTS, (RULE,))

    def fake_run(program: Path, output: Path, *, souffle: str) -> None:
        assert program == program_dir
        assert souffle == "fake-souffle"
        output.mkdir()
        (output / "ancestor.csv").write_text("a\tb\na\tc\nb\tc\n", encoding="utf-8")

    monkeypatch.setattr(
        "pinakes_engine.datalog.souffle_materialize.run_souffle", fake_run
    )
    execution = materialize_souffle(
        program_dir,
        FACTS,
        (RULE,),
        souffle="fake-souffle",
        output_dir=output_dir,
    )

    assert execution.summary == MaterializationSummary(
        base_relations={"descends_from": 2},
        derived_relations={"ancestor": 3},
    )
    assert execution.runtime_seconds >= 0


def test_export_accepts_a_custom_rule_library(tmp_path: Path) -> None:
    source = Path(__file__).parent / "fixtures" / "datalog"
    dataset = tmp_path / "data"
    (dataset / "nodes").mkdir(parents=True)
    (dataset / "edges").mkdir()
    shutil.copy(source / "nodes.tsv", dataset / "nodes" / "nodes.tsv")
    shutil.copy(source / "edges.tsv", dataset / "edges" / "edges.tsv")

    program_dir = tmp_path / "program"
    export_dataset(
        dataset,
        program_dir,
        (Engine.SOUFFLE,),
        include_rules=True,
        rule_library=(RULE,),
    )
    program = (program_dir / "graph.dl").read_text(encoding="utf-8")
    assert "ancestor(X, Y) :- descends_from(X, Y)." in program
    assert "contemporary(X, Y) :-" not in program
