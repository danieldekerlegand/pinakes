"""DuckDB-native fuzzy candidate generation for schema entity resolution.

The merge pipeline owns deterministic identity precedence and union-find. This
module only asks Splink for fuzzy name pairs: rows are blocked by type/language
and inexpensive name signatures before Splink scores candidates with its
DuckDB-backed Jaro-Winkler comparison. Keeping that boundary means the offline
reconciliation cascade can remain on its existing interface for one release.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import pandas as pd
import splink.comparison_library as comparison_library
from splink import (
    DuckDBAPI,
    Linker,
    SettingsCreator,
    block_on,
)

from pinakes_engine.schema.ids import normalize_name
from pinakes_engine.schema.tsvio import Row

_MAX_BLOCK_FREQUENCY = 25


@dataclass(frozen=True)
class FuzzyLinkStats:
    """Measurements for one Splink fuzzy-link pass."""

    blocks: int
    naive_comparisons: int
    candidate_comparisons: int
    matched_pairs: int
    wall_clock_seconds: float


def find_fuzzy_pairs(
    rows: list[Row], threshold: float
) -> tuple[tuple[tuple[int, int], ...], FuzzyLinkStats]:
    """Return fuzzy row-index pairs and measurements from a blocked Splink run.

    The old implementation compared every pair in each ``(:LABEL, lang)``
    block. Splink receives the same broad domain through uncommon character
    bigram blocks, retaining typo-tolerant candidates while avoiding the full
    Cartesian product for the usual corpus. The threshold is a comparison level,
    not a post-hoc Python filter, so the domain's tuned floor remains part of the
    linkage model.
    """
    started = time.perf_counter()
    normalized_rows: list[tuple[int, str, str]] = []
    block_sizes: dict[str, int] = {}
    gram_counts: dict[tuple[str, str], int] = {}
    for index, row in enumerate(rows):
        name = row.get("name")
        normalized = normalize_name(name) if isinstance(name, str) and name else ""
        if not normalized:
            continue
        block = "\x1f".join((_primary_label(row), _lang(row)))
        block_sizes[block] = block_sizes.get(block, 0) + 1
        normalized_rows.append((index, normalized, block))
        for gram in _bigrams(normalized):
            gram_counts[(block, gram)] = gram_counts.get((block, gram), 0) + 1

    records: list[dict[str, Any]] = []
    for index, normalized, block in normalized_rows:
        # Discard very common grams: they would turn a language block back into
        # a Cartesian product. A high-similarity pair normally shares several
        # less-common grams, while exact-name pairs were already linked above.
        rare_blocks = [
            f"{block}\x1f{gram}"
            for gram in _bigrams(normalized)
            if gram_counts[(block, gram)] <= _MAX_BLOCK_FREQUENCY
        ]
        records.append(
            {
                "unique_id": str(index),
                "name": normalized,
                # An all-common name gets a private block rather than a broad
                # fallback that could exhaust memory at corpus scale.
                "name_blocks": rare_blocks or [f"{block}\x1f__unique__{index}"],
            }
        )

    naive_comparisons = sum(size * (size - 1) // 2 for size in block_sizes.values())
    if len(records) < 2:
        return (), FuzzyLinkStats(
            blocks=len(block_sizes),
            naive_comparisons=naive_comparisons,
            candidate_comparisons=0,
            matched_pairs=0,
            wall_clock_seconds=time.perf_counter() - started,
        )

    data = pd.DataFrame.from_records(records)
    comparison = comparison_library.JaroAtThresholds("name", [threshold]).configure(
        # A configured prior makes the linkage score reproducible without
        # pretending that this offline dedup pass has a labelled training set.
        m_probabilities=[0.8, 0.18, 0.02],
        u_probabilities=[0.01, 0.001, 0.989],
    )
    settings = SettingsCreator(
        link_type="dedupe_only",
        blocking_rules_to_generate_predictions=[
            block_on("name_blocks", arrays_to_explode=["name_blocks"]),
        ],
        comparisons=[comparison],
        retain_intermediate_calculation_columns=True,
    )
    linker = Linker(data, settings, DuckDBAPI(), set_up_basic_logging=False)
    predictions = linker.inference.predict().as_pandas_dataframe()  # type: ignore[no-untyped-call]

    pairs: set[tuple[int, int]] = set()
    for match in predictions.to_dict(orient="records"):
        # JaroAtThresholds emits gamma 1 for its configured fuzzy level (and
        # higher values for stronger levels); gamma 0 is the ELSE level.
        if int(match.get("gamma_name", 0)) < 1:
            continue
        left = int(match["unique_id_l"])
        right = int(match["unique_id_r"])
        pairs.add((min(left, right), max(left, right)))

    return tuple(sorted(pairs)), FuzzyLinkStats(
        blocks=len(block_sizes),
        naive_comparisons=naive_comparisons,
        candidate_comparisons=len(predictions),
        matched_pairs=len(pairs),
        wall_clock_seconds=time.perf_counter() - started,
    )


def _bigrams(name: str) -> tuple[str, ...]:
    """Return distinct character bigrams, retaining one-character names."""
    if len(name) < 2:
        return (name,)
    return tuple(
        dict.fromkeys(name[offset : offset + 2] for offset in range(len(name) - 1))
    )


def _primary_label(row: Row) -> str:
    labels = row.get(":LABEL")
    return str(labels[0]).casefold() if isinstance(labels, list) and labels else ""


def _lang(row: Row) -> str:
    value = row.get("lang")
    return value.strip().casefold() if isinstance(value, str) else ""
