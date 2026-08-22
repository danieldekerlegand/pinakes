"""Hermetic selection proofs for the full-corpus loader."""

from pathlib import Path
from runpy import run_path


LOADER = run_path(Path(__file__).with_name("wikibase-load-slice.py"))


def write_export(root: Path) -> None:
    (root / "nodes").mkdir(parents=True)
    (root / "edges").mkdir()
    (root / "nodes" / "language.tsv").write_text(
        "csid:ID\tname\ncs:language:a\tAlpha\n", encoding="utf-8"
    )
    (root / "nodes" / "culture.tsv").write_text(
        "csid:ID\tname\ncs:culture:b\tBeta\n", encoding="utf-8"
    )
    (root / "edges" / "descended-from.tsv").write_text(
        ":START_ID\t:END_ID\t:TYPE\ncs:language:a\tcs:culture:b\tDESCENDS_FROM\n",
        encoding="utf-8",
    )


def test_full_selection_contains_all_resolved_nodes_and_edges(tmp_path: Path) -> None:
    export = tmp_path / "corpus"
    write_export(export)

    nodes, edges = LOADER["build_slice"](export, full=True)

    assert set(nodes) == {"cs:language:a", "cs:culture:b"}
    assert len(edges) == 1


def test_default_selection_remains_the_assessment_slice(tmp_path: Path) -> None:
    export = tmp_path / "corpus"
    write_export(export)

    nodes, edges = LOADER["build_slice"](export)

    assert set(nodes) == {"cs:language:a"}
    assert len(edges) == 0
