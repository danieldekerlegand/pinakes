"""``pinakes_engine`` command-line entrypoint.

Exposes the acquisition engine as a CLI. ``pinakes_engine fetch <category.yml>
--out <dir>`` loads and validates a category spec, selects the adapter its
``source.type`` calls for, runs the fetch, and writes the raw records to
``<dir>/<category-id>.jsonl`` with provenance (see ``docs/data-model.md``). A
JSON run report is written alongside it as ``<dir>/<category-id>.report.json``
so each run is auditable.
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import sys
import tempfile
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path

from pinakes_engine.acquire.categories import CategorySpecError, load_category
from pinakes_engine.acquire.factory import AdapterSelectionError, build_adapter
from pinakes_engine.acquire.http import HttpClient, HttpStats
from pinakes_engine.acquire.media_manifest import (
    COMMONS_SEED,
    MEDIA_MANIFEST_TSV,
    CommonsLookupError,
    MediaManifestError,
    build_manifest,
    coverage_by_role,
    license_partition,
    utc_now_iso,
    write_manifest_tsv,
)
from pinakes_engine.acquire.records import RawRecord
from pinakes_engine.acquire.run import run_acquisition
from pinakes_engine.acquire.wikidata import WikidataSparqlError
from pinakes_engine.acquire.wikidata_dump import DumpReadStats, WikidataDumpError
from pinakes_engine.acquire.wikidata_dump_index import build_index, default_index_path
from pinakes_engine.acquire.wikidata_enrich import (
    build_qid_lookup,
    corpus_qids,
    enrich_nodes,
    resolve_dump_version,
)
from pinakes_engine.acquire.wikidata_hydration import UnknownProfileError, get_profile
from pinakes_engine.acquire.wikidata_slice import (
    SliceClass,
    WikidataSliceError,
    blueprint_classes,
    build_slice,
)
from pinakes_engine.acquire.writer import record_to_jsonl
from pinakes_engine.datalog.export import (
    CONTAINED_TIERS,
    DatalogExportError,
    Engine,
    collect_facts,
    engines_for_choice,
    export_dataset,
    tier_row_filter,
)
from pinakes_engine.datalog.materialize import MaterializeError, summarize
from pinakes_engine.datalog.registry import (
    REGISTRY_TSV,
    build_registry,
    load_registry,
    validate_registry,
    write_registry,
)
from pinakes_engine.datalog.rules import RULES
from pinakes_engine.datalog.schema_constraints import (
    SchemaConstraintError,
    load_edge_constraints,
    schema_violation_report,
)
from pinakes_engine.datalog.souffle_materialize import (
    SouffleMaterializationError,
    materialize_souffle,
)
from pinakes_engine.derived_indexes import load_snapshot, rebuild_indexes
from pinakes_engine.neo4j import Neo4jConfigError, Neo4jDriverNotInstalled
from pinakes_engine.neo4j.admin_import import (
    AdminImportError,
    generate_import_script,
)
from pinakes_engine.neo4j.counts import count_summary
from pinakes_engine.neo4j.export import Neo4jExportError, export_to_tsv
from pinakes_engine.neo4j.load_csv import load_corpus
from pinakes_engine.neo4j.merge_load import verify_idempotent_load
from pinakes_engine.neo4j.vector_index import (
    DEFAULT_BATCH_SIZE,
    DEFAULT_MODEL,
    DEFAULT_SIMILARITY,
    VECTOR_INDEX_NAME,
    EmbedderNotInstalled,
    run_index_build,
)
from pinakes_engine.ontology.metrics import (
    metrics_for_dataset,
    read_dataset,
    render_summary,
    to_json,
)
from pinakes_engine.ontology.registry import Dimension
from pinakes_engine.ontology.run import run_linkers, select_linkers
from pinakes_engine.orchestrate.catalog import load_catalog, render_table
from pinakes_engine.orchestrate.corpus import (
    CorpusBuild,
    CorpusBuildError,
    build_corpus,
    corpus_component_fraction,
    corpus_qa_policy,
)
from pinakes_engine.orchestrate.generate import BlueprintError, DumpSource, generate
from pinakes_engine.orchestrate.incremental import (
    UpsertResult,
    last_sync_at,
    run_upsert,
    write_sync_log,
)
from pinakes_engine.orchestrate.jobs import (
    STAGE_ORDER,
    Job,
    JobConfigError,
    load_job,
)
from pinakes_engine.orchestrate.merge import MergeError, write_merged_job
from pinakes_engine.orchestrate.package import PackageError, package_corpus
from pinakes_engine.orchestrate.publish import (
    CorpusMissingError,
    default_corpus_dir,
    nothing_published_summary,
    publish_corpus,
    publish_summary,
    record_doi,
)
from pinakes_engine.orchestrate.qa import GateThresholds, evaluate_directory
from pinakes_engine.orchestrate.runner import DEFAULT_WORKERS, run_job
from pinakes_engine.orchestrate.schedule import (
    DurationError,
    parse_duration,
    select_stale,
    write_refresh_log,
)
from pinakes_engine.schema.anchor import GettyIndex
from pinakes_engine.schema.categorize import CategorizeError
from pinakes_engine.schema.mapper import MapperError
from pinakes_engine.schema.pipeline import (
    NormalizationResult,
    PipelineError,
    normalize_records,
    read_raw_records,
    write_result,
)
from pinakes_engine.schema.reconcile import WikidataReconciler
from pinakes_engine.schema.validate import validate_directory


def main(argv: Sequence[str] | None = None) -> int:
    """Parse *argv* (default ``sys.argv``) and run the selected command."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    parser = _build_parser()
    args = parser.parse_args(argv)
    handler = args.handler
    assert callable(handler)  # set via set_defaults on every subcommand
    return int(handler(args))


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pinakes_engine",
        description="Acquire, normalize, and validate cultural-data categories.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    fetch = subparsers.add_parser(
        "fetch", help="fetch one category's raw records to disk"
    )
    fetch.add_argument(
        "category", type=Path, help="path to the category .yml spec"
    )
    fetch.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the raw records .jsonl is written to",
    )
    fetch.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="HTTP cache directory for network sources "
        "(default: <out>/.http-cache)",
    )
    fetch.set_defaults(handler=_cmd_fetch)

    normalize = subparsers.add_parser(
        "normalize",
        help="normalize raw records .jsonl into validated canonical TSV",
    )
    normalize.add_argument(
        "raw", type=Path, help="path to the raw records .jsonl from acquisition"
    )
    normalize.add_argument(
        "--category",
        required=True,
        type=Path,
        help="path to the category .yml spec the records were acquired under",
    )
    normalize.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the nodes/ and edges/ .tsv files are written to",
    )
    normalize.add_argument(
        "--reconcile",
        action="store_true",
        help="reconcile names to Wikidata QIDs (requires network access)",
    )
    normalize.add_argument(
        "--getty-dump",
        type=Path,
        default=None,
        help="Getty dump .jsonl used to anchor types/places/people to Getty ids",
    )
    normalize.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="HTTP cache directory for reconciliation "
        "(default: <out>/.http-cache)",
    )
    normalize.set_defaults(handler=_cmd_normalize)

    validate = subparsers.add_parser(
        "validate", help="validate node/edge TSV files in a directory"
    )
    validate.add_argument(
        "directory",
        type=Path,
        help="directory holding node and edge .tsv files to validate",
    )
    validate.set_defaults(handler=_cmd_validate)

    metrics = subparsers.add_parser(
        "metrics", help="report connectivity metrics for a node/edge TSV dataset"
    )
    metrics.add_argument(
        "directory",
        type=Path,
        help="directory holding node and edge .tsv files to measure",
    )
    metrics.add_argument(
        "--out",
        type=Path,
        default=None,
        help="path to write the metrics JSON to (default: print summary only)",
    )
    metrics.set_defaults(handler=_cmd_metrics)

    link = subparsers.add_parser(
        "link",
        help="infer cross-dimensional edges over a node/edge TSV dataset",
    )
    link.add_argument(
        "directory",
        type=Path,
        help="directory holding the canonical node/edge .tsv files to link",
    )
    link.add_argument(
        "--dimensions",
        default="temporal,geographic,linguistic,genetic",
        help="comma-separated dimensions to link on, in order "
        "(default: temporal,geographic,linguistic,genetic)",
    )
    link.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the augmented nodes/ and edges/ .tsv files plus "
        "metrics.json are written to",
    )
    link.set_defaults(handler=_cmd_link)

    enrich = subparsers.add_parser(
        "enrich",
        help="enrich an existing corpus from a local Wikidata dump by QID",
    )
    enrich.add_argument(
        "directory",
        type=Path,
        help="directory holding the canonical node/edge .tsv files to enrich",
    )
    enrich.add_argument(
        "dump",
        type=Path,
        help="local Wikidata JSON dump (latest-all.json.gz/.bz2/.json)",
    )
    enrich.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the enriched, linked nodes/ and edges/ .tsv files plus "
        "metrics.json are written to",
    )
    enrich.add_argument(
        "--profile",
        default="default",
        help="hydration profile naming the attributes to fill "
        "(default: 'default'; see engine/docs/acquisition.md)",
    )
    enrich.add_argument(
        "--languages",
        default="en",
        help="comma-separated language codes to collect names in and attest "
        "NAMED_IN for (default: en)",
    )
    enrich.add_argument(
        "--dimensions",
        default="temporal,geographic,linguistic,genetic",
        help="comma-separated dimensions to link on, in order "
        "(default: temporal,geographic,linguistic,genetic)",
    )
    enrich.set_defaults(handler=_cmd_enrich)

    to_neo4j = subparsers.add_parser(
        "to-neo4j",
        help="import a canonical TSV dataset into Neo4j",
    )
    to_neo4j.add_argument(
        "directory",
        type=Path,
        help="dataset root holding nodes/ and edges/ .tsv files",
    )
    to_neo4j.add_argument(
        "--mode",
        choices=["admin", "loadcsv"],
        default="admin",
        help="admin: write a neo4j-admin bulk-import script (no live DB); "
        "loadcsv: run idempotent LOAD CSV against the connected DB "
        "(default: admin)",
    )
    to_neo4j.add_argument(
        "--out",
        type=Path,
        default=None,
        help="directory the admin-import script and transformed copies are "
        "written to (admin mode only; default: <directory>)",
    )
    to_neo4j.add_argument(
        "--no-constraints",
        action="store_true",
        help="loadcsv mode: skip applying csid constraints/indexes before the "
        "load (default: apply the global + per-label constraints first)",
    )
    to_neo4j.set_defaults(handler=_cmd_to_neo4j)

    rebuild = subparsers.add_parser(
        "rebuild-indexes",
        help="rebuild Neo4j and DuckDB read-indexes from a Wikibase snapshot",
    )
    rebuild.add_argument(
        "snapshot", type=Path, help="JSON snapshot of Wikibase entities and statements"
    )
    rebuild.add_argument(
        "--out", required=True, type=Path, help="empty or disposable output directory"
    )
    rebuild.set_defaults(handler=_cmd_rebuild_indexes)

    neo4j_counts = subparsers.add_parser(
        "neo4j-counts",
        help="print node/edge counts by type from the connected Neo4j graph "
        "(or, with --dataset, verify a corpus loads idempotently offline)",
    )
    neo4j_counts.add_argument(
        "--dataset",
        type=Path,
        default=None,
        help="a built corpus dataset dir (nodes/ + edges/): skip the live server "
        "and prove a MERGE double-load is idempotent, printing the counts",
    )
    neo4j_counts.set_defaults(handler=_cmd_neo4j_counts)

    graphrag_index = subparsers.add_parser(
        "graphrag-index",
        help="embed every node (name+aliases+description) with a local "
        "sentence-transformers model and build the Neo4j native vector index "
        "over the embeddings (GraphRAG retrieval)",
    )
    graphrag_index.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"sentence-transformers model to embed with (default: {DEFAULT_MODEL})",
    )
    graphrag_index.add_argument(
        "--index-name",
        default=VECTOR_INDEX_NAME,
        help=f"name of the native vector index (default: {VECTOR_INDEX_NAME})",
    )
    graphrag_index.add_argument(
        "--similarity",
        choices=["cosine", "euclidean"],
        default=DEFAULT_SIMILARITY,
        help=f"vector similarity function (default: {DEFAULT_SIMILARITY})",
    )
    graphrag_index.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"nodes embedded + written per round-trip (default: {DEFAULT_BATCH_SIZE})",
    )
    graphrag_index.set_defaults(handler=_cmd_graphrag_index)

    from_neo4j = subparsers.add_parser(
        "from-neo4j",
        help="export the connected Neo4j database to canonical TSV",
    )
    from_neo4j.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the nodes/ and edges/ .tsv files are written to",
    )
    from_neo4j.set_defaults(handler=_cmd_from_neo4j)

    to_datalog = subparsers.add_parser(
        "to-datalog",
        help="project a canonical TSV dataset into a logic program",
    )
    to_datalog.add_argument(
        "directory",
        type=Path,
        help="dataset root holding nodes/ and edges/ .tsv files",
    )
    to_datalog.add_argument(
        "--engine",
        choices=["swipl", "souffle", "problog", "both"],
        default="both",
        help="target engine(s): swipl (.pl), souffle (.dl), problog "
        "(annotated .problog.pl), or both (swipl+souffle; default: both)",
    )
    to_datalog.add_argument(
        "--rules",
        action="store_true",
        help="attach the shared inference-rule library to the program(s)",
    )
    to_datalog.add_argument(
        "--constraints",
        action="store_true",
        help="attach the rules translated from Wikidata property constraints "
        "(P2302): symmetric derivations (all engines), inverse derivations and "
        "subject/value-type integrity rules (Soufflé). Loads the P279 taxonomy the "
        "integrity rules negate over.",
    )
    to_datalog.add_argument(
        "--schema-constraints",
        action="store_true",
        help="attach the rules compiled from the canonical schema's edge from/to "
        "constraints, csid-uniqueness and declared symmetry (Soufflé violation rules). "
        "Loads the P279 taxonomy the integrity rules negate over.",
    )
    to_datalog.add_argument(
        "--tier",
        choices=list(CONTAINED_TIERS),
        default=None,
        help="scope the program to a contained trust tier. Default (omitted): the "
        "PUBLIC program — personal-tier AND synthetic-tier (source=insimul) rows "
        "are filtered out, so a corpus that has ingested a personal-tier source or "
        "Insimul worlds still exports a release-safe program. "
        "'personal': the LOCAL-ONLY personal subgraph. 'synthetic': one generated "
        "Insimul world's own subgraph (a world's own rules are full-prolog and do "
        "not cross to Datalog). Neither tier is ever emitted by default.",
    )
    to_datalog.add_argument(
        "--out",
        required=True,
        type=Path,
        help="directory the .pl and/or .dl program is written to",
    )
    to_datalog.set_defaults(handler=_cmd_to_datalog)

    datalog_materialize = subparsers.add_parser(
        "datalog-materialize",
        help="materialise the inference rules over a dataset and count them "
        "(engine-free)",
    )
    datalog_materialize.add_argument(
        "directory",
        type=Path,
        help="dataset root holding nodes/ and edges/ .tsv files",
    )
    datalog_materialize.add_argument(
        "--json",
        type=Path,
        default=None,
        help="write the base/derived count manifest to this path as JSON",
    )
    datalog_materialize.add_argument(
        "--tier",
        choices=list(CONTAINED_TIERS),
        default=None,
        help="scope the materialisation to a contained trust tier. Default: the "
        "public corpus (personal AND synthetic rows filtered out) with the shared "
        "inference rules. 'personal': the shared rules over the LOCAL-ONLY personal "
        "subgraph. 'synthetic': the shared rules over one generated Insimul world "
        "(source=insimul).",
    )
    datalog_materialize.add_argument(
        "--exclude",
        nargs="+",
        default=None,
        metavar="RULE",
        help="rule head(s) to skip. The engine-free evaluator materialises a "
        "relation by naive fixpoint, so the arithmetic temporal rules "
        "(contemporary/precedes/follows) recompute their ~O(n^2) span-overlap "
        "join every round — intractable at full-corpus scale (the very "
        "explosion US-001 removed from stored edges). Skip them here and leave "
        "them engine-only (a real swipl/souffle derives them lazily); the "
        "structural rules stay materialised. Excluded heads are recorded under "
        "'engine_only' in the manifest.",
    )
    datalog_materialize.set_defaults(handler=_cmd_datalog_materialize)

    schema_constraints = subparsers.add_parser(
        "schema-constraints",
        help="detect canonical-schema violations (edge from/to types, csid-uniqueness, "
        "declared symmetry) over a dataset, engine-free, and report them",
    )
    schema_constraints.add_argument(
        "directory",
        type=Path,
        help="dataset root holding nodes/ and edges/ .tsv files",
    )
    schema_constraints.add_argument(
        "--json",
        type=Path,
        default=None,
        help="write the triaged violation report (counts + sampled offenders) as JSON",
    )
    schema_constraints.add_argument(
        "--baseline",
        type=Path,
        default=None,
        help="a committed report to ratchet against: exit non-zero if any violation "
        "relation's count exceeds its baseline (a new relation counts as baseline 0)",
    )
    schema_constraints.set_defaults(handler=_cmd_schema_constraints)

    rules_registry = subparsers.add_parser(
        "rules-registry",
        help="validate the provenanced rules registry (parseable clauses, known "
        "predicates, no arity conflicts) — the rules-layer QA gate — and print a "
        "summary; --regenerate rewrites the committed registry from the rule sources",
    )
    rules_registry.add_argument(
        "--regenerate",
        action="store_true",
        help="rebuild the committed registry TSV from the curated/property/schema "
        "rule sources (run after changing any rule or its provenance)",
    )
    rules_registry.add_argument(
        "--json",
        type=Path,
        default=None,
        help="write the validated registry as JSON (rule rows + any problems)",
    )
    rules_registry.set_defaults(handler=_cmd_rules_registry)

    run = subparsers.add_parser(
        "run",
        help="run a job end to end: acquire, normalize, link, and export a corpus",
    )
    run.add_argument(
        "job",
        type=Path,
        help="path to the job .yml spec (e.g. inputs/jobs/seed-corpus.yml)",
    )
    run.add_argument(
        "--stages",
        nargs="+",
        choices=STAGE_ORDER,
        default=None,
        help="stages to run, overriding the job's own (subset of "
        f"{', '.join(STAGE_ORDER)}); the full pipeline builds, links, and "
        "exports the stitched corpus, while a subset runs only those "
        "per-category stages (default: the job's declared stages)",
    )
    run.add_argument(
        "--force",
        action="store_true",
        help="recompute every stage, ignoring up-to-date fingerprints",
    )
    run.add_argument(
        "--since",
        default=None,
        metavar="DURATION",
        help="scheduled-refresh mode: refresh only categories whose catalog "
        "last_run is older than DURATION (e.g. 24h, 7d, 1w); fresher categories "
        "are skipped and the run is logged to refresh-log.jsonl. Drive it from a "
        "cron job or systemd timer (see engine/docs/scheduling.md)",
    )
    run.add_argument(
        "--workers",
        type=int,
        default=DEFAULT_WORKERS,
        help=f"max categories to process concurrently (default: {DEFAULT_WORKERS})",
    )
    run.set_defaults(handler=_cmd_run)

    qa = subparsers.add_parser(
        "qa",
        help="grade a node/edge TSV dataset against quality gates",
    )
    qa.add_argument(
        "directory",
        type=Path,
        help="directory holding the node and edge .tsv files to grade",
    )
    qa.add_argument(
        "--out",
        type=Path,
        default=None,
        help="path to write the QA report JSON to (default: print summary only)",
    )
    qa.add_argument(
        "--markdown-out",
        type=Path,
        default=None,
        help="path to write the human-readable Markdown QA artifact to",
    )
    qa.add_argument(
        "--fail-on-violation",
        action="store_true",
        help="exit non-zero when any gate is violated (default: report only)",
    )
    qa.add_argument(
        "--min-rows",
        type=int,
        default=GateThresholds.min_rows,
        help=f"minimum node count (default: {GateThresholds.min_rows})",
    )
    qa.add_argument(
        "--max-duplicate-rate",
        type=float,
        default=GateThresholds.max_duplicate_rate,
        help="maximum post-dedup duplicate fraction "
        f"(default: {GateThresholds.max_duplicate_rate})",
    )
    qa.add_argument(
        "--min-provenance-completeness",
        type=float,
        default=GateThresholds.min_provenance_completeness,
        help="minimum fraction of fully-sourced rows "
        f"(default: {GateThresholds.min_provenance_completeness})",
    )
    qa.add_argument(
        "--max-dangling-edge-rate",
        type=float,
        default=GateThresholds.max_dangling_edge_rate,
        help="maximum fraction of dangling edges "
        f"(default: {GateThresholds.max_dangling_edge_rate})",
    )
    qa.add_argument(
        "--max-unreconciled-rate",
        type=float,
        default=GateThresholds.max_unreconciled_rate,
        help="maximum fraction of unreconciled nodes "
        f"(default: {GateThresholds.max_unreconciled_rate})",
    )
    qa.add_argument(
        "--min-pinakes-provenance-completeness",
        type=float,
        default=GateThresholds.min_pinakes_provenance_completeness,
        help="minimum fraction of pinakes-origin rows keeping the source "
        f"stamp (default: {GateThresholds.min_pinakes_provenance_completeness})",
    )
    qa.add_argument(
        "--max-pinakes-duplicate-rate",
        type=float,
        default=GateThresholds.max_pinakes_duplicate_rate,
        help="maximum post-dedup duplicate fraction among pinakes nodes "
        f"(default: {GateThresholds.max_pinakes_duplicate_rate})",
    )
    qa.add_argument(
        "--max-pinakes-dangling-edge-rate",
        type=float,
        default=GateThresholds.max_pinakes_dangling_edge_rate,
        help="maximum fraction of dangling pinakes edges "
        f"(default: {GateThresholds.max_pinakes_dangling_edge_rate})",
    )
    qa.add_argument(
        "--max-pinakes-unreconciled-rate",
        type=float,
        default=GateThresholds.max_pinakes_unreconciled_rate,
        help="maximum fraction of unreconciled pinakes nodes "
        f"(default: {GateThresholds.max_pinakes_unreconciled_rate})",
    )
    qa.set_defaults(handler=_cmd_qa)

    gen = subparsers.add_parser(
        "generate",
        help="expand a domain blueprint into many category specs (and a job)",
    )
    gen.add_argument(
        "blueprint",
        type=Path,
        help="path to the blueprint .yml (e.g. inputs/blueprints/world-cuisines.yml)",
    )
    gen.add_argument(
        "--out",
        type=Path,
        default=Path("inputs/categories"),
        help="directory the generated category .yml files are written to "
        "(default: inputs/categories/)",
    )
    gen.add_argument(
        "--job",
        type=Path,
        default=None,
        help="also write a runnable job .yml listing every generated category",
    )
    gen.add_argument(
        "--force",
        action="store_true",
        help="overwrite existing category/job files instead of refusing",
    )
    gen.add_argument(
        "--verify",
        action="store_true",
        help="query the Wikidata Query Service for each class's live entity "
        "count, record it as a trailing comment in the blueprint, and refuse "
        "any class that resolves to zero entities (requires network)",
    )
    gen.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="HTTP cache directory for --verify (default: <out>/.http-cache)",
    )
    gen.add_argument(
        "--dump",
        type=Path,
        default=None,
        help="retarget every wikidata_class stub at this local Wikidata dump/slice "
        "(source.type wikidata-dump), so the blueprint acquires fully offline; "
        "see engine/docs/wikidata-dump-runbook.md",
    )
    gen.add_argument(
        "--index",
        type=Path,
        default=None,
        help="dump-mode class-membership index beside the dump "
        "(default: the conventional <dump>.index.sqlite3 sidecar or a full scan)",
    )
    gen.add_argument(
        "--hydrate",
        default=None,
        help="dump-mode hydration profile every category opts into "
        "(e.g. 'default'; omit for label-only SPARQL parity)",
    )
    gen.add_argument(
        "--no-transitive",
        action="store_true",
        help="dump mode: select direct P31 instances only "
        "(default: P31/P279* transitive, matching build-slice)",
    )
    gen.add_argument(
        "--min-component-fraction",
        type=float,
        default=None,
        help="write this corpus connectivity floor into the generated --job "
        "(relax it for a single-domain dump slice that legitimately fragments)",
    )
    gen.add_argument(
        "--min-provenance-completeness",
        type=float,
        default=None,
        help="write this corpus provenance floor into the generated --job",
    )
    gen.set_defaults(handler=_cmd_generate)

    merge = subparsers.add_parser(
        "merge",
        help="assemble several dump blueprints + the pinakes export into "
        "one runnable merged-corpus job",
    )
    merge.add_argument(
        "blueprints",
        type=Path,
        nargs="+",
        help="one or more blueprint .yml files (dump mode: wikidata_class stubs)",
    )
    merge.add_argument(
        "--dump",
        type=Path,
        required=True,
        help="local Wikidata dump/slice every wikidata_class stub is sourced from",
    )
    merge.add_argument(
        "--index",
        type=Path,
        default=None,
        help="dump class-membership index (default: <dump>.index.sqlite3 sidecar)",
    )
    merge.add_argument(
        "--hydrate",
        default=None,
        help="dump-mode hydration profile every category opts into (e.g. 'default')",
    )
    merge.add_argument(
        "--no-transitive",
        action="store_true",
        help="select direct P31 instances only (default: P31/P279* transitive)",
    )
    merge.add_argument(
        "--pinakes",
        type=Path,
        default=None,
        help="pinakes canonical export root (nodes/ + edges/) to stitch in; "
        "e.g. ../build/corpus",
    )
    merge.add_argument(
        "--out",
        type=Path,
        default=Path("inputs/categories"),
        help="directory the generated category .yml files are written to",
    )
    merge.add_argument(
        "--job",
        type=Path,
        required=True,
        help="the runnable merged job .yml to write",
    )
    merge.add_argument(
        "--name",
        default="merged-dump",
        help="job name / output_root stem (default: merged-dump)",
    )
    merge.add_argument(
        "--force",
        action="store_true",
        help="overwrite existing category/job files instead of refusing",
    )
    merge.add_argument(
        "--min-component-fraction",
        type=float,
        default=None,
        help="write this corpus connectivity floor into the merged job",
    )
    merge.add_argument(
        "--min-provenance-completeness",
        type=float,
        default=None,
        help="write this corpus provenance floor into the merged job",
    )
    merge.add_argument(
        "--no-tiered",
        action="store_true",
        help="do not write the tiered-trust auto-admission policy into the job "
        "(default: tiered_trust on — QID-anchored + reference-backed facts "
        "auto-admit with a tier label, weaker acquired facts quarantine)",
    )
    merge.set_defaults(handler=_cmd_merge)

    package = subparsers.add_parser(
        "package",
        help="bundle a built corpus into a publishable .tar.gz + manifest",
    )
    package.add_argument(
        "source",
        type=Path,
        help="a job output root (out/<job>) or a corpus dataset directory",
    )
    package.add_argument(
        "--out",
        type=Path,
        default=Path("dist"),
        help="directory the archive and manifest are written to (default: dist/)",
    )
    package.add_argument(
        "--name",
        default=None,
        help="artifact name (default: the source directory's name)",
    )
    package.set_defaults(handler=_cmd_package)

    publish = subparsers.add_parser(
        "publish-corpus",
        help="publish build/corpus as corpus-<version>.tar.gz + a .sha256 sidecar",
    )
    publish.add_argument(
        "--corpus",
        type=Path,
        default=None,
        help="corpus dataset directory to publish (default: the repo-root "
        "build/corpus written by scripts/export-for-engine.ts)",
    )
    publish.add_argument(
        "--out",
        type=Path,
        default=Path("dist"),
        help="directory the archive, manifest and checksum are written to "
        "(default: dist/)",
    )
    publish.add_argument(
        "--version",
        default=None,
        help="artifact version (default: content-addressed — 12 hex digits of the "
        "corpus content digest, so identical bytes republish under one name)",
    )
    publish.add_argument(
        "--require-corpus",
        action="store_true",
        help="fail when the corpus is absent instead of no-opping (use in CI, "
        "where the export step ran immediately before)",
    )
    publish.add_argument(
        "--json",
        action="store_true",
        help="print a machine-readable summary (version, release tag, asset paths, "
        "sha256) instead of the human report — what the release workflow reads",
    )
    publish.set_defaults(handler=_cmd_publish_corpus)

    record = subparsers.add_parser(
        "record-doi",
        help="record a provider-minted DOI against a corpus release manifest",
    )
    record.add_argument(
        "manifest",
        type=Path,
        help="release manifest written by publish-corpus",
    )
    record.add_argument("doi", help="the DOI returned by Zenodo or DataCite")
    record.add_argument(
        "--doi-url",
        default=None,
        help="canonical DOI URL (default: https://doi.org/<DOI>)",
    )
    record.add_argument(
        "--archive",
        type=Path,
        default=None,
        help="the exact corpus-<version>.tar.gz; verifies version and archive sha256",
    )
    record.add_argument(
        "--version",
        default=None,
        help="corpus version (normally derived from --archive)",
    )
    record.add_argument(
        "--sha256",
        default=None,
        help="archive sha256 (normally derived from --archive)",
    )
    record.set_defaults(handler=_cmd_record_doi)

    serve = subparsers.add_parser(
        "serve",
        help="launch the read-only web explorer for a built corpus",
    )
    serve.add_argument(
        "source",
        type=Path,
        help="a job output root (out/<job>) or a corpus dataset directory",
    )
    serve.add_argument(
        "--host", default="127.0.0.1", help="bind host (default: 127.0.0.1)"
    )
    serve.add_argument(
        "--port", type=int, default=8000, help="bind port (default: 8000)"
    )
    serve.set_defaults(handler=_cmd_serve)

    index_wikidata = subparsers.add_parser(
        "index-wikidata",
        help="build an on-disk class-membership index over a Wikidata dump",
    )
    index_wikidata.add_argument(
        "dump",
        type=Path,
        help="local Wikidata JSON dump (latest-all.json.gz/.bz2/.json)",
    )
    index_wikidata.add_argument(
        "--out",
        type=Path,
        default=None,
        help="path to write the index to (default: <dump>.index.sqlite3 beside it)",
    )
    index_wikidata.set_defaults(handler=_cmd_index_wikidata)

    build_slice_cmd = subparsers.add_parser(
        "build-slice",
        help="compose a real, bounded Wikidata dump slice from blueprint classes "
        "via the live APIs (polite; no ~90 GB download)",
    )
    build_slice_cmd.add_argument(
        "blueprints",
        nargs="+",
        type=Path,
        help="blueprint .yml file(s) whose wikidata_class stubs seed the slice "
        "(e.g. inputs/blueprints/food-drink.yml inputs/blueprints/language.yml)",
    )
    build_slice_cmd.add_argument(
        "--out",
        required=True,
        type=Path,
        help="path to write the slice to; name it with a YYYYMMDD so provenance "
        "records the data's date (e.g. out/wikidata/wikidata-20260712-slice.json.gz)",
    )
    build_slice_cmd.add_argument(
        "--limit-per-class",
        type=int,
        default=200,
        help="max members to draw from each class (politeness bound; default: 200)",
    )
    build_slice_cmd.add_argument(
        "--no-transitive",
        action="store_true",
        help="select direct P31 instances only (default: P31/P279* transitive)",
    )
    build_slice_cmd.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="HTTP cache directory (default: <out-dir>/.http-cache)",
    )
    build_slice_cmd.set_defaults(handler=_cmd_build_slice)

    media_manifest = subparsers.add_parser(
        "build-media-manifest",
        help="re-resolve the media asset manifest (real IPA/music audio and 3D "
        "artifact models) against Wikimedia Commons and rewrite the artifact",
    )
    media_manifest.add_argument(
        "--out",
        type=Path,
        default=MEDIA_MANIFEST_TSV,
        help=f"path to write the manifest to (default: {MEDIA_MANIFEST_TSV})",
    )
    media_manifest.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="HTTP cache directory (default: <out-dir>/.http-cache)",
    )
    media_manifest.set_defaults(handler=_cmd_build_media_manifest)

    catalog = subparsers.add_parser(
        "catalog",
        help="print the corpus catalog (every category and its stats) as a table",
    )
    catalog.add_argument(
        "path",
        type=Path,
        help="a job's output root (holding catalog.json) or the catalog.json itself",
    )
    catalog.set_defaults(handler=_cmd_catalog)

    sync = subparsers.add_parser(
        "sync-wikidata",
        help="incrementally upsert a corpus from a fresher dump slice: diff by "
        "QID, re-hydrate + re-export only the changed entities, prove idempotency",
    )
    sync.add_argument(
        "job",
        type=Path,
        help="the job that built the corpus (its wikidata-dump categories map "
        "changed QIDs to labels/dimensions)",
    )
    sync.add_argument(
        "--old-dump",
        type=Path,
        required=True,
        help="the slice the corpus was last built from",
    )
    sync.add_argument(
        "--new-dump",
        type=Path,
        required=True,
        help="the fresher slice to diff against and upsert from",
    )
    sync.add_argument(
        "--new-index",
        type=Path,
        default=None,
        help="class-membership index for the new dump (default: <new-dump>."
        "index.sqlite3 sidecar, else a bounded scan)",
    )
    sync.add_argument(
        "--work-dir",
        type=Path,
        default=None,
        help="where the delta dump + delta corpus are written (default: "
        "<output_root>/sync)",
    )
    sync.add_argument(
        "--corpus",
        type=Path,
        default=None,
        help="the base corpus dataset to verify the idempotent load over "
        "(default: <output_root>/corpus)",
    )
    sync.add_argument(
        "--since",
        default=None,
        metavar="DURATION",
        help="skip the sync if one was already recorded within DURATION (e.g. "
        "24h, 7d); reuses the --since scheduling window at entity granularity",
    )
    sync.set_defaults(handler=_cmd_sync_wikidata)
    return parser


def _cmd_fetch(args: argparse.Namespace) -> int:
    try:
        spec = load_category(args.category)
    except CategorySpecError as exc:
        return _fail(str(exc))

    cache_dir: Path = args.cache_dir or args.out / ".http-cache"

    # Capture the HTTP client (if one is built) so its cache/retry counters can
    # be folded into the run report.
    client: HttpClient | None = None

    def http_factory() -> HttpClient:
        nonlocal client
        client = HttpClient(cache_dir=cache_dir)
        return client

    try:
        adapter = build_adapter(spec, http_factory=http_factory)
    except AdapterSelectionError as exc:
        return _fail(str(exc))

    def http_stats() -> HttpStats:
        return client.stats if client is not None else HttpStats()

    out_path: Path = args.out / f"{spec.id}.jsonl"
    report_path: Path = args.out / f"{spec.id}.report.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with out_path.open("w", encoding="utf-8") as handle:

            def sink(record: RawRecord) -> None:
                handle.write(record_to_jsonl(record))
                handle.write("\n")

            report = run_acquisition(adapter, spec, sink, http_stats=http_stats)
    except OSError as exc:
        return _fail(f"failed to fetch {spec.id!r}: {exc}")

    report.write(report_path)
    print(
        f"wrote {report.row_count} record(s) to {out_path} "
        f"({report.error_count} error(s)); report at {report_path}"
    )
    return 2 if report.row_count == 0 and report.error_count else 0


def _cmd_normalize(args: argparse.Namespace) -> int:
    try:
        spec = load_category(args.category)
    except CategorySpecError as exc:
        return _fail(str(exc))
    try:
        records = read_raw_records(args.raw)
    except PipelineError as exc:
        return _fail(str(exc))

    reconciler: WikidataReconciler | None = None
    if args.reconcile:
        cache_dir: Path = args.cache_dir or args.out / ".http-cache"
        reconciler = WikidataReconciler(HttpClient(cache_dir=cache_dir))

    getty_index: GettyIndex | None = None
    if args.getty_dump is not None:
        try:
            getty_index = GettyIndex.from_records(read_raw_records(args.getty_dump))
        except PipelineError as exc:
            return _fail(str(exc))

    try:
        result = normalize_records(
            records, spec, reconciler=reconciler, getty_index=getty_index
        )
        write_result(result, args.out)
    except (MapperError, CategorizeError, PipelineError) as exc:
        return _fail(str(exc))

    errors = validate_directory(args.out)
    if errors:
        for error in errors:
            print(str(error), file=sys.stderr)
        print(f"{len(errors)} validation error(s)", file=sys.stderr)
        return 1
    print(
        f"wrote {len(result.nodes)} node(s) and {len(result.edges)} edge(s) "
        f"to {args.out}; TSV valid"
    )
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    errors = validate_directory(directory)
    if not errors:
        print(f"{directory}: TSV files valid")
        return 0
    for error in errors:
        print(str(error), file=sys.stderr)
    print(f"{len(errors)} validation error(s)", file=sys.stderr)
    return 1


def _cmd_metrics(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    metrics = metrics_for_dataset(directory)
    if args.out is not None:
        out_path: Path = args.out
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(to_json(metrics) + "\n", encoding="utf-8")
        print(f"wrote metrics to {out_path}")
    print(render_summary(metrics))
    return 0


def _cmd_link(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    try:
        dimensions = _parse_dimensions(args.dimensions)
    except ValueError as exc:
        return _fail(str(exc))

    nodes, edges = read_dataset(directory)
    if not nodes:
        return _fail(f"{directory} holds no node TSV files to link")

    run = run_linkers(nodes, edges, select_linkers(dimensions))
    write_result(
        NormalizationResult(nodes=run.nodes, edges=run.edges), args.out
    )

    out_dir: Path = args.out
    metrics = metrics_for_dataset(out_dir)
    metrics_path = out_dir / "metrics.json"
    metrics_path.write_text(to_json(metrics) + "\n", encoding="utf-8")

    errors = validate_directory(out_dir)
    if errors:
        for error in errors:
            print(str(error), file=sys.stderr)
        print(f"{len(errors)} validation error(s)", file=sys.stderr)
        return 1

    report = run.report
    print(
        f"linked {report.input_edges} -> {report.output_edges} edge(s) "
        f"(+{report.inferred_edges} inferred, +{report.created_nodes} node(s)) "
        f"on {', '.join(report.dimensions)}; metrics at {metrics_path}"
    )
    print(render_summary(metrics))
    return 0


def _cmd_enrich(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    try:
        dimensions = _parse_dimensions(args.dimensions)
        profile = get_profile(args.profile)
    except (ValueError, UnknownProfileError) as exc:
        return _fail(str(exc))
    languages = tuple(
        code.strip() for code in args.languages.split(",") if code.strip()
    )

    nodes, edges = read_dataset(directory)
    if not nodes:
        return _fail(f"{directory} holds no node TSV files to enrich")

    stats = DumpReadStats()
    try:
        lookup = build_qid_lookup(args.dump, corpus_qids(nodes), stats=stats)
    except WikidataDumpError as exc:
        return _fail(str(exc))

    enriched, report = enrich_nodes(
        nodes,
        lookup,
        profile=profile,
        languages=languages,
        dump_version=resolve_dump_version(args.dump),
    )

    run = run_linkers(enriched, edges, select_linkers(dimensions))
    write_result(NormalizationResult(nodes=run.nodes, edges=run.edges), args.out)

    out_dir: Path = args.out
    metrics = metrics_for_dataset(out_dir)
    metrics_path = out_dir / "metrics.json"
    metrics_path.write_text(to_json(metrics) + "\n", encoding="utf-8")

    errors = validate_directory(out_dir)
    if errors:
        for error in errors:
            print(str(error), file=sys.stderr)
        print(f"{len(errors)} validation error(s)", file=sys.stderr)
        return 1

    link = run.report
    print(report.render())
    print(
        f"linked {link.input_edges} -> {link.output_edges} edge(s) "
        f"(+{link.inferred_edges} inferred, +{link.created_nodes} node(s)) "
        f"on {', '.join(link.dimensions)}; metrics at {metrics_path}"
    )
    print(render_summary(metrics))
    return 0


def _cmd_rebuild_indexes(args: argparse.Namespace) -> int:
    try:
        report = rebuild_indexes(load_snapshot(args.snapshot), args.out)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        return _fail(str(exc))
    print(
        f"rebuilt Neo4j ({report.node_count} nodes, {report.edge_count} edges, "
        f"{report.neo4j_bytes} bytes) and DuckDB ({report.duckdb_bytes} bytes) "
        f"in {report.wall_seconds:.3f}s"
    )
    print(f"fingerprint: {report.fingerprint.digest}")
    return 0


def _cmd_to_neo4j(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    try:
        if args.mode == "admin":
            plan = generate_import_script(directory, out_dir=args.out)
            print(
                f"wrote neo4j-admin import script to {plan.script_path} "
                f"({len(plan.node_files)} node file(s), "
                f"{len(plan.edge_files)} edge file(s))"
            )
        else:
            report = load_corpus(
                directory, constraints=not args.no_constraints
            )
            print(
                f"applied {len(report.constraints)} constraint/index "
                f"statement(s) and ran {len(report.statements)} LOAD CSV "
                f"statement(s) against Neo4j"
            )
    except (
        AdminImportError,
        Neo4jConfigError,
        Neo4jDriverNotInstalled,
    ) as exc:
        return _fail(str(exc))
    return 0


def _cmd_neo4j_counts(args: argparse.Namespace) -> int:
    if args.dataset is not None:
        if not args.dataset.is_dir():
            return _fail(f"{args.dataset} is not a directory")
        report = verify_idempotent_load(args.dataset)
        summary = report.counts
        state = "idempotent" if report.idempotent else "NOT idempotent"
        print(f"offline MERGE double-load of {args.dataset}: {state}")
        print(f"node counts by label (total {summary.node_total}):")
        for label, count in summary.nodes_by_label.items():
            print(f"  {label}: {count}")
        print(f"edge counts by type (total {summary.edge_total}):")
        for edge_type, count in summary.edges_by_type.items():
            print(f"  {edge_type}: {count}")
        return 0 if report.idempotent else 1
    try:
        summary = count_summary()
    except (Neo4jConfigError, Neo4jDriverNotInstalled) as exc:
        return _fail(str(exc))
    print(f"node counts by label (total {summary.node_total}):")
    for label, count in summary.nodes_by_label.items():
        print(f"  {label}: {count}")
    print(f"edge counts by type (total {summary.edge_total}):")
    for edge_type, count in summary.edges_by_type.items():
        print(f"  {edge_type}: {count}")
    return 0


def _cmd_graphrag_index(args: argparse.Namespace) -> int:
    try:
        result = run_index_build(
            model=args.model,
            index_name=args.index_name,
            similarity=args.similarity,
            batch_size=args.batch_size,
        )
    except (
        EmbedderNotInstalled,
        Neo4jConfigError,
        Neo4jDriverNotInstalled,
    ) as exc:
        return _fail(str(exc))
    print(
        f"embedded {result.embedded} of {result.node_count} node(s) "
        f"(dim {result.dimension}) and built vector index "
        f"{result.index_name!r} ({result.similarity})"
    )
    return 0


def _cmd_from_neo4j(args: argparse.Namespace) -> int:
    try:
        result = export_to_tsv(args.out)
    except (
        Neo4jConfigError,
        Neo4jDriverNotInstalled,
        Neo4jExportError,
    ) as exc:
        return _fail(str(exc))
    print(
        f"exported {result.node_count} node(s) and "
        f"{result.edge_count} edge(s) to {args.out}"
    )
    return 0


def _cmd_to_datalog(args: argparse.Namespace) -> int:
    try:
        engines = engines_for_choice(args.engine)
        result = export_dataset(
            args.directory,
            args.out,
            engines,
            include_rules=args.rules,
            include_constraints=args.constraints,
            include_schema_constraints=args.schema_constraints,
            tier=args.tier,
        )
    except DatalogExportError as exc:
        return _fail(str(exc))

    notes = []
    if args.tier:
        notes.append(f"tier={args.tier}")
    if args.rules:
        notes.append("rules")
    if args.constraints:
        notes.append("constraints")
    if args.schema_constraints:
        notes.append("schema-constraints")
    rules_note = f" with {' + '.join(notes)}" if notes else ""
    print(
        f"projected {result.fact_count} fact(s){rules_note} to {args.out} "
        f"for {', '.join(engine.value for engine in engines)}"
    )
    for engine in engines:
        label = "load" if engine is Engine.SWIPL else "run"
        print(f"  {label}: {result.load_hint(engine)}")
    return 0


def _cmd_datalog_materialize(args: argparse.Namespace) -> int:
    exclude = tuple(args.exclude or ())
    # Every tier materialises the shared inference library; --tier only scopes
    # which rows are projected under it.
    rule_library = RULES
    known_heads = {rule.name for rule in rule_library}
    unknown = [name for name in exclude if name not in known_heads]
    if unknown:
        return _fail(
            f"--exclude names unknown rule head(s): {', '.join(sorted(unknown))} "
            f"(known: {', '.join(sorted(known_heads))})"
        )
    rules = tuple(rule for rule in rule_library if rule.name not in exclude)

    try:
        keep_row = tier_row_filter(args.tier)
        # Include the P279 taxonomy so the instance_of closure rule has its
        # subclass_of base relation (mirrors export_dataset's rule-bearing path).
        facts = collect_facts(
            args.directory, include_taxonomy=True, keep_row=keep_row
        )
        souffle = shutil.which("souffle")
        if souffle is None:
            summary = summarize(facts, rules)
            runtime = None
        else:
            with tempfile.TemporaryDirectory(prefix="pinakes-souffle-") as temp:
                program_dir = Path(temp) / "program"
                output_dir = Path(temp) / "output"
                export_dataset(
                    args.directory,
                    program_dir,
                    (Engine.SOUFFLE,),
                    include_rules=True,
                    tier=args.tier,
                    rule_library=rules,
                )
                execution = materialize_souffle(
                    program_dir,
                    facts,
                    rules,
                    souffle=souffle,
                    output_dir=output_dir,
                )
            summary = execution.summary
            runtime = execution.runtime_seconds
    except (
        DatalogExportError,
        MaterializeError,
        SouffleMaterializationError,
    ) as exc:
        return _fail(str(exc))

    if runtime is None:
        print("materialization engine: Python fallback (souffle not found)")
    else:
        print(f"materialization engine: souffle (runtime {runtime:.3f}s)")
    print(f"base relations read ({len(summary.base_relations)}):")
    for predicate, count in summary.base_relations.items():
        print(f"  {predicate}: {count}")
    print(f"derived relations (total {summary.derived_total}):")
    for predicate, count in summary.derived_relations.items():
        print(f"  {predicate}: {count}")
    if exclude:
        print(f"engine-only (not materialised): {', '.join(sorted(exclude))}")
    if args.json is not None:
        payload = summary.to_json()
        if exclude:
            payload["engine_only"] = sorted(exclude)
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(
            json.dumps(payload, indent=2) + "\n", encoding="utf-8"
        )
        print(f"wrote manifest to {args.json}")
    return 0


def _cmd_schema_constraints(args: argparse.Namespace) -> int:
    try:
        constraints = load_edge_constraints()
        # Include the P279 taxonomy so class membership closes before the from/to
        # type checks negate over it (mirrors the export's rule-bearing path).
        facts = list(collect_facts(args.directory, include_taxonomy=True))
    except (DatalogExportError, SchemaConstraintError) as exc:
        return _fail(str(exc))
    if not constraints:
        return _fail(
            "no edge constraints found (missing edge_constraints.tsv artifact)"
        )

    report = schema_violation_report(facts, constraints)
    print(f"schema v{report.schema_version}: {report.total} violation(s)")
    for relation, count in report.counts.items():
        marker = "  " if count == 0 else "! "
        print(f"{marker}{relation}: {count}")

    if args.json is not None:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(
            json.dumps(report.to_json(), indent=2) + "\n", encoding="utf-8"
        )
        print(f"wrote report to {args.json}")

    if args.baseline is not None:
        try:
            baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
        except OSError as exc:
            return _fail(f"cannot read baseline {args.baseline}: {exc}")
        base_counts = baseline.get("counts", {})
        regressions = [
            (relation, count, base_counts.get(relation, 0))
            for relation, count in report.counts.items()
            if count > base_counts.get(relation, 0)
        ]
        if regressions:
            for relation, count, allowed in regressions:
                print(f"REGRESSION {relation}: {count} > baseline {allowed}")
            return _fail(
                f"{len(regressions)} schema-violation relation(s) exceeded the baseline"
            )
        print(f"ratchet ok (baseline {args.baseline})")
    return 0


def _cmd_rules_registry(args: argparse.Namespace) -> int:
    if args.regenerate:
        entries = build_registry()
        problems = validate_registry(entries)
        if problems:
            for problem in problems:
                print(f"PROBLEM {problem.rule_id}: {problem.problem}")
            return _fail(
                f"refusing to regenerate: {len(problems)} registry problem(s)"
            )
        count = write_registry(entries, REGISTRY_TSV)
        print(f"regenerated {count} rule(s) to {REGISTRY_TSV}")
        return 0

    # Validate the committed registry — the QA gate. Also confirm it is in sync with a
    # fresh build (a drifted committed TSV means someone edited a rule without
    # regenerating), so `rules-registry` alone catches both malformed and stale rows.
    committed = load_registry()
    problems = validate_registry(committed)
    from collections import Counter

    by_layer = Counter(entry.layer for entry in committed)
    by_status = Counter(entry.status for entry in committed)
    print(f"rules registry: {len(committed)} rule(s)")
    for layer, count in sorted(by_layer.items()):
        print(f"  layer {layer}: {count}")
    for status, count in sorted(by_status.items()):
        print(f"  status {status}: {count}")

    fresh = build_registry()
    if committed != fresh:
        problems = [*problems]
        print("DRIFT the committed registry differs from a fresh build")

    if args.json is not None:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "rules": [entry.to_row() for entry in committed],
            "problems": [
                {"rule_id": p.rule_id, "problem": p.problem} for p in problems
            ],
        }
        args.json.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"wrote registry to {args.json}")

    if problems:
        for problem in problems:
            print(f"PROBLEM {problem.rule_id}: {problem.problem}")
        return _fail(f"{len(problems)} registry problem(s)")
    if committed != fresh:
        return _fail("committed registry is stale (run rules-registry --regenerate)")
    print("registry ok (well-formed, in sync)")
    return 0


def _cmd_run(args: argparse.Namespace) -> int:
    try:
        job = load_job(args.job)
    except JobConfigError as exc:
        return _fail(str(exc))

    if args.stages is not None:
        job = replace(job, stages=tuple(s for s in STAGE_ORDER if s in args.stages))

    force_ids: frozenset[str] | None = None
    if args.since is not None:
        outcome = _select_refresh(job, args.since)
        if isinstance(outcome, int):  # nothing stale, or a parse error
            return outcome
        force_ids = outcome

    # The full pipeline assembles the stitched, linked, exported corpus (US-008);
    # a subset just runs those per-category stages, leaving the islands disjoint.
    if set(job.stages) == set(STAGE_ORDER):
        try:
            build = build_corpus(
                job,
                force=args.force,
                force_ids=force_ids,
                workers=args.workers,
                qa=corpus_qa_policy(job),
                min_component_fraction=corpus_component_fraction(job),
            )
        except CorpusBuildError as exc:
            return _fail(str(exc))
        print(_render_corpus(build))
        return 0

    run = run_job(job, force=args.force, force_ids=force_ids, workers=args.workers)
    print(f"job {run.name}: {len(run.categories)} category(ies)")
    print(run.summary)
    return 1 if run.failures else 0


def _select_refresh(job: Job, since_text: str) -> frozenset[str] | int:
    """Grade *job*'s categories against ``--since``, logging the decision.

    Returns the set of stale category ids to force-refresh, or an exit code when
    the duration is invalid (``2``) or every category is already fresh (``0``).
    A line is always appended to the refresh log so the scheduled run is audited.
    """
    try:
        since = parse_duration(since_text)
    except DurationError as exc:
        return _fail(str(exc))

    now = datetime.now(UTC)
    selection = select_stale(
        job.categories, load_catalog(job.output_root), since, now=now
    )
    log_path = write_refresh_log(job.output_root, selection, now=now)
    print(f"{selection.summary}; logged to {log_path}")
    if not selection.refreshed:
        print("nothing to refresh — every category is up to date")
        return 0
    print(f"refreshing: {', '.join(selection.refreshed)}")
    return frozenset(selection.refreshed)


def _render_corpus(build: CorpusBuild) -> str:
    """Summarise a finished corpus build for the CLI."""
    metrics = build.metrics
    qa = "ok" if build.qa.ok else f"{len(build.qa.violations)} violation(s)"
    lines = [
        f"corpus {build.name}: {metrics.node_count} node(s), "
        f"{metrics.edge_count} edge(s) -> {build.dataset_dir}",
        f"  connectivity: largest component "
        f"{metrics.largest_component_fraction:.0%} "
        f"({'connected' if build.connected else 'FRAGMENTED'})",
        f"  qa: {qa}",
    ]
    if build.tiers is not None:
        composition = ", ".join(
            f"{tier} {count}" for tier, count in build.tiers.nodes_by_tier.items()
        )
        tier_qa = build.tier_qa
        tier_status = (
            "ok"
            if tier_qa is None or tier_qa.ok
            else f"{len(tier_qa.violations)} violation(s)"
        )
        lines.append(f"  tiers (nodes): {composition or 'none'} [qa: {tier_status}]")
    lines += [
        f"  neo4j: {build.import_plan.script_path}",
        f"  datalog: {build.datalog.fact_count} fact(s) -> "
        f"{build.datalog.programs[Engine.SWIPL].parent}",
    ]
    return "\n".join(lines)


def _cmd_qa(args: argparse.Namespace) -> int:
    directory: Path = args.directory
    if not directory.is_dir():
        return _fail(f"{directory} is not a directory")
    thresholds = GateThresholds(
        min_rows=args.min_rows,
        max_duplicate_rate=args.max_duplicate_rate,
        min_provenance_completeness=args.min_provenance_completeness,
        max_dangling_edge_rate=args.max_dangling_edge_rate,
        max_unreconciled_rate=args.max_unreconciled_rate,
        min_pinakes_provenance_completeness=(
            args.min_pinakes_provenance_completeness
        ),
        max_pinakes_duplicate_rate=args.max_pinakes_duplicate_rate,
        max_pinakes_dangling_edge_rate=args.max_pinakes_dangling_edge_rate,
        max_pinakes_unreconciled_rate=args.max_pinakes_unreconciled_rate,
    )
    report = evaluate_directory(directory, thresholds)
    if args.out is not None:
        report.write(args.out)
        print(f"wrote QA report to {args.out}")
    if args.markdown_out is not None:
        report.write_markdown(args.markdown_out)
        print(f"wrote QA report to {args.markdown_out}")
    print(report.render_summary())
    if report.violations and args.fail_on_violation:
        return 1
    return 0


def _cmd_generate(args: argparse.Namespace) -> int:
    count_fn = None
    if args.verify:
        from functools import partial

        from pinakes_engine.acquire.wikidata import fetch_count

        cache_dir: Path = args.cache_dir or args.out / ".http-cache"
        count_fn = partial(fetch_count, HttpClient(cache_dir=cache_dir))
    dump: DumpSource | None = None
    if args.dump is not None:
        dump = DumpSource(
            path=args.dump,
            index=args.index,
            hydrate=args.hydrate,
            transitive=not args.no_transitive,
        )
    elif args.index is not None or args.hydrate is not None:
        return _fail("--index/--hydrate require --dump (dump mode)")
    try:
        result = generate(
            args.blueprint,
            args.out,
            job=args.job,
            force=args.force,
            verify=args.verify,
            count_fn=count_fn,
            dump=dump,
            min_component_fraction=args.min_component_fraction,
            min_provenance_completeness=args.min_provenance_completeness,
        )
    except (BlueprintError, WikidataSparqlError) as exc:
        return _fail(str(exc))
    print(
        f"generated {len(result.categories)} category spec(s) to {args.out}"
    )
    if result.job is not None:
        print(f"  job: {result.job} (run: pinakes_engine run {result.job})")
    return 0


def _cmd_merge(args: argparse.Namespace) -> int:
    dump = DumpSource(
        path=args.dump,
        index=args.index,
        hydrate=args.hydrate,
        transitive=not args.no_transitive,
    )
    try:
        result = write_merged_job(
            args.blueprints,
            args.out,
            args.job,
            dump=dump,
            name=args.name,
            pinakes_export=args.pinakes,
            force=args.force,
            min_component_fraction=args.min_component_fraction,
            min_provenance_completeness=args.min_provenance_completeness,
            tiered_trust=not args.no_tiered,
        )
    except (BlueprintError, MergeError) as exc:
        return _fail(str(exc))
    print(
        f"merged {len(args.blueprints)} blueprint(s) into "
        f"{len(result.categories)} category spec(s) at {args.out}"
    )
    print(f"  job: {result.job} (run: pinakes_engine run {result.job})")
    return 0


def _cmd_package(args: argparse.Namespace) -> int:
    try:
        result = package_corpus(args.source, args.out, name=args.name)
    except PackageError as exc:
        return _fail(str(exc))
    print(
        f"packaged {result.name}: {len(result.files)} file(s), "
        f"{result.total_bytes} byte(s) -> {result.archive}"
    )
    print(f"  manifest: {result.manifest} ({result.digest})")
    by_class = result.licenses.get("records_by_class", {})
    if by_class:
        summary = ", ".join(f"{cls}={count}" for cls, count in by_class.items())
        print(f"  licenses: {summary}")
    return 0


def _cmd_publish_corpus(args: argparse.Namespace) -> int:
    source = args.corpus if args.corpus is not None else default_corpus_dir()
    try:
        result = publish_corpus(source, args.out, version=args.version)
    except CorpusMissingError as exc:
        if args.require_corpus:
            return _fail(str(exc))
        # Not an error: the corpus is a regenerable build output that simply has
        # not been exported in this checkout. Say what to run, and do nothing.
        if args.json:
            print(json.dumps(nothing_published_summary(str(exc)), indent=2))
        else:
            print(f"nothing to publish: {exc}")
        return 0
    except PackageError as exc:
        return _fail(str(exc))
    if args.json:
        print(json.dumps(publish_summary(result), indent=2))
        return 0
    print(
        f"published {result.name}: {len(result.package.files)} file(s), "
        f"{result.package.total_bytes} byte(s) -> {result.archive}"
    )
    print(f"  sha256:   {result.sha256}  ({result.checksum})")
    print(f"  manifest: {result.manifest} ({result.package.digest})")
    return 0


def _cmd_record_doi(args: argparse.Namespace) -> int:
    if not args.manifest.is_file():
        return _fail(f"Manifest not found: {args.manifest}")
    try:
        changed = record_doi(
            args.manifest,
            args.doi,
            args.doi_url,
            archive=args.archive,
            version=args.version,
            sha256=args.sha256,
        )
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        return _fail(str(exc))
    state = "recorded" if changed else "already recorded"
    print(f"{state} DOI {args.doi} in {args.manifest}")
    return 0


def _cmd_serve(args: argparse.Namespace) -> int:
    try:
        from pinakes_engine.explorer import create_app, run_server
        from pinakes_engine.explorer.data import CorpusError
    except ImportError:
        return _fail(
            "the web explorer needs the 'gui' extra: "
            "pip install 'pinakes_engine[gui]'"
        )
    source: Path = args.source
    if not source.is_dir():
        return _fail(f"{source} is not a directory")
    try:
        app = create_app(source)
    except CorpusError as exc:
        return _fail(str(exc))
    print(f"serving {source} at http://{args.host}:{args.port}")
    run_server(app, host=args.host, port=args.port)
    return 0


def _cmd_index_wikidata(args: argparse.Namespace) -> int:
    dump: Path = args.dump
    out: Path = args.out or default_index_path(dump)
    stats = DumpReadStats()
    try:
        index = build_index(dump, out, stats=stats)
    except WikidataDumpError as exc:
        return _fail(str(exc))
    print(
        f"indexed {stats.entities} entit(ies) ({stats.skipped} skipped) from "
        f"{dump} (v{index.fingerprint.version}): "
        f"{index.class_count} class(es) with members, "
        f"{index.subclass_parent_count} subclass parent(s) -> {out}"
    )
    return 0


def _cmd_build_slice(args: argparse.Namespace) -> int:
    transitive = not args.no_transitive
    classes: list[SliceClass] = []
    try:
        for blueprint in args.blueprints:
            classes.extend(blueprint_classes(blueprint, transitive=transitive))
    except WikidataSliceError as exc:
        return _fail(str(exc))

    out: Path = args.out
    cache_dir: Path = args.cache_dir or out.parent / ".http-cache"
    http = HttpClient(cache_dir=cache_dir)
    try:
        manifest = build_slice(
            http, classes, out, limit_per_class=args.limit_per_class
        )
    except WikidataSliceError as exc:
        return _fail(str(exc))

    print(
        f"wrote {manifest.entity_total} entit(ies) from {len(classes)} class(es) "
        f"to {out} (v{manifest.dump_version}); "
        f"manifest at {out.with_name(out.name + '.manifest.json')}"
    )
    for domain, detail in manifest.as_dict()["domains"].items():
        print(f"  {domain}: {detail['obtained']} entit(ies)")
    stats = http.stats
    print(
        f"  http: {stats.cache_hits} cache hit(s), "
        f"{stats.cache_misses} miss(es), {stats.retries} retr(ies)"
    )
    return 2 if manifest.entity_total == 0 else 0


def _cmd_build_media_manifest(args: argparse.Namespace) -> int:
    out: Path = args.out
    cache_dir: Path = args.cache_dir or out.parent / ".http-cache"
    http = HttpClient(cache_dir=cache_dir)
    try:
        assets = build_manifest(
            http, retrieved_at=utc_now_iso(), seed=COMMONS_SEED
        )
    except (CommonsLookupError, MediaManifestError) as exc:
        return _fail(str(exc))

    written = write_manifest_tsv(assets, out)
    print(f"wrote {written} media asset(s) to {out}")
    for coverage in coverage_by_role(assets):
        types = ", ".join(coverage.entity_types) or "-"
        print(
            f"  {coverage.role} ({coverage.media_type}): {coverage.assets} "
            f"asset(s) over {coverage.entities} entit(ies) [{types}]"
        )
    for license_class, count in license_partition(assets).items():
        print(f"  licence {license_class}: {count} asset(s)")
    stats = http.stats
    print(
        f"  http: {stats.cache_hits} cache hit(s), "
        f"{stats.cache_misses} miss(es), {stats.retries} retr(ies)"
    )
    return 2 if written == 0 else 0


def _cmd_catalog(args: argparse.Namespace) -> int:
    path: Path = args.path
    if not path.exists():
        return _fail(f"{path} does not exist")
    print(render_table(load_catalog(path)))
    return 0


def _cmd_sync_wikidata(args: argparse.Namespace) -> int:
    try:
        job = load_job(args.job)
    except JobConfigError as exc:
        return _fail(str(exc))
    for label, path in (("old", args.old_dump), ("new", args.new_dump)):
        if not path.exists():
            return _fail(f"{label} dump not found: {path}")

    work_dir: Path = args.work_dir or job.output_root / "sync"
    now = datetime.now(UTC)

    if args.since is not None:
        try:
            window = parse_duration(args.since)
        except DurationError as exc:
            return _fail(str(exc))
        previous = last_sync_at(job.output_root)
        if previous is not None and previous > now - window:
            print(
                f"last sync {previous.isoformat()} is within {args.since}; "
                "skipping (pass a smaller --since or omit it to force)"
            )
            return 0

    try:
        result = run_upsert(
            job,
            args.old_dump,
            args.new_dump,
            work_dir=work_dir,
            new_index=args.new_index,
            corpus_dir=args.corpus,
        )
    except (CorpusBuildError, WikidataDumpError) as exc:
        return _fail(str(exc))

    log_path = write_sync_log(job.output_root, result, now=now)
    print(_render_upsert(result))
    print(f"  logged to {log_path}")
    return 0 if result.idempotent else 1


def _render_upsert(result: UpsertResult) -> str:
    """Summarise an incremental upsert for the CLI."""
    plan = result.plan
    lines = [f"sync {plan.summary}"]
    if not result.rebuilt:
        lines.append("  no changed entity belongs to a dump category — nothing rebuilt")
        return "\n".join(lines)
    lines.append(
        f"  re-hydrated {len(plan.upsert_qids)} entit(ies) across "
        f"{len(result.categories)} categor(ies): {', '.join(result.categories)}"
    )
    if result.delta_corpus is not None:
        lines.append(f"  delta corpus -> {result.delta_corpus}")
    if result.delta_report is not None:
        counts = result.delta_report.counts
        lines.append(
            f"  delta: {counts.node_total} node(s), {counts.edge_total} edge(s), "
            f"idempotent={result.delta_report.idempotent}"
        )
    if result.upsert_report is not None:
        counts = result.upsert_report.counts
        lines.append(
            f"  corpus after upsert: {counts.node_total} node(s), "
            f"{counts.edge_total} edge(s), idempotent={result.upsert_report.idempotent}"
        )
    if plan.removed_in_corpus:
        lines.append(
            f"  note: {len(plan.removed_in_corpus)} removed QID(s) remain in the "
            "corpus (upsert never deletes)"
        )
    return "\n".join(lines)


def _parse_dimensions(value: str) -> list[Dimension]:
    """Parse a comma-separated ``--dimensions`` value into :class:`Dimension`s.

    Raises:
        ValueError: If the value is empty or names an unknown dimension.
    """
    tokens = [token.strip() for token in value.split(",") if token.strip()]
    if not tokens:
        raise ValueError("no dimensions given")
    known = {dim.value for dim in Dimension}
    dimensions: list[Dimension] = []
    for token in tokens:
        if token not in known:
            raise ValueError(
                f"unknown dimension {token!r} (choose from {', '.join(sorted(known))})"
            )
        dimensions.append(Dimension(token))
    return dimensions


def _fail(message: str) -> int:
    print(f"error: {message}", file=sys.stderr)
    return 2


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
