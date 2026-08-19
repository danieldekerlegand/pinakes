#!/usr/bin/env python
"""Reconcile the Grambank grammatical-feature facts to the language lexicon.

Grambank v1.0 is ingested (category ``categories/grambank.yml``, job
``jobs/grambank.yml``) as language-keyed **Typology** attribute facts — one node per
(language, feature) datapoint, keyed by the language's glottocode. This driver runs
the **reconcile** step: it loads the built fact nodes and rolls them up per language,
classifying each distinct language against ``data/source/lexicons/languages.tsv`` by
the shared **glottocode-first, then ISO 639-3** cascade
(:mod:`pinakes_engine.schema.typology_reconcile`, the same module WALS/PHOIBLE use),
and records the coverage the ingest actually achieved: facts / languages / licence
class, matched / new / ambiguous languages.

Grambank ships no ISO 639-3 codes (``languages.csv``'s ``ISO639P3code`` column is
empty for all 2,467 languages), so every language resolves — or fails to — on the
**glottocode** tier alone; the ISO fallback tier is inert for this source. The same
absence means the facts carry no ``Language_Name``, so the report names each language
by its glottocode.

The corpus build must have run first::

    uv run pinakes_engine run jobs/grambank.yml     # acquire → normalize → stitch

Then::

    uv run python scripts/reconcile_grambank.py

writes ``out/grambank/reconciliation/{report.json,report.md}`` (gitignored) and prints
a one-line summary; commit the narrative summary in ``docs/grambank-reconciliation.md``.
The matching logic lives in :mod:`pinakes_engine.schema.typology_reconcile`
(type-checked, unit-tested); this script is only path-wiring + I/O.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pinakes_engine.schema.glottolog_reconcile import read_language_lexicon
from pinakes_engine.schema.typology_reconcile import (
    build_language_coverage,
    read_fact_nodes,
    reconcile_typology_against_languages,
    render_language_coverage_tsv,
    render_markdown,
)

#: Repo root = two levels up from engine/.
_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_REPO_ROOT = _PACKAGE_ROOT.parent

_CORPUS_NODES = _PACKAGE_ROOT / "out" / "grambank" / "corpus" / "nodes"
DEFAULT_LEXICON = _REPO_ROOT / "data" / "source" / "lexicons" / "languages.tsv"
DEFAULT_OUT_DIR = _PACKAGE_ROOT / "out" / "grambank" / "reconciliation"
#: The committed per-language coverage table (one row per Grambank language).
DEFAULT_COVERAGE_TSV = (
    _REPO_ROOT / "docs" / "reference" / "grambank-language-coverage.tsv"
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus-nodes", type=Path, default=_CORPUS_NODES)
    parser.add_argument("--lexicon", type=Path, default=DEFAULT_LEXICON)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument(
        "--coverage-tsv",
        type=Path,
        default=DEFAULT_COVERAGE_TSV,
        help="committed per-language coverage table to write (one row per language)",
    )
    args = parser.parse_args(argv)

    node_files = {"typology": args.corpus_nodes / "typology.tsv"}
    if not any(path.is_file() for path in node_files.values()):
        print(
            f"error: no fact node files found under {args.corpus_nodes}\n"
            "run `uv run pinakes_engine run jobs/grambank.yml` first.",
            file=sys.stderr,
        )
        return 1
    if not args.lexicon.is_file():
        print(f"error: lexicon not found at {args.lexicon}", file=sys.stderr)
        return 1

    coverage = reconcile_typology_against_languages(
        node_files, args.lexicon, domain="grambank"
    )

    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "report.json").write_text(
        json.dumps(coverage.to_dict(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (args.out_dir / "report.md").write_text(
        render_markdown(coverage), encoding="utf-8"
    )

    # The per-language table: which languages the release covers, with how many
    # facts each and whether the curated lexicon already has them. Committed,
    # unlike the run report, because it is the artifact a reviewer reads.
    facts = [
        fact
        for node_type, path in node_files.items()
        if path.is_file()
        for fact in read_fact_nodes(path, node_type=node_type)
    ]
    rows = build_language_coverage(facts, read_language_lexicon(args.lexicon))
    args.coverage_tsv.parent.mkdir(parents=True, exist_ok=True)
    args.coverage_tsv.write_text(render_language_coverage_tsv(rows), encoding="utf-8")

    r = coverage.reconciliation
    print(
        f"grambank reconcile: facts={coverage.total_facts} "
        f"languages={coverage.distinct_languages} "
        f"matched={r.matched} new={r.new} ambiguous={r.ambiguous} "
        f"licenses={','.join(coverage.licenses)}"
    )
    print(f"wrote {args.out_dir}/report.json + report.md")
    print(f"wrote {args.coverage_tsv} ({len(rows)} languages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
