#!/usr/bin/env python
"""Reconcile the Concepticon concept sets to the curated ``words-base`` lexicon.

Concepticon is ingested (category ``categories/concepticon.yml``, job
``jobs/concepticon.yml``) as one **ConceptSet** node per concept set, keyed by the
catalogue's own stable id. This driver runs the **reconcile** step: it loads the built
concept-set nodes and classifies each against ``data/source/lexicons/words-base.tsv``
by the **id-first, then gloss** cascade
(:mod:`pinakes_engine.schema.concepticon_reconcile`), recording the coverage the
ingest actually achieved: concept sets / licence class / semantic field, and
matched / new / ambiguous against the curated rows.

The lexicon is **read-only** here. words-base's Concepticon mapping is hand
transcribed, so a disagreement between a curated row's ``concepticon_id`` and its
``concepticon`` gloss is rival evidence: the concept set is reported *ambiguous* and
held for a human, never auto-merged, and no curated cell is rewritten (Guiding
Principle #8).

The corpus build must have run first::

    uv run pinakes_engine run jobs/concepticon.yml     # acquire → normalize → stitch

Then::

    uv run python scripts/reconcile_concepticon.py

writes ``out/concepticon/reconciliation/{report.json,report.md}`` (gitignored) and
prints a one-line summary; commit the narrative summary in
``docs/concepticon-reconciliation.md``. The matching logic lives in
:mod:`pinakes_engine.schema.concepticon_reconcile` (type-checked, unit-tested); this
script is only path-wiring + I/O.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pinakes_engine.schema.concepticon_reconcile import (
    reconcile_concepticon_against_words_base,
    render_markdown,
)

#: Repo root = two levels up from engine/.
_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_REPO_ROOT = _PACKAGE_ROOT.parent

_CORPUS_NODES = _PACKAGE_ROOT / "out" / "concepticon" / "corpus" / "nodes"
DEFAULT_NODES = _CORPUS_NODES / "conceptset.tsv"
DEFAULT_LEXICON = _REPO_ROOT / "data" / "source" / "lexicons" / "words-base.tsv"
DEFAULT_OUT_DIR = _PACKAGE_ROOT / "out" / "concepticon" / "reconciliation"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nodes", type=Path, default=DEFAULT_NODES)
    parser.add_argument("--lexicon", type=Path, default=DEFAULT_LEXICON)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args(argv)

    if not args.nodes.is_file():
        print(
            f"error: no concept-set node file at {args.nodes}\n"
            "run `uv run pinakes_engine run jobs/concepticon.yml` first.",
            file=sys.stderr,
        )
        return 1
    if not args.lexicon.is_file():
        print(f"error: lexicon not found at {args.lexicon}", file=sys.stderr)
        return 1

    coverage = reconcile_concepticon_against_words_base(args.nodes, args.lexicon)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "report.json").write_text(
        json.dumps(coverage.to_dict(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (args.out_dir / "report.md").write_text(
        render_markdown(coverage), encoding="utf-8"
    )

    r = coverage.reconciliation
    print(
        f"concepticon reconcile: concept_sets={coverage.total_concept_sets} "
        f"curated_rows={coverage.curated_rows} "
        f"matched={r.matched} new={r.new} ambiguous={r.ambiguous} "
        f"licenses={','.join(coverage.licenses)}"
    )
    print(f"wrote {args.out_dir}/report.json + report.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
