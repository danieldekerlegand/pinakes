# pinakes documentation

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

**pinakes** is the knowledge and data hub — scraping, data correspondences, and visualization over a Wikidata-anchored canonical graph. Its ML half was split out to **lugh**; generic format translation is moving to **agora**. It is bound for open-source release, so nothing commercial belongs here.

The map. Structured per the ecosystem
[documentation standard](../../rosetta/docs/reference/documentation-standard.md) —
**a document not linked here does not exist**.

## Guides

*task-oriented — how to do one thing*

**None.** `docs/guides/` held one file, [Ralph Workflow](archive/ralph-workflow.md), and it was
archived on 2026-09-03 when the loop it describes stopped being runnable here. pinakes currently
has no task-oriented guide — an accurate empty section beats a heading a reader mistakes for an
oversight. The nearest live equivalents are the two [runbooks](#runbooks) and the operational
sections of [`CLAUDE.md`](../CLAUDE.md).

## Reference

*information-oriented — what it is*

- [pinakes Data Schema & Integration Plan](reference/DATA_SCHEMA.md)
- [Canonical Node/Edge Schema — the shared data contract](reference/canonical-schema.md)
- [Pinakes on the Koine capability bus (KCB)](reference/capability-bus.md)
- [Civilizations write-back (US-003)](reference/civilizations-writeback.md)
- [Progressive summary/detail loading (US-004)](reference/progressive-loading.md)
- [PWA & Offline Support (US-011)](reference/pwa-offline.md)
- [Pinakes as a self-describing koine participant](reference/self-describing-participant.md)
- [SLM pilot — the prompt-template contract](reference/slm-prompt-contract.md)
- [Tasklist ledger — every completed tasklist and the commit it merged as](reference/tasklist-ledger.md)
- [Wikibase property ontology — the canonical schema as statements](reference/wikibase-property-ontology.md)

## Explanation

*understanding-oriented — why it is this way*

- [Data Attribution & Licensing](explanation/ATTRIBUTION.md)
- [Linguistic Distance Analysis Feature](explanation/LINGUISTIC_DISTANCE_FEATURE.md)
- [Extracting `ml/` → `lugh` — the fine-tuning platform](explanation/LUGH-EXTRACTION-PLAN.md)
- [Phonetic Feature-Based Distance Weighting (IPA+)](explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md)
- [Security & Hardening](explanation/SECURITY.md)
- [Language Family Tree Multi-View Visualization - Implementation Summary](explanation/VISUALIZATION_REFACTOR_SUMMARY.md)
- [Acquisition throughput — one concurrency and politeness model](explanation/acquisition-throughput.md)
- [Runtime analytical index (DuckDB over the TSVs)](explanation/analytical-index.md)
- [Browser-verification coverage — the atlas UI against the populated graph](explanation/browser-verification-coverage.md)
- [Civilizations — in-app verification (data-population pilot US-005)](explanation/civilizations-app-verification.md)
- [Corpus Trust-Tier Report](explanation/corpus-tier-report.md)
- [Data Coverage Report](explanation/coverage-report.md)
- [Cross-domain lineage DAG](explanation/cross-domain-lineage-dag.md)
- [Curated-spine delta report](explanation/curated-spine-delta-report.md)
- [Data-population pilot report — civilizations](explanation/data-population-pilot-report.md)
- [Derived read-index rebuild](explanation/derived-read-index-rebuild.md)
- [pinakes-engine ↔ pinakes: Data-Layer Convergence Plan](explanation/engine-integration.md)
- [Pinakes on the KGP knowledge plane (grounding packs)](explanation/grounding-pack.md)
- [Internationalization (i18n, RTL, calendars, native scripts) — US-012](explanation/i18n.md)
- [The cross-repo lugh cascade — 113 US-3 run record](explanation/lugh-corpus-cascade.md)
- [Real media asset coverage](explanation/media-asset-coverage.md)
- [ML link-prediction baselines (Phase 2, US-003)](explanation/ml-baselines.md)
- [Original-work derivation](explanation/original-work-report.md)
- [pinakes Roadmap](explanation/roadmap/prd-pinakes-deep-history-roadmap.md)
- [PRD: pinakes Long-Term Roadmap](explanation/roadmap/prd-pinakes-roadmap.md)
- [Rule-adherence eval tier (tier 4) — the VESPACE port](explanation/rule-adherence-tier.md)

### Dated measurement reports

*what was observed, on a dated run.* Moved out of a `docs/reports/` directory on
2026-09-03: the standard's set of `docs/` subdirectories is closed, and this genre was
already living in `explanation/` anyway — the corpus-tier, coverage and pilot reports
listed above never left it. Two homes for one genre is the same defect as two copies of one fact.

- [Dead-code inventory — 900-dead-code-paydown US-1](explanation/dead-code-inventory-us1.md)
- [Dead-code removal — 900-dead-code-paydown US-2](explanation/dead-code-removal-us2.md)
- [What the sweep could not decide — 900-dead-code-paydown US-3](explanation/dead-code-undecidable-us3.md)
- [What the docs sweep archived, left alone, and could not verify — 901 US-3](explanation/docs-truth-sweep-us3.md)
- [Derived read-index verification — US-2](explanation/derived-read-index-us2.md)
- [Wikibase assessment — US-1](explanation/wikibase-assessment-us1.md)
- [Wikibase assessment — US-2](explanation/wikibase-assessment-us2.md)
- [Full-corpus Wikibase import — US-3](explanation/wikibase-full-corpus-us3.md)
- [Wikibase property ontology — proved on the hard slice (chief/121 US-3)](explanation/wikibase-property-ontology-us3.md)

## Decisions

*immutable; superseded by a successor, never edited in place*

- [Decision D4 — ingest CLDF, adopt Wikibase, tier by licence at ingest](decisions/DECISION-D4-CLDF-AND-WIKIBASE.md)
- [Decision — CIDOC-CRM is DECLINED as pinakes's canonical model (crosswalk retained)](decisions/DECISION-ONTOLOGY-CIDOC-CRM.md)
- [Decision D4(b) outcome — Wikibase confirmed canonical; the Oxigraph fallback retained, not taken](decisions/DECISION-D4B-STORE-OUTCOME.md)

## Runbooks

*operational procedure*

- [Full-corpus Wikibase import](runbooks/wikibase-corpus-import.md)
- [Populated-graph bring-up runbook](runbooks/populated-graph-runbook.md)

## Archive

***not current** — kept for the reasoning*

- [Data inventory & reorganization plan](archive/DATA-INVENTORY.md)
- [Implementation Summary: Phonetic Feature-Based Weighting](archive/IMPLEMENTATION_SUMMARY.md)
- [Lexicon Data Migration Summary](archive/MIGRATION_SUMMARY.md)
- [Should `ml/` become its own repo? — extract-vs-keep analysis](archive/ML-EXTRACTION-ANALYSIS.md)
- [Removed / Disabled Features](archive/REMOVED_FEATURES.md)
- [Unified project plan — one Python service, one clean repo](archive/UNIFIED-PROJECT-PLAN.md)
- [Artifact versioning — DVC removed, and how to bring it back](archive/artifact-versioning.md)
- [Civilizations Neo4j load & smoke query (US-004)](archive/civilizations-neo4j-load.md)
- [Per-domain data-population runbook](archive/data-population-runbook.md)
- [pinakes-engine fork policy — one source of truth](archive/engine-fork-policy.md)
- [QLoRA fine-tuning pipeline + rented-GPU runbook](archive/finetune-runbook.md)
- [Ralph Workflow](archive/ralph-workflow.md)
- [GraphRAG runbook — node embeddings, vector index & hybrid retrieval (Phase 5.1)](archive/graphrag-runbook.md)
- [Insimul SLM datasets — rule-SFT + lore-consistency QA](archive/insimul-datasets.md)
- [Multi-hop KG-grounded QA dataset (KGQA)](archive/kgqa-dataset.md)
- [Neurosymbolic pilot report — Scallop vs DeepProbLog](archive/neurosymbolic-pilot-report.md)
- [pinakes Comprehensive Roadmap](archive/roadmap/COMPREHENSIVE_ROADMAP.md)
- [Scallop context export + Horn-rule translation](archive/scallop-pilot.md)
- [SLM pilot → Insimul integration runbook](archive/slm-insimul-runbook.md)
- [SLM pilot — frozen evaluation protocol](archive/slm-pilot-protocol.md)
- [SLM pilot — report](archive/slm-pilot-report.md)
- [SLM pilot — training-pipeline runbook](archive/slm-pilot-runbook.md)
