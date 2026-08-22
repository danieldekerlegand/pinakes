"""Reproducibility and statement-fidelity tests for Wikibase read indexes."""

from pathlib import Path

import duckdb

from pinakes_engine.derived_indexes import fingerprint, rebuild_indexes
from pinakes_engine.wikibase_import import ImportEntity, ImportStatement


def snapshot() -> dict[str, ImportEntity]:
    return {
        "cs:language:alpha": ImportEntity(
            "cs:language:alpha",
            (
                ImportStatement(
                    "name",
                    "Alpha",
                    (("source", "wikibase"),),
                    "normal",
                    (("point-in-time", "2020"),),
                ),
                ImportStatement("name", "Old Alpha", (), "deprecated"),
            ),
        )
    }


def test_same_store_state_has_same_counts_and_fingerprint(tmp_path: Path) -> None:
    first = rebuild_indexes(snapshot(), tmp_path / "first")
    second = rebuild_indexes(snapshot(), tmp_path / "second")

    assert (first.node_count, first.edge_count) == (
        second.node_count,
        second.edge_count,
    )
    assert first.fingerprint == second.fingerprint == fingerprint(snapshot())
    assert first.neo4j_bytes == second.neo4j_bytes
    assert first.duckdb_bytes == second.duckdb_bytes
    assert first.wall_seconds >= 0
    assert first.duckdb_bytes > 0


def test_qualifiers_and_rank_are_queryable_and_deprecated_is_not_active(
    tmp_path: Path,
) -> None:
    rebuild_indexes(snapshot(), tmp_path)
    connection = duckdb.connect(
        str(tmp_path / "duckdb" / "index.duckdb"), read_only=True
    )
    try:
        rows = connection.execute(
            "SELECT rank, qualifiers, references_json FROM statements ORDER BY rank"
        ).fetchall()
        assert rows == [
            ("deprecated", "[]", "[]"),
            ("normal", '[["point-in-time","2020"]]', '[["source","wikibase"]]'),
        ]
        assert connection.execute(
            "SELECT COUNT(*) FROM active_statements"
        ).fetchone() == (1,)
    finally:
        connection.close()


def test_rebuild_report_names_non_deterministic_timing(tmp_path: Path) -> None:
    rebuild_indexes(snapshot(), tmp_path)
    report = (tmp_path / "rebuild-report.json").read_text(encoding="utf-8")
    assert "wall_seconds" in report
    assert '"digest"' in report
