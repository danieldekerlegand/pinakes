"""The learned-inference edge extension end to end (115 US-2).

Canonical schema v1.4 (``docs/reference/canonical-schema.md`` §4.5) appends two
optional cells after the canonical edge header — ``learned_probability:float``
and ``reasoning_scope`` — the transitional carrier lugh ``210``'s Scallop
edge-scorer write-back is blocked on. This module is the engine-side acceptance
proof: every surface a written-back edge crosses (headers → validate → mapper →
pipeline write → the Datalog projection) is exercised **with and without** the
columns, because the two properties that matter pull in opposite directions:

* an edge that *carries* them must round-trip rather than be rejected or
  silently dropped; and
* an edge that *does not* must behave exactly as it did before v1.4 — the
  extension is optional, so every pre-existing file and golden must be untouched.

The third property, asserted throughout, is **non-conflation**: the learned
probability is a model output and ``confidence`` is a curated provenance prior,
so neither is ever read for, defaulted from, or written into the other.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from pinakes_contracts import canonical_schema as contract

from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.datalog import DatalogError, Fact, edge_facts, edge_file_facts
from pinakes_engine.datalog.problog import annotate_edge_group
from pinakes_engine.schema import (
    LEARNED_PROBABILITY_KEY,
    LEARNED_PROBABILITY_MAX,
    LEARNED_PROBABILITY_MIN,
    REASONING_SCOPE_KEY,
    EdgeSchema,
    MapperError,
    PropertyType,
    SchemaError,
    edge_schema_for,
    is_valid_learned_probability,
    map_pinakes_edge,
    parse_edge_header,
    render_edge_header,
    validate_directory,
)
from pinakes_engine.schema.headers import EDGE_PROPERTY_TYPES
from pinakes_engine.schema.mapper import map_preserving_edge
from pinakes_engine.schema.tsvio import Row, read_rows, write_edge_rows

SCOPE = "scallop:edge-scorer@2026-08-01"

#: A valid edge header WITHOUT the extension (the pre-v1.4 shape).
EDGE_HEADER = (
    ":START_ID\t:END_ID\t:TYPE\tsource\tsource_url\tretrieved_at\tconfidence:float"
)

#: The same header WITH it.
EDGE_HEADER_INFERRED = (
    f"{EDGE_HEADER}\t{LEARNED_PROBABILITY_KEY}:float\t{REASONING_SCOPE_KEY}"
)


def _write(path: Path, lines: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _tree(root: Path, edge_header: str, edge_row: str) -> None:
    """A minimal valid corpus whose one edge row is *edge_row*."""
    _write(
        root / "nodes" / "dish.tsv",
        [
            "csid:ID\t:LABEL\tname\tsource\tsource_url\tretrieved_at\tconfidence:float",
            "cs:dish:ceviche\tDish\tCeviche\twikidata\thttps://x/1\t2026-01-01\t0.9",
            "cs:place:peru\tPlace\tPeru\twikidata\thttps://x/2\t2026-01-01\t1.0",
        ],
    )
    _write(root / "edges" / "located_in.tsv", [edge_header, edge_row])


def _edge_record(**extra: str) -> RawRecord:
    """A pinakes-export edge record, optionally carrying the extension cells."""
    return RawRecord(
        fields={
            ":START_ID": "cs:dish:ceviche",
            ":END_ID": "cs:place:peru",
            ":TYPE": "DERIVED_FROM",
            **extra,
        },
        provenance=Provenance(
            source="pinakes",
            source_url="https://example.test/e",
            source_query="",
            retrieved_at="2026-01-01T00:00:00+00:00",
            confidence=0.8,
        ),
    )


# --- headers: the extension is a suffix, never an insertion -----------------


def test_canonical_edge_header_is_a_strict_prefix_of_the_extended_one() -> None:
    """The canonical tuple is unchanged — agora's byte-parity is untouched."""
    canonical = render_edge_header(EdgeSchema.canonical())
    extended = render_edge_header(EdgeSchema.canonical_with_inference())
    assert canonical == contract.EDGE_HEADER_ROW
    assert extended == contract.EDGE_INFERENCE_HEADER_ROW
    assert extended.startswith(f"{canonical}\t")
    assert extended.split("\t")[len(canonical.split("\t")) :] == [
        column.header for column in contract.EDGE_INFERENCE_COLUMNS
    ]


def test_extended_header_parses_and_reports_itself() -> None:
    schema = parse_edge_header(contract.EDGE_INFERENCE_HEADER_ROW)
    assert schema.carries_learned_inference()
    assert not EdgeSchema.canonical().carries_learned_inference()


def test_learned_probability_must_be_typed_float() -> None:
    """A mistyped extension column is import-incompatible, like ``confidence``."""
    assert EDGE_PROPERTY_TYPES[LEARNED_PROBABILITY_KEY] is PropertyType.FLOAT
    assert EDGE_PROPERTY_TYPES[REASONING_SCOPE_KEY] is PropertyType.STRING
    with pytest.raises(SchemaError, match=LEARNED_PROBABILITY_KEY):
        parse_edge_header(
            f":START_ID\t:END_ID\t:TYPE\t{LEARNED_PROBABILITY_KEY}:int"
        )


def test_probability_bounds_come_from_the_contract() -> None:
    assert (LEARNED_PROBABILITY_MIN, LEARNED_PROBABILITY_MAX) == (
        contract.LEARNED_PROBABILITY_MIN,
        contract.LEARNED_PROBABILITY_MAX,
    )
    assert is_valid_learned_probability(0.0)
    assert is_valid_learned_probability(1.0)
    assert not is_valid_learned_probability(1.0001)
    assert not is_valid_learned_probability(-0.0001)


# --- validate ---------------------------------------------------------------


def test_edge_file_without_the_extension_validates_unchanged(tmp_path: Path) -> None:
    _tree(
        tmp_path,
        EDGE_HEADER,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t2026-01-01\t0.8",
    )
    assert validate_directory(tmp_path) == []


def test_edge_file_carrying_the_extension_validates(tmp_path: Path) -> None:
    _tree(
        tmp_path,
        EDGE_HEADER_INFERRED,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t"
        f"2026-01-01\t0.8\t0.42\t{SCOPE}",
    )
    assert validate_directory(tmp_path) == []


def test_blank_extension_cells_are_the_optional_case(tmp_path: Path) -> None:
    """The columns may be present and unpopulated — that is not an error."""
    _tree(
        tmp_path,
        EDGE_HEADER_INFERRED,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t"
        "2026-01-01\t0.8\t\t",
    )
    assert validate_directory(tmp_path) == []


def test_out_of_range_probability_is_reported(tmp_path: Path) -> None:
    _tree(
        tmp_path,
        EDGE_HEADER_INFERRED,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t"
        f"2026-01-01\t0.8\t1.4\t{SCOPE}",
    )
    errors = validate_directory(tmp_path)
    assert len(errors) == 1
    assert errors[0].column == f"{LEARNED_PROBABILITY_KEY}:float"
    assert "outside the learned-probability range" in errors[0].message


def test_a_high_confidence_never_stands_in_for_a_bad_probability(
    tmp_path: Path,
) -> None:
    """Non-conflation: a valid ``confidence`` never excuses a bad learned value."""
    _tree(
        tmp_path,
        EDGE_HEADER_INFERRED,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t"
        f"2026-01-01\t1.0\t-0.5\t{SCOPE}",
    )
    assert [e.column for e in validate_directory(tmp_path)] == [
        f"{LEARNED_PROBABILITY_KEY}:float"
    ]


def test_scope_without_a_probability_is_reported(tmp_path: Path) -> None:
    """The scope names the run that produced a value — alone it means nothing."""
    _tree(
        tmp_path,
        EDGE_HEADER_INFERRED,
        "cs:dish:ceviche\tcs:place:peru\tLOCATED_IN\twikidata\thttps://x/3\t"
        f"2026-01-01\t0.8\t\t{SCOPE}",
    )
    errors = validate_directory(tmp_path)
    assert len(errors) == 1
    assert errors[0].column == REASONING_SCOPE_KEY


# --- mapper + pipeline write ------------------------------------------------


def test_mapper_carries_the_extension_through() -> None:
    """A written-back edge keeps its learned cells through the mapper."""
    row = map_pinakes_edge(
        _edge_record(**{LEARNED_PROBABILITY_KEY: "0.61", REASONING_SCOPE_KEY: SCOPE})
    )
    assert row[LEARNED_PROBABILITY_KEY] == "0.61"
    assert row[REASONING_SCOPE_KEY] == SCOPE
    # The curated confidence is untouched by the learned value, and vice versa.
    assert row["confidence"] == "0.8"


def test_mapper_omits_absent_extension_cells() -> None:
    row = map_pinakes_edge(_edge_record())
    assert LEARNED_PROBABILITY_KEY not in row
    assert REASONING_SCOPE_KEY not in row


def test_mapper_rejects_an_out_of_range_probability() -> None:
    with pytest.raises(MapperError, match="outside"):
        map_pinakes_edge(_edge_record(**{LEARNED_PROBABILITY_KEY: "2"}))
    with pytest.raises(MapperError, match="not a number"):
        map_pinakes_edge(_edge_record(**{LEARNED_PROBABILITY_KEY: "likely"}))


def test_preserving_bridge_edge_carries_the_extension_too() -> None:
    row = map_preserving_edge(
        _edge_record(**{LEARNED_PROBABILITY_KEY: "0.5", REASONING_SCOPE_KEY: SCOPE}),
        origin="insimul",
    )
    assert row[LEARNED_PROBABILITY_KEY] == "0.5"
    assert row[REASONING_SCOPE_KEY] == SCOPE


def test_edge_schema_for_widens_only_when_a_value_is_present() -> None:
    plain: Row = {":START_ID": "a", ":END_ID": "b", ":TYPE": "LOCATED_IN"}
    assert edge_schema_for([plain]) == EdgeSchema.canonical()
    assert edge_schema_for([]) == EdgeSchema.canonical()
    learned: Row = {**plain, LEARNED_PROBABILITY_KEY: "0.3"}
    assert edge_schema_for([plain, learned]) == EdgeSchema.canonical_with_inference()


def test_written_rows_round_trip_the_extension(tmp_path: Path) -> None:
    """Write → read is lossless: the value survives to disk and back."""
    rows: list[Row] = [
        {
            ":START_ID": "cs:dish:ceviche",
            ":END_ID": "cs:place:peru",
            ":TYPE": "LOCATED_IN",
            "confidence": "0.8",
            LEARNED_PROBABILITY_KEY: "0.42",
            REASONING_SCOPE_KEY: SCOPE,
        }
    ]
    path = tmp_path / "edges" / "located_in.tsv"
    write_edge_rows(path, edge_schema_for(rows), rows)
    assert path.read_text(encoding="utf-8").splitlines()[0] == (
        contract.EDGE_INFERENCE_HEADER_ROW
    )
    _columns, read_back = read_rows(path)
    assert read_back[0][LEARNED_PROBABILITY_KEY] == "0.42"
    assert read_back[0][REASONING_SCOPE_KEY] == SCOPE
    assert read_back[0]["confidence"] == "0.8"


# --- the Datalog projection -------------------------------------------------


def _row(**extra: str) -> Row:
    return {
        ":START_ID": "cs:dish:Q42",
        ":END_ID": "cs:place:Q123",
        ":TYPE": "LOCATED_IN",
        "confidence": "0.9",
        "source": "wikidata",
        **extra,
    }


def test_edge_without_the_extension_projects_the_same_facts_as_before() -> None:
    predicates = [fact.predicate for fact in edge_facts(_row())]
    assert predicates == ["rel", "located_in", "rel_conf", "rel_source"]


def test_learned_value_projects_its_own_relations() -> None:
    facts = edge_facts(
        _row(**{LEARNED_PROBABILITY_KEY: "0.42", REASONING_SCOPE_KEY: SCOPE})
    )
    assert Fact(
        "rel_learned",
        ("located_in", "cs:dish:Q42", "cs:place:Q123", 0.42),
        source="wikidata",
    ) in facts
    assert Fact(
        "rel_scope",
        ("located_in", "cs:dish:Q42", "cs:place:Q123", SCOPE),
        source="wikidata",
    ) in facts
    # The curated confidence keeps its own relation, carrying its own number.
    conf = next(f for f in facts if f.predicate == "rel_conf")
    assert conf.args[-1] == 0.9


def test_a_learned_probability_never_becomes_rel_conf() -> None:
    """An edge with a learned value but no confidence emits no ``rel_conf``."""
    row = _row(**{LEARNED_PROBABILITY_KEY: "0.42"})
    del row["confidence"]
    predicates = {fact.predicate for fact in edge_facts(row)}
    assert "rel_learned" in predicates
    assert "rel_conf" not in predicates


def test_datalog_rejects_an_out_of_range_probability() -> None:
    with pytest.raises(DatalogError, match="outside"):
        edge_facts(_row(**{LEARNED_PROBABILITY_KEY: "1.4"}))


def test_problog_keeps_the_learned_companions_certain() -> None:
    """The edge's confidence is never multiplied onto the learned probability."""
    group = edge_facts(
        _row(**{LEARNED_PROBABILITY_KEY: "0.42", REASONING_SCOPE_KEY: SCOPE})
    )
    annotated = {a.fact.predicate: a.probability for a in annotate_edge_group(group)}
    assert annotated["rel"] == 0.9  # the edge itself carries the confidence
    assert annotated["rel_learned"] is None
    assert annotated["rel_scope"] is None


def test_edge_file_with_the_extension_streams(tmp_path: Path) -> None:
    path = tmp_path / "edges" / "located_in.tsv"
    _write(
        path,
        [
            EDGE_HEADER_INFERRED,
            "cs:dish:Q42\tcs:place:Q123\tLOCATED_IN\twikidata\thttps://x/3\t"
            f"2026-01-01\t0.9\t0.42\t{SCOPE}",
        ],
    )
    predicates = [fact.predicate for fact in edge_file_facts(path)]
    assert predicates == [
        "rel",
        "located_in",
        "rel_conf",
        "rel_source",
        "rel_learned",
        "rel_scope",
    ]
