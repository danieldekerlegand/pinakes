"""Reproducible read-index projections of a Wikibase statement snapshot.

The Wikibase export is the only input to this module.  Neo4j receives a deterministic
TSV projection and DuckDB receives the same rows in relational form; neither builder
reads the corpus TSVs.  ``retrieved_at`` is intentionally not part of the projection.
"""

from __future__ import annotations

import csv
import hashlib
import json
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import duckdb

from pinakes_engine.wikibase_import import ImportEntity, ImportStatement


@dataclass(frozen=True)
class IndexFingerprint:
    """Content identity at the read-path boundary (excluding build timing)."""

    nodes_by_label: dict[str, int]
    edges_by_type: dict[str, int]

    @property
    def digest(self) -> str:
        payload = json.dumps(
            {
                "nodes_by_label": self.nodes_by_label,
                "edges_by_type": self.edges_by_type,
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
        return hashlib.sha256(payload).hexdigest()


@dataclass(frozen=True)
class IndexBuildReport:
    """Measured result of one disposable index rebuild."""

    entities: int
    statements: int
    node_count: int
    edge_count: int
    neo4j_bytes: int
    duckdb_bytes: int
    wall_seconds: float
    fingerprint: IndexFingerprint

    def as_dict(self) -> dict[str, Any]:
        return {
            "entities": self.entities,
            "statements": self.statements,
            "node_count": self.node_count,
            "edge_count": self.edge_count,
            "neo4j_bytes": self.neo4j_bytes,
            "duckdb_bytes": self.duckdb_bytes,
            "wall_seconds": self.wall_seconds,
            "fingerprint": {
                "nodes_by_label": self.fingerprint.nodes_by_label,
                "edges_by_type": self.fingerprint.edges_by_type,
                "digest": self.fingerprint.digest,
            },
        }


def _statement_rows(
    entities: dict[str, ImportEntity],
) -> list[tuple[str, ImportStatement]]:
    return [
        (csid, statement)
        for csid in sorted(entities)
        for statement in sorted(
            entities[csid].statements,
            key=lambda item: (
                item.property,
                item.value,
                item.rank,
                item.qualifiers,
                item.references,
            ),
        )
    ]


def _value_id(statement: ImportStatement) -> str:
    raw = json.dumps(
        [statement.property, statement.value], separators=(",", ":"), ensure_ascii=False
    ).encode()
    return "value:" + hashlib.sha256(raw).hexdigest()[:16]


def _write_neo4j_projection(
    path: Path,
    entities: dict[str, ImportEntity],
    rows: list[tuple[str, ImportStatement]],
) -> tuple[int, int]:
    path.mkdir(parents=True, exist_ok=True)
    node_path = path / "nodes.tsv"
    edge_path = path / "edges.tsv"
    values = {_value_id(statement): statement for _, statement in rows}
    with node_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["csid:ID", "name", ":LABEL"])
        for csid in sorted(entities):
            writer.writerow([csid, csid, "Entity"])
        for value_id in sorted(values):
            writer.writerow([value_id, values[value_id].value, "StatementValue"])
    with edge_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(
            [
                ":START_ID",
                ":END_ID",
                ":TYPE",
                "property",
                "rank",
                "qualifiers",
                "references",
            ]
        )
        for csid, statement in rows:
            writer.writerow(
                [
                    csid,
                    _value_id(statement),
                    "STATEMENT",
                    statement.property,
                    statement.rank,
                    json.dumps(
                        statement.qualifiers, separators=(",", ":"), ensure_ascii=False
                    ),
                    json.dumps(
                        statement.references, separators=(",", ":"), ensure_ascii=False
                    ),
                ]
            )
    return node_path.stat().st_size + edge_path.stat().st_size, len(entities) + len(
        values
    )


def _write_duckdb_projection(
    path: Path,
    entities: dict[str, ImportEntity],
    rows: list[tuple[str, ImportStatement]],
) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()
    connection = duckdb.connect(str(path))
    try:
        connection.execute(
            "CREATE TABLE nodes (csid VARCHAR PRIMARY KEY, label VARCHAR)"
        )
        connection.executemany(
            "INSERT INTO nodes VALUES (?, ?)",
            [(csid, "Entity") for csid in sorted(entities)],
        )
        connection.execute(
            """CREATE TABLE statements (
                subject VARCHAR, property VARCHAR, value VARCHAR, rank VARCHAR,
                qualifiers VARCHAR, references_json VARCHAR
            )"""
        )
        connection.executemany(
            "INSERT INTO statements VALUES (?, ?, ?, ?, ?, ?)",
            [
                (
                    csid,
                    statement.property,
                    statement.value,
                    statement.rank,
                    json.dumps(
                        statement.qualifiers, separators=(",", ":"), ensure_ascii=False
                    ),
                    json.dumps(
                        statement.references, separators=(",", ":"), ensure_ascii=False
                    ),
                )
                for csid, statement in rows
            ],
        )
        connection.execute(
            "CREATE VIEW active_statements AS "
            "SELECT * FROM statements WHERE rank <> 'deprecated'"
        )
        connection.execute(
            "CREATE TABLE nodes_by_label AS "
            "SELECT label, COUNT(*)::BIGINT AS count "
            "FROM nodes GROUP BY label ORDER BY label"
        )
        connection.execute(
            "CREATE TABLE edges_by_type AS "
            "SELECT 'STATEMENT' AS type, COUNT(*)::BIGINT AS count FROM statements"
        )
    finally:
        connection.close()
    return path.stat().st_size


def fingerprint(entities: dict[str, ImportEntity]) -> IndexFingerprint:
    """Return sorted counts used to compare two projections."""
    rows = _statement_rows(entities)
    values = {_value_id(statement) for _, statement in rows}
    labels = Counter({"Entity": len(entities), "StatementValue": len(values)})
    return IndexFingerprint(dict(sorted(labels.items())), {"STATEMENT": len(rows)})


def rebuild_indexes(
    entities: dict[str, ImportEntity], output_dir: str | Path
) -> IndexBuildReport:
    """Build both disposable indexes from one in-memory Wikibase snapshot."""
    started = time.perf_counter()
    root = Path(output_dir)
    rows = _statement_rows(entities)
    neo4j_bytes, node_count = _write_neo4j_projection(root / "neo4j", entities, rows)
    duckdb_bytes = _write_duckdb_projection(
        root / "duckdb" / "index.duckdb", entities, rows
    )
    result = IndexBuildReport(
        entities=len(entities),
        statements=len(rows),
        node_count=node_count,
        edge_count=len(rows),
        neo4j_bytes=neo4j_bytes,
        duckdb_bytes=duckdb_bytes,
        wall_seconds=time.perf_counter() - started,
        fingerprint=fingerprint(entities),
    )
    (root / "rebuild-report.json").write_text(
        json.dumps(result.as_dict(), indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    return result


def load_snapshot(path: str | Path) -> dict[str, ImportEntity]:
    """Load the JSON snapshot emitted by the Wikibase updater."""
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    records = payload.get("entities", payload) if isinstance(payload, dict) else payload
    return {
        str(item["csid"]): ImportEntity(
            str(item["csid"]),
            tuple(
                ImportStatement(
                    str(statement["property"]),
                    str(statement["value"]),
                    tuple(tuple(pair) for pair in statement.get("references", [])),
                    str(statement.get("rank", "normal")),
                    tuple(tuple(pair) for pair in statement.get("qualifiers", [])),
                )
                for statement in item.get("statements", [])
            ),
        )
        for item in records
    }


__all__ = [
    "IndexBuildReport",
    "IndexFingerprint",
    "fingerprint",
    "load_snapshot",
    "rebuild_indexes",
]
