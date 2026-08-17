"""Run an emitted Soufflé program and collect its materialised relations.

The Python evaluator in :mod:`pinakes_engine.datalog.materialize` remains the
portable fallback. This module is the production execution path: the caller
exports a ``graph.dl`` plus ``.facts`` shards, Soufflé evaluates the complete
program, and the output relations are summarised without re-evaluating the
rules in Python.
"""

from __future__ import annotations

import time
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from pinakes_engine.datalog import Fact
from pinakes_engine.datalog.equivalence import run_souffle, souffle_tuples
from pinakes_engine.datalog.materialize import MaterializationSummary
from pinakes_engine.datalog.rules import ARITY, Rule


class SouffleMaterializationError(RuntimeError):
    """Raised when Soufflé does not produce the requested rule relations."""


@dataclass(frozen=True)
class SouffleMaterialization:
    """The Soufflé result and measured wall-clock runtime."""

    summary: MaterializationSummary
    runtime_seconds: float


def _ordered(counts: dict[str, int]) -> dict[str, int]:
    """Order counts deterministically by descending count and relation name."""
    return dict(sorted(counts.items(), key=lambda item: (-item[1], item[0])))


def _base_relations(rules: tuple[Rule, ...]) -> set[str]:
    """Return rule dependencies that are not themselves derived relations."""
    heads = {rule.name for rule in rules}
    return {dependency for rule in rules for dependency in rule.depends} - heads


def materialize_souffle(
    program_dir: str | Path,
    facts: Iterable[Fact],
    rules: tuple[Rule, ...],
    *,
    souffle: str = "souffle",
    output_dir: str | Path,
) -> SouffleMaterialization:
    """Run the emitted program in *program_dir* and summarise its outputs.

    *facts* is the fact stream used to create the program. It is consumed once to
    count the base relations; the relation tuples themselves are read from the
    ``.csv`` files Soufflé writes under *output_dir*. Any iterable of facts is
    accepted, including the lazy dataset stream from
    :mod:`pinakes_engine.datalog.export`.

    Raises:
        SouffleMaterializationError: If a rule output is missing after Soufflé
            completes.
        RuntimeError: If the Soufflé process exits unsuccessfully.
    """
    program_dir = Path(program_dir)
    output_dir = Path(output_dir)
    if not (program_dir / "graph.dl").is_file():
        raise SouffleMaterializationError(
            f"Soufflé program not found at {program_dir / 'graph.dl'}"
        )

    base_relations = _base_relations(rules)
    base_counts = dict.fromkeys(base_relations, 0)
    for fact in facts:
        if fact.predicate in base_counts and len(fact.args) == ARITY:
            base_counts[fact.predicate] += 1

    started = time.perf_counter()
    run_souffle(program_dir, output_dir, souffle=souffle)
    runtime_seconds = time.perf_counter() - started

    derived_counts: dict[str, int] = {}
    for rule in rules:
        csv = output_dir / f"{rule.name}.csv"
        if not csv.is_file():
            raise SouffleMaterializationError(
                f"Soufflé did not write the output for rule {rule.name!r}"
            )
        derived_counts[rule.name] = len(souffle_tuples(output_dir, rule.name))

    return SouffleMaterialization(
        summary=MaterializationSummary(
            base_relations=_ordered(base_counts),
            derived_relations=_ordered(derived_counts),
        ),
        runtime_seconds=runtime_seconds,
    )


__all__ = [
    "SouffleMaterialization",
    "SouffleMaterializationError",
    "materialize_souffle",
]
