# pinakes-engine ↔ pinakes: Data-Layer Convergence Plan

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

> **Corrected 2026-09-03 — the decision this plan recorded was later reversed, and the plan
> outlived it.** The header said in bold: *"**Do not** rewrite the pinakes backend to Python."*
> The backend **was** rewritten to Python. `tasks/chief/completed/80-cutover.json` ported all 306 Express
> routes into `services/api/` and deleted `server/`; §11's non-goals *"Rewriting pinakes's
> backend or frontend language"* and *"Moving CPU-domain compute out of TS"* were both
> overturned by that work, and are marked as overturned below rather than quietly dropped —
> a plan that no longer describes the repo is still the record of what was decided and when.
> The data-layer half of the decision (canonical schema, Wikibase as store authority,
> Neo4j/DuckDB as disposable derived read-indexes) **stands unchanged**; it is the *runtime*
> clause that fell.
>
> Three other classes of drift are corrected in place: every `server/**` module path is
> repointed at its Python successor or marked deleted; the **sidecar is no longer a separate
> process** (`pinakes_engine` is imported in-process, so there is no HTTP hop and no
> `pinakes_engine serve` to deploy); and §10c's environment table listed **seven variables no
> code reads** — 900-dead-code-paydown US-2 removed them from `.env.example` and they are
> removed here. Verified against the tree on 2026-09-03.

**Status:** Data-layer convergence **implemented** (US-001…US-008) · app-side graph
integration **implemented** (`graph-app-integration` US-001…US-011) · backend rewritten to
Python and `server/` deleted (`80-cutover`, superseding this plan's runtime clause).
**Decision (data layer, still current):** Align the two data layers on a shared canonical
schema with Wikibase as the store authority and Neo4j/DuckDB as disposable derived
read-indexes. ~~**Do not** rewrite the pinakes backend to Python.~~ **Overturned by
`80-cutover` — see the correction above.**

**Authority order:** Wikibase store → snapshot/checkpoint → reproducible index rebuild →
Neo4j/DuckDB read-indexes → FastAPI and browser read paths. No API or curation path writes
an index directly; corruption is recovered by dropping and rebuilding from the store.

This doc is the *architecture / rationale* view. The concrete, machine-readable contract —
node/edge types, exact column headers, the per-lexicon mapping, export/reconcile/write-back/QA
behaviour — lives in [`docs/reference/canonical-schema.md`](../reference/canonical-schema.md), backed by
[`contracts/canonical-schema.json`](../../contracts/canonical-schema.json) and
[`contracts/lexicon-mapping.json`](../../contracts/lexicon-mapping.json). When the two disagree, the
machine-readable schema wins. §7–§10 below map each convergence capability to the code and to the
section of `canonical-schema.md` that specifies it.

---

## 1. Goal

Make pinakes's data and pinakes-engine's data **one correlatable body of knowledge** —
so a language, an archaeological culture, a cuisine, a deity, and a trade good can be related,
traversed, and reasoned over together — without discarding pinakes's TypeScript app or
pinakes-engine's Python pipeline.

The principle: **alignment is a schema-and-store problem, not a language problem.** Two systems
converge through a shared *data contract* (identity, entity/edge schema, provenance, a common
store), which a TS service speaks as well as a Python one (Neo4j ships a first-class TS driver).

## 2. Why not a Python rewrite

- A Python rewrite of pinakes's ~40k-LOC Express backend would **not itself create
  alignment** — two differently-shaped schemas are misaligned regardless of language.
- The ~91k-LOC React/Vite frontend stays TypeScript no matter what, so the rewrite buys nothing
  for the UI.
- Data production, reconciliation, and correlation belong in a pipeline — and pinakes-engine
  **already is** that pipeline, in Python. The move is to *consolidate data-production there*,
  not to port the app.
- What stays best in TS: interactive visualizations, and CPU-domain compute that is already
  written and tested (linguistic distance / LDND+IPA, etymology tracing, phonetic weighting).

## 3. Gap analysis → what the data layer now delivers

Full alignment requires six layers to match. The **Status** column records how the
data-layer-convergence work (US-001…US-008) closed each gap; the code lives under `scripts/`,
`contracts/`, and `scripts/`, specified in `docs/reference/canonical-schema.md`.

| Layer | pinakes-engine | pinakes today | Status |
|---|---|---|---|
| **Identity** | `csid` derived from Wikidata QID + reconciliation cascade (`wikidata_qid → getty_id → language code → normalized(name,type,region) → fuzzy`) | `id`, `iso639_1`, `iso639_2` on languages; opaque ids elsewhere; **no QIDs** | **DONE** — csid QID-anchored `cs:<node-type>:<QID>` when a row carries a `wikidata_qid`, else `cs:<node-type>:<pinakes-id>` (US-005); `pinakes_id` kept as round-trip alias; reconciliation keys (ISO codes; normalized name/type/region) emitted by `scripts/reconciliation-report.ts`. |
| **Entity schema** | `nodes/<type>.tsv`, typed Neo4j headers (`csid:ID`, `:LABEL`) | 57 domain TSVs (`languages.tsv`, `archaeological-cultures.tsv`, …) | **DONE** — every one of the 57 `data/source/lexicons/*.tsv` mapped to a canonical node/edge type (or `attribute`/`excluded`) in `contracts/lexicon-mapping.json` (US-002); export writes `nodes/<node-type>.tsv` (US-004). |
| **Edges** | `edges/<type>.tsv` (`:START_ID`,`:END_ID`,`:TYPE`,`time_start:int`,`confidence:float`) | `cultural-lineages.tsv` = `source_id,target_id,relationship_type,time_start,time_end,confidence,evidence_types,sources`; archaeological cultures carry `predecessor/successor_culture_ids`; families carry `parent_id`; languages carry `family_id`/`parent_language_id` | **DONE** — `scripts/lib/canonical-edges.ts` extracts edges from the whole-file edge tables **and** embedded FK columns; export writes `edges/<edge-type>.tsv` (US-003/US-004). |
| **Provenance** | every row: `source,source_url,source_query,retrieved_at,confidence` | `confidence` + `sources` on lineages/cultures only | **DONE** — all four provenance columns stamped on **every** node and edge; `source="pinakes"`; citations preserved in `source_query`; URLs never fabricated; per-type coverage in the export manifest (US-006). |
| **Store / correlation** | Wikibase is authoritative; Neo4j (graph) and DuckDB (analytics) are disposable derived read-indexes; Datalog (`.pl`/`.dl`) is inference | in-memory TS (`cross-domain-correlation.ts`, `genetic-linguistic-correlation.ts`, relationship scoring) | **Rebuild path** — `rebuild-indexes` projects a Wikibase snapshot; API reads indexes and never writes them. CPU-domain compute stays TS. |
| **Ontology / dimensions** | temporal / geographic / linguistic / genetic | explorer dims: temporal/spatial/relational/hierarchical/categorical | **Contract ratified** — canonical dimension columns (`time_start`/`time_end`/`period`, `lat`/`lon`/`*_id`, `language_code`/`script`) defined in the schema; explorer-adapter mapping is downstream UI work. |

**Key insight:** `cultural-lineages.tsv` is already a hand-built edge table. pinakes-engine
generalizes exactly that pattern across every domain — and the edge extractor now generalizes it
across pinakes's embedded FK columns too.

## 4. Target architecture

```
 ┌─────────── pinakes-engine (Python) — canonical data + correlation engine ───────────┐
 │  YAML categories/blueprints → acquire (Wikidata dump/SPARQL, Getty, Pleiades,        │
 │                                + NEW: pinakes lexicons via the tabular adapter) │
 │      → normalize → reconcile (csid / wikidata_qid) → ontology link → QA gates         │
 │      → Wikibase statements → store snapshot → reproducible Neo4j/DuckDB read-index rebuild │
 └───────────────────────────────────────────────────────────────────────────────────────┘
        ▲ deterministic TSV import/export projection             │ Cypher · Datalog · REST
  curation/acquisition writes to Wikibase ──────────────────────▼
 ┌─────────── pinakes (TypeScript) — presentation + domain compute ───────────────┐
 │  FastAPI: in-process engine and derived-index read routes; no direct index writes   │
 │           keeps TS-only domain compute (linguistic distance, etymology)              │
 │  React/Vite: UnifiedExplorer adapters, graph neighborhood views, provenance UI       │
 └───────────────────────────────────────────────────────────────────────────────────────┘
```

- **One canonical model, one reconciliation cascade, one provenance model, one correlation
  store.** Wikibase is the authority; TSV stays the portable, git-diffable projection on both sides.
- pinakes-engine's `tabular.py` already ingests arbitrary TSV/CSV, so pinakes's `data/source/lexicons/`
  become **just another acquisition source**.
- pinakes queries the shared graph two ways: **Neo4j TS driver** for relational/graph
  traversal, and the **FastAPI proxy** for full-text search and Datalog inference consoles.
- Correlation the user wants ("in useful ways") lives in the **Datalog/Neo4j layer** — rules like
  `contemporary_with/2`, `same_region/2`, transitive `descends_from`, and
  `genetic_linguistic_correlation` become *derived, queryable facts* instead of bespoke joins.

## 5. The shared canonical contract (what both target)

- **Node types:** language, language-family, writing-system, culture, archaeological-culture,
  urheimat-hypothesis, religion, deity, myth-motif, art-tradition, literary-tradition, cuisine,
  ingredient, trade-good, battle, place, migration-route (extensible).
- **Edge types:** descended-from, split-from, merged-with, influenced-by, conquered-by,
  absorbed-into, spoken-in, located-in, contemporary-with, part-of-period, borrowed-from,
  cognate-with, derived-from, syncretized-with (extensible).
- **Identity:** `csid` primary; anchors `wikidata_qid`, `iso639_3`/`glottocode` (languages),
  `pleiades_id`/`tgn_id` (places). pinakes ids retained as an alias column for round-trip.
- **Provenance on every row:** `source`, `source_url`, `retrieved_at`, `confidence` — with
  `source = "pinakes"` for pinakes-origin rows and original `sources` preserved.

## 6. First-party monorepo (single repo, single history)

The Python data/correlation engine is **first-party pinakes code at `engine/`**. It began as a
vendored copy of the standalone pinakes-engine repo (its 105-commit upstream history was
intentionally *not* imported, so pinakes's history stays clean) and lived at
`packages/culture-scrape/` until that shell was retired — see
[`docs/archive/REMOVED_FEATURES.md`](../archive/REMOVED_FEATURES.md). The `pinakes_engine` package namespace,
console script and `cs:` id space are unchanged; only the checkout path moved.

Because everything lives in one repo, a single Ralph run can modify either side and commit
atomically — there is **no cross-repo split**. The one genuinely external dependency is the
agora translation engine (`agora:60-translation-engine-rust`), embedded in-process as a PyO3
extension behind the `pinakes_engine.translation` adapter; canonical format *rendering* is its
job now, not pinakes's. Work still splits by *language/runtime*:

| Work | Runtime | Location |
|---|---|---|
| Canonical schema contract doc + machine-readable schema | shared | `docs/`, `contracts/` |
| Lexicons ingestion adapter/job; edge extraction; Datalog rules; Neo4j load; reconciliation tuning | **Python** | `engine/` |
| Neo4j driver, graph routes, resolver, global search | **Python** (was TypeScript) | `services/api/` — moved by `80-cutover` |
| Explorer adapter, graph views, provenance UI | **TypeScript** | `web/` |
| Write-back export, QA gate, codegen | **TypeScript** | `scripts/` |

*(The PRD column is dropped: every `tasks/ralph/*.json` it named was retired with the Ralph
library — see [`docs/archive/ralph-workflow.md`](../archive/ralph-workflow.md).)*

→ The Python-side ingestion/reconciliation/Datalog work is an in-repo concern under
`engine/`, driven by its own Ralph PRD. Everything references this doc as the
source of truth.

## 7. The convergence toolchain (what's built)

The data-layer-convergence PRD delivered these artifacts. Each is specified in a section of
[`docs/reference/canonical-schema.md`](../reference/canonical-schema.md) and typecheck-clean under
`scripts/tsconfig.json` (note: `scripts/` is excluded from root `npm run check` — see
`scripts/CLAUDE.md`).

| Story | Capability | Code | Spec |
|---|---|---|---|
| US-001 | Canonical node/edge schema (17 node types, 14 edge types), identity + provenance columns | `contracts/canonical-schema.json` (+ `.ts` types/validators) | §1–§5 |
| US-002 | Mapping of all 57 `data/source/lexicons/*.tsv` → canonical node/edge type, per-column disposition | `contracts/lexicon-mapping.json` (+ `.ts`) | §6 |
| US-003 | Edge extraction from whole-file edge tables + embedded FK columns | `scripts/lib/canonical-edges.ts` | §6.4 |
| US-004 | Export lexicons to canonical `nodes/*.tsv` + `edges/*.tsv` (idempotent, import-clean) | `scripts/export-for-engine.ts` | §7 |
| US-005 | Reconciliation keys + dry-run bucket report (matched / ambiguous / likely-new) | `scripts/reconciliation-report.ts` | §8 |
| US-006 | Provenance on 100% of exported rows + per-type coverage metric | `scripts/export-for-engine.ts` (`provenance` block) | §4.3, §7 |
| US-007 | Bidirectional write-back (graph → lexicons), conflict-safe, ambiguous-id-safe | `scripts/import-from-engine.ts` | §9 |
| US-008 | Network-free QA gate: id-overlap, unreconciled rate, provenance, **schema-drift hard-fail** | `scripts/convergence-qa.ts` | §10 |

**Live snapshot** (committed): the export produces **6,835 nodes** across 17 node types and
**5,836 edges** across 8 edge types — see [`docs/reference/engine-export-manifest.json`](../reference/engine-export-manifest.json)
and [`docs/reference/reconciliation-report.json`](../reference/reconciliation-report.json). The `build/corpus/`
tree itself is gitignored (regenerate with the CLIs below).

## 8. End-to-end data flow

The round trip, with the exact command and artifact at each hop:

```
 Wikibase store  (canonical statements, references, qualifiers, ranks)
      │
      │ 1. PROJECT   npx tsx scripts/wikibase-store.ts <snapshot> <tsv-dir>
      ▼
 data/source/lexicons/*.tsv  (deterministic import/export projection)
      │
      │ 2. EXPORT   npx tsx scripts/export-for-engine.ts
      ▼
 build/corpus/nodes/<node-type>.tsv + edges/<edge-type>.tsv + manifest.json
      │              (source="pinakes" provenance; csid = cs:<node-type>:<QID>, else <pinakes-id>)
      │
      │ 3. RECONCILE (dry-run, network-free)   npx tsx scripts/reconciliation-report.ts
      ▼              → keys.tsv + report.json  (matched / ambiguous / likely-new buckets)
      │
      │ 4. INGEST + RECONCILE + LOAD  (Python — engine/)
      ▼   tabular adapter → normalize → reconcile.py/merge.py → Neo4j load → Datalog
 shared graph  (Neo4j nodes/edges under shared labels + Datalog inference facts)
      │
      │ 5. CONSUME  (pinakes TS)
      ▼   FastAPI routes over Neo4j/DuckDB derived read-indexes
 pinakes app  (UnifiedExplorer adapters, graph views, provenance UI)
      │
      │ 6. ADMISSION REVIEW  npx tsx scripts/import-from-engine.ts  [--overwrite]
      ▼   derived facts are reviewed and admitted as Wikibase statements
 Wikibase store  (canonical; references, qualifiers and ranks retained)

 GATE (any time, CI):  npx tsx scripts/convergence-qa.ts   # validates the TSV projection
```

- **Steps 1, 2, 5, GATE are TypeScript in this repo** (`scripts/`). Step 3 is Python under
  `engine/`; step 4 is the pinakes app + the `graph-app-integration` PRD.
- **Step 3 is itself a one-command, offline, reproducible recipe:** `pinakes_engine run
  jobs/pinakes.yml` (re)builds the pinakes-inclusive corpus — ingest → reconcile →
  link → Datalog/Neo4j — from the committed fixture export, with a committed manifest
  (`engine/docs/convergence-manifest.json`) asserted against a fresh build in
  CI. The full operational recipe — build the *live* corpus, load Neo4j, materialize Datalog,
  smoke-test from the app, plus refresh cadence and the add-a-domain checklist — is the
  runbook [`engine/docs/convergence-build.md`](../../engine/docs/convergence-build.md).
- **Wikibase is the source of truth for admitted facts at both ends.** TSV is the portable
  deterministic import/export projection; Neo4j and DuckDB are derived read-indexes, and no
  graph or API path writes them directly.
- **Provenance survives the whole trip:** every exported row carries `source`/`source_url`/
  `retrieved_at`/`confidence`; the original citation rides in the node `source_query`.

## 9. Add a new pinakes domain to the graph

To bring a new (or newly-relevant) `data/source/lexicons/<file>.tsv` into the shared graph:

1. **Map the file** in [`contracts/lexicon-mapping.json`](../../contracts/lexicon-mapping.json): add an
   entry with a `kind` (`node` / `edge` / `attribute` / `excluded`) and, for a `node`/`edge`
   file, a `node` type from `contracts/canonical-schema.json`. If the domain needs a node type that
   doesn't exist yet, add it to `nodeTypes` (or an edge to `edgeTypes`) in the canonical schema
   **and** to the §1/§2 tables in `canonical-schema.md` first.
2. **Give every column a disposition** (`target` / `edge` / `property` / `drop`). Follow the
   naming conventions in `canonical-schema.md` §6.2 (`id → pinakes_id`, `name → name`,
   `sources → source`, `latitude/longitude → lat/lon`, …). A `drop` needs a documented `reason`.
3. **Embedded relationships** (FK columns like `parent_id`, `*_culture_ids`): give them the
   `edge` disposition and, if the target `:TYPE` value vocabulary is free-text, add it to the
   `EDGE_TYPE_VALUE_MAPS` in `scripts/lib/canonical-edges.ts` (US-003).
4. **Run the mapping validator:** `npx vitest run contracts/lexicon-mapping.test.ts` — it asserts
   totality (all `data/source/lexicons/*.tsv` accounted for) and that every referenced column is real.
5. **Regenerate the export & snapshots:**
   `npx tsx scripts/export-for-engine.ts` then
   `npx tsx scripts/reconciliation-report.ts`, and refresh the committed snapshots
   (`docs/reference/engine-export-manifest.json`, `docs/reference/reconciliation-report.json`) — the
   live-corpus tests assert the snapshots match a fresh build.
6. **Add reconciliation keys** if the domain has a global anchor (a language code, a Getty/Wikidata
   id if ever present); otherwise it lands as `likely-new` and is fine.
7. **Run the gate:** `npx tsx scripts/convergence-qa.ts` must exit `0` (no drift).
8. **Python side:** if the new node/edge type needs bespoke reconcile/ontology handling, cross-link
   the work under `engine/` (see §10) — the tabular adapter ingests the new
   `nodes/`/`edges/` files without code changes as long as headers match the canonical schema.

Steps 1–8 map the domain; to then land it in the **live** graph (rebuild the full corpus →
load Neo4j → materialize Datalog → smoke-test from the app), follow the operational runbook
[`convergence-build.md` "Add a new domain to the live graph"](../../engine/docs/convergence-build.md).

## 10. Which side owns which step

| Step | Owner (runtime / location) | Reference |
|---|---|---|
| Canonical schema + lexicon mapping (contract) | **shared** — `contracts/`, `docs/` | `canonical-schema.md` §1–§6 |
| Export / reconcile dry-run / write-back / QA gate | **pinakes (TS)** — `scripts/` | `canonical-schema.md` §7–§10 |
| Tabular ingestion, reconcile/merge, ontology linking, Neo4j load, Datalog rules | **pinakes-engine (Python)** — `engine/` | see below |
| Neo4j driver, `/api/graph/*` routes, resolver, federated search | **pinakes (Python)** — `services/api/` | §10b |
| Explorer adapters, graph/provenance UI | **pinakes (TS)** — `web/` | §10b |

Python-side cross-links (same repo, `engine/`):

- **Ingesting the export:** [`docs/reconcile-pinakes.md`](../../engine/docs/reconcile-pinakes.md)
  — how the export flows through reconcile, and which side owns each merge decision.
- **Reconciliation cascade:** `src/pinakes_engine/schema/reconcile.py` (QID lookup) +
  `merge.py` (clustering/merge); see [`docs/data-model.md`](../../engine/docs/data-model.md).
- **Typed import headers:** `src/pinakes_engine/schema/headers.py` — the canonical column contract
  in §4 deliberately mirrors these so the export is `neo4j-admin import`-clean.
- **Neo4j / Datalog:** [`docs/neo4j.md`](../../engine/docs/neo4j.md),
  [`docs/datalog.md`](../../engine/docs/datalog.md),
  [`docs/ontology.md`](../../engine/docs/ontology.md).
- **Python-side Ralph tasklists:** `engine/ralph/` (acquisition, schema/entity-resolution,
  ontology-linking, neo4j-converter, datalog-exporter, …) — a **frozen record** of the run that
  built the engine, not a live workflow.

## 10b. App-side graph API routes (`/api/graph/*`)

The browser talks only to the pinakes origin. `services/api/src/pinakes/routers/graph.py`
exposes a first-party surface over the shared graph.

> **Ported (pinakes:50 US-2, pinakes:65 US-1), and Express is gone (80-cutover).** These routes
> live in the Python service (`services/api/src/pinakes/routers/graph.py`), served
> **in-process** over `pinakes_engine`: no HTTP hop to a sidecar and no second, TypeScript Neo4j
> driver. The paragraph below described the cutover window in which Express still answered
> **501** naming the replacement; there is no Express handler left to answer anything. The
> paths stay registered because `contracts/parity/openapi.json` is harvested from the
> registration set (and so is the guard below). The **Backend** column names the owner.
> The success/degradation columns describe what the Python service answers — it
> reproduces those shapes, which is what `services/api/tests/` grades it on. (The old text
> noted `/status` as "still served by Express" during the cutover window — every row is Python
> now; the recorded parity fixture is replayed against the Python service.) `/resolve` is the row that
> moved last (pinakes:65 US-1) — it is lexicon-backed rather than engine-backed, and
> waited for `pinakes.search.graph_resolver` to be able to read the same alias table.

| Method & path | Backend | Success | Notes |
| --- | --- | --- | --- |
| `GET /api/graph/search?q=&limit=` | **ported** → `pinakes.engine.corpus.search` | `{ query, results[] }` | empty `q` → `{ query:"", results:[] }` without hitting the sidecar |
| `GET /api/graph/node/:id` | **ported** → `pinakes.engine.graph.node` | `{ node }` | `:id` is the csid; missing node → **404** |
| `GET /api/graph/neighborhood/:id?depth=` | **ported** → `pinakes.engine.graph.neighborhood` | `{ root, nodes[], edges[], depth }` | `depth` clamped to 1..3 (default 1); missing focus node → **404** |
| `GET /api/graph/overview?limit=` | **ported** → `pinakes.engine.graph.overview` | `{ nodes[], edges[] }` | bounded snapshot (first `limit` nodes + edges among them; `limit` clamped 1..1000, default 250) powering the shared-graph explorer dataset (US-008) |
| `GET /api/graph/retrieve?q=&k=&depth=` | **ported** → `pinakes.engine.graph.retrieve` | `{ query, seeds[], nodes[], edges[] }` | hybrid GraphRAG retrieval — the query is embedded, the top-`k` nearest nodes come from the Neo4j vector index, each expanded into a subgraph; empty `q` → `{ query:"", seeds:[], nodes:[], edges:[] }` without hitting the sidecar; a missing embedder/Neo4j connection degrades to **503** like the rest of the catalog |
| `GET /api/graph/metrics` | **ported** → `pinakes.engine.corpus.metrics` | graph-level metrics | — |
| `POST /api/graph/datalog` | **ported** → `pinakes.engine.datalog.run` | `{ ran, rows[][], problems[], error, reason }` | research console (US-011); body `{ goal }` (ad-hoc `main/0`) or `{ example }` (shipped slug); neither → **400**; sidecar lint `error`/`reason` passed through, not swallowed |
| `POST /api/graph/cypher` | **ported** → `pinakes.engine.graph.cypher` | `{ columns[], rows[][] }` | research console (US-011); body `{ query }`; **read-only** — empty query or a write clause (CREATE/MERGE/DELETE/SET/REMOVE/DROP/FOREACH/LOAD CSV) → **400** before the sidecar is called; a sidecar syntax error surfaces as **502** |
| `GET /api/graph/resolve?type=&id=&name=&region=` | **ported** → `pinakes.search.graph_resolver` (lexicons) | `{ resolved: { csid, confidence, method } \| null }` | resolves a pinakes entity ref → csid (US-006); lexicon-backed so it works even when Neo4j is offline; `null` covers no-match **and** ambiguous; missing `type` → **400** |
| `GET /api/graph/status` | **ported** → `pinakes.engine.graph.available` + `pinakes.engine.corpus.available` | `{ available, neo4j, sidecar, checkedAt }` | always **200**; `available = neo4j \|\| sidecar`; **not cached** — the Express version's `GRAPH_HEALTH_TTL_MS` cache was not ported |

**Engine JSON contract (US-003).** *Historical shape, still the contract.* The engine's
explorer views `/search`, `/metrics` and `/completeness` content-negotiate on `Accept`: a
browser gets the HTML explorer, and `Accept: application/json` (same URLs) gets JSON with the
shapes
`engine-client.ts` models — `/search` → `{ query, results[] }` (`SearchHit` rows),
`/metrics` → `pinakes_engine.ontology.metrics.to_json` (a corpus with no readable metrics
answers a zeroed document), `/completeness` → `{ qa, rows[] }`. The two representations are
built from the same corpus data (parity); the negotiation lives in
`engine/src/pinakes_engine/explorer/app.py` (`_wants_json`).

**Degradation contract.** When a backend is unreachable the query routes answer
**HTTP 503** with a structured `{ available: false, error, detail }` body and never crash
(`GraphUnavailableError` / `EngineUnavailableError` → 503). A malformed/unusable
upstream response (`EngineError`) maps to **502**. `/api/graph/status` is itself a
health probe and always returns 200 so the client can gate graph-dependent UI (US-005).

**Health & graceful degradation (US-005).** `/api/graph/status`
(`services/api/src/pinakes/routers/graph.py`) probes both halves of the engine and answers
`{ available, neo4j, sidecar, checkedAt }`, always 200. **`sidecar` keeps its recorded name**
— the parity fixture and `web/src/lib/graph/availability.ts` both parse it — but it no longer
means a second process: it reports the corpus half that the separate process used to serve.
The `GRAPH_HEALTH_TTL_MS` cache the Express version kept was **not ported and the variable was
removed**; each probe is a fresh, non-raising check. On the client, the
`useGraphAvailability()` hook (`web/src/hooks/use-graph-availability.tsx`) polls that
route (30s interval, `retry:false`, fails closed) and exposes `{ available, neo4j, sidecar,
isEnabled(backend), unavailableReason(backend) }`. Graph-dependent UI wraps its
trigger/tab in `<GraphFeatureGate backend=… mode="disable"|"hide">`
(`web/src/components/graph/GraphFeatureGate.tsx`), which dims + tooltips (or hides) the
feature when its backend is offline. Pure decision logic lives in
`web/src/lib/graph/availability.ts` (`isGraphFeatureEnabled` / `graphUnavailableReason`).

Integration tests: `services/api/tests/test_graph_routes.py` drives the ported routes
against a fake Neo4j driver and a temp-dir corpus, including every degraded path, and
`services/api/tests/test_parity_replay.py` replays the recorded fixtures at them.
(`server/routes/graph.test.ts` covered the Express side and the 501 hand-off; it was deleted
with `server/`.)

**Neighborhood visualization (US-007).** Entity detail panels (language, culture profile)
carry a `<ShowInGraphButton entity={{ type, id, name, region }}>`
(`web/src/components/graph/ShowInGraphButton.tsx`). The trigger is gated on the `neo4j`
backend via `GraphFeatureGate`; clicking it opens a dialog that resolves the entity to a
csid through `GET /api/graph/resolve` (US-006) and then `React.lazy`-loads
`GraphNeighborhoodView` (`web/src/components/graph/GraphNeighborhoodView.tsx`). That view
fetches `GET /api/graph/neighborhood/:id?depth=`, projects the payload through the pure
transforms in `web/src/lib/graph/neighborhood-graph.ts` (nodes coloured/typed by first
`:LABEL`, edges labelled by `:TYPE`), and renders it with the shared force-directed
`NetworkGraph`. Depth is adjustable 1–3; loading, empty, and graph-unavailable states are all
handled. The heavy d3 renderer is code-split into its own chunk so it only loads on open.

**Shared-graph explorer dataset (US-008).** The shared graph is exposed through the existing
adapter-driven UnifiedExplorer as the **"Shared Culture Graph"** dataset
(`web/src/lib/visualization/adapters/shared-graph.adapter.ts` — renamed from
`culturescrape.adapter.ts`; registered in
`registry.ts`). Its `endpoint` is `GET /api/graph/overview`; `unwrap` pairs each node with
its incident edges, and `project` maps the `{ nodes, edges }` payload into **all five**
explorer dimensions — relational (nodes coloured by `:LABEL`, links by `:TYPE`), hierarchical
(a containment/descent forest derived from parent-type edges like `DESCENDS_FROM` / `PART_OF`),
temporal (`time_start`/`time_end`), spatial (coordinates), and categorical. Because it declares
every dimension it renders through every Generic\* visualization (Tree, Timeline, Map, 3D Map,
Network, Lineage, Table). `filterableFacets` expose entity type (`:LABEL`), time period (500-year
bands) and region; `detail` builds a `DetailDescriptor` including provenance (source, source_url,
retrieved_at, confidence) so graph facts stay attributable. Pure transforms are unit-tested in
`shared-graph.adapter.test.ts`.

**Federated global search (US-009).** The unified search box (`GET /api/search`,
`services/api/src/pinakes/search/global_search.py`, dialog
`web/src/components/global-search-dialog.tsx`) merges local-corpus hits with shared-graph hits
from the engine's corpus search. `federated_search` runs the local `global_search` and the
engine search in sequence; `merge_graph_results` combines them:

- **Ranking.** Local hits keep their fuzzy token score (`[0, 1]`). A graph hit that matched an
  authoritative field (`csid` / `wikidata_qid`) ranks `1.0`; a name-only match ranks by the same
  fuzzy scorer against the query (floored at `0.4` so a real hit is never dropped). Both sets are
  merged and sorted by relevance descending, capped at 50.
- **Dedup by csid alias.** Each local result is resolved to its csid via the US-006 resolver
  (`pinakes.search.graph_resolver`); any graph hit sharing that csid is dropped — the **local result wins**
  because it carries an in-app navigable link. Duplicate csids inside the sidecar payload are
  also collapsed.
- **Graceful degradation.** If the sidecar is unavailable, disabled, or returns a malformed
  payload, the graph error is swallowed and the query returns **local-only** results — no error
  is surfaced to the user.
- Each result carries a `source: "local" | "graph"` badge; graph results additionally carry
  `csid`, `confidence`, and a `provenance` object (`source`, `qid`, `matchField`, `graphLink`)
  rendered in the dialog. Merge/dedup/ranking + the local-only fallback are unit-tested in
  `services/api/tests/test_global_search.py` (no storage / network / Neo4j).

**Provenance & confidence surfacing (US-010).** Graph facts carry the pinakes-engine
provenance columns as node/edge properties (`source`, `source_url`, `retrieved_at`,
`confidence`). The pure module `web/src/lib/graph/provenance.ts` normalises these into a
`Provenance` record and holds the display logic:

- **Sourced vs derived.** `classifyProvenance` marks a fact **sourced** when it carries a
  citation URL or a non-inference `source`, and **derived** when its `source` is an inference
  marker (`inference` / `datalog` / `derived` / `computed` / `correlation`) or it has nothing to
  cite. The Datalog layer is a *derived* view of the Wikibase store, so materialised
  edges/nodes read as derived.
- **Low-confidence flag.** `isLowConfidence` flags `confidence ≤ 0.5`; `formatConfidence`
  renders a rounded percent.
- **Safe links.** `safeExternalUrl` only returns `http(s)` URLs, so the source link is rendered
  as `<a target="_blank" rel="noopener noreferrer">` and never an unsafe scheme.

The reusable components live in `web/src/components/graph/Provenance.tsx`: `<ProvenanceBadge>`
(compact sourced/derived pill + confidence chip) and `<ProvenanceList>` (full breakdown with the
safe source link). They are used in the explorer detail panel (`UnifiedExplorer` renders
`DetailDescriptor.provenance` via `<ProvenanceList>`; the pinakes_engine adapter's `detail`
supplies it) and in the graph neighborhood view (root-node `<ProvenanceBadge>`). The pure
classification/formatting logic is unit-tested in `web/src/lib/graph/provenance.test.ts` (the
repo has no jsdom, so the "component tests" exercise that module — same convention as US-007/008).

**Datalog/Cypher research console (US-011).** An advanced, experimental surface at
`/advanced-tools` (`web/src/pages/advanced-tools.tsx`) — intentionally **not** linked from the
primary navigation — lets a researcher run read-only inference queries against the shared graph:
Datalog goals over pinakes-engine's rule set (`POST /api/graph/datalog`) and Cypher reads against
Neo4j (`POST /api/graph/cypher`). It ships example presets (`contemporary_with/2`, `same_region/2`
via `within_region/2`, and transitive `descends_from` via `ancestor/2` for Datalog; `descends_from`
edges and a language sample for Cypher — `web/src/lib/graph/research-console.ts`). Queries are
**read-only** on both sides: the UI states it and the server rejects Cypher write clauses with 400
before the sidecar is called. Sidecar errors are surfaced, not swallowed — a Datalog lint
`error`/`reason` (e.g. when `swipl` is absent) renders in the panel, and a Cypher syntax error comes
back as 502 with its detail. The whole tool is wrapped in `<GraphFeatureGate backend="sidecar">` so
its Run buttons disable with an explanatory tooltip when the sidecar is offline (US-005). Route
degradation (success + unavailable) is covered by `services/api/tests/test_graph_routes.py`; the
pure preset / result-normalisation logic by `web/src/lib/graph/research-console.test.ts`.

## 10c. App-side runbook (run · deploy · extend)

The `graph-app-integration` PRD (US-001…US-011) wires the shared graph into the running app.
This section is the operator/contributor runbook for that integration: how to configure it, run
it locally, deploy it, and extend it. It is accurate against the code as of US-001…US-011.

### Environment variables

All graph config lives in `.env` (copy from [`.env.example`](../../.env.example)). The service reads
these; the app **degrades gracefully** and runs local-only when they are absent or the services are
down (see the degradation contract in §10b).

| Var | Read by | Default | Purpose |
| --- | --- | --- | --- |
| `PINAKES_ENGINE_CORPUS` | `services/api/src/pinakes/engine/corpus.py` (and `scripts/graph-env.sh`) | `build/corpus` | The built corpus this service reads **in-process**. Same name and meaning as the sidecar's, so an existing deployment's value carries over. |
| `NEO4J_URI` | `engine/src/pinakes_engine/neo4j/__init__.py` | `bolt://localhost:7687` | Bolt endpoint of the shared graph store. |
| `NEO4J_USER` / `NEO4J_PASSWORD` | same | `neo4j` / *(empty)* | Neo4j credentials. |
| `NEO4J_AUTH` | docker-compose (`neo4j` service) | `neo4j/pinakes` | `user/password` for the container; **must equal** `NEO4J_USER`/`NEO4J_PASSWORD`. |
| `NEO4J_DATABASE` | `services/api/src/pinakes/engine/graph.py` | `neo4j` | Target database name. |
| `CORRELATION_GRAPH_ENABLED` | `services/api/src/pinakes/analytics/correlation.py` | *(off)* | Truthy ⇒ `POST /api/cross-domain/correlate` serves graph-eligible domains from Neo4j (US-007, §10d), falling back to the in-memory path when the graph is down. |

> **Corrected 2026-09-03 — seven rows removed, because nothing read them.** This table
> documented `PINAKES_ENGINE_API_URL`, `PINAKES_ENGINE_ENABLED`, `PINAKES_ENGINE_TIMEOUT_MS`,
> `NEO4J_QUERY_TIMEOUT_MS`, `NEO4J_CONNECTION_TIMEOUT_MS`, `NEO4J_MAX_POOL_SIZE` and
> `GRAPH_HEALTH_TTL_MS` as live knobs with defaults. They were read by TypeScript modules the
> 80-cutover deleted, no Python successor reads them, and 900-dead-code-paydown US-2 removed
> them from `.env.example` for exactly that reason. A documented setting that does nothing is
> worse than an undocumented one, because an operator will set it and believe it took.

### Local development

> **Corrected 2026-09-03.** This section described `dev:full` as starting a `pinakes_engine`
> **container** and waiting on its health endpoint. It does not, and has not since the engine
> became an in-process import: `scripts/dev-full.sh` brings up **Neo4j alone** (via
> `scripts/graph-up.sh`), builds the client and runs `npm start`. Nothing in this repo dials
> port 8800.

- **App only (no graph)** — `npm run dev`. Graph-dependent UI (the "Show in graph" button, the
  Shared Culture Graph explorer dataset, the `/advanced-tools` console, graph search hits) is
  disabled with an explanatory tooltip; everything else works. Nothing needs Docker.
- **App + Neo4j** — `npm run dev:full` (`scripts/dev-full.sh`): brings up Neo4j and loads the
  canonical export into it (`graph-up.sh`), builds the client, then runs `npm start` in the
  foreground. `PINAKES_SKIP_GRAPH=1` skips the graph leg and lets the UI degrade. Requires
  Docker for the graph half only.
- **Just the graph** — `npm run graph:up`. Full procedure:
  [`docs/runbooks/populated-graph-runbook.md`](../runbooks/populated-graph-runbook.md).

`infra/docker-compose.yml` defines two services: `pinakes_engine` (built from `engine/`,
port **8800**) and `neo4j` (`neo4j:5`, HTTP **7474** / Bolt **7687**). **The `pinakes_engine`
service is not on the live path** — the engine is imported in-process, so no code in this repo
reaches it — and it sits there as a standalone explorer. Neo4j sits behind the `graph` compose
profile (it is heavy): `docker compose -f infra/docker-compose.yml --profile graph up -d`, or
`up -d neo4j`. Verify with the Neo4j browser at `http://localhost:7474`.

> ⚠️ **The `pinakes_engine` image does not build** — the embedded agora translation
> engine is vendored as a macOS/arm64-only wheel that `pip` cannot install into a linux image.
> The full reasoning is at the top of [`infra/engine.Dockerfile`](../../infra/engine.Dockerfile); unblocking it
> needs a portable artifact from `agora:60`. Nothing on the app path depends on it. `npm run
> sidecar:up` (still in `package.json`) tries to build it and therefore fails; use
> `graph:up` / `dev:full`, which do not.

### Production deployment

`npm run build` builds the **client only**; `npm start` is the Python service
(`uv run --all-packages python -m pinakes`), which serves `/api` and the built client from one
process. The graph integration adds **one** out-of-process dependency:

1. **Neo4j** — a managed instance (Aura or self-hosted). Set `NEO4J_URI` (use `neo4j+s://` for
   TLS in prod), `NEO4J_USER`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`. The driver is created lazily
   and pooled.

> **Corrected 2026-09-03.** This section described the deployment as *"a single Express+static
> bundle"* with **two** network dependencies, the second being a `pinakes_engine serve` FastAPI
> sidecar reached over `PINAKES_ENGINE_API_URL`. Both halves are wrong now. The Express bundle
> was deleted by the 80-cutover, and the engine is **imported in-process** — there is no
> sidecar to deploy on the live path and no `PINAKES_ENGINE_API_URL` for anything to read. The
> `docker-compose` `pinakes_engine` service still exists for local graph bring-up (`npm run
> graph:up` / `dev:full`), which is a development convenience, not the production topology.
> The `closeGraphStore()`-on-`SIGTERM` teardown named here lived in `server/index.ts` and has
> no Python successor.

Neo4j is **optional at runtime**: if it is unset or unreachable the service logs it, answers the
affected routes with 503 `{ available:false }`, and the client hides/disables graph UI (§10b). So a
deploy without the graph stack is a valid, degraded-but-working configuration. Health for
monitoring: `GET /api/graph/status` (always 200; `{ available, neo4j, sidecar, checkedAt }` —
`sidecar` is a retained field name, not a second process).

### Add a new proxied / graph endpoint

To surface a new shared-graph capability at the app origin:

1. **Pick the backend.** Relational/graph traversal → add a typed method to
   `services/api/src/pinakes/engine/graph.py` (parameterized Cypher, coerce Neo4j integers at the
   boundary, raise `GraphUnavailableError` when the driver is down). A corpus-served capability
   (search, metrics, datalog, cypher, completeness) → add a wrapper under
   `services/api/src/pinakes/engine/` (raise `EngineUnavailableError` for an absent backend,
   `EngineError` for a malformed one).
2. **Add the route** in `services/api/src/pinakes/routers/graph.py`. Reuse the shared failure
   mapping so `GraphUnavailableError`/`EngineUnavailableError` → **503**
   `{ available:false, error, detail }` and `EngineError` → **502**. Never let an unreachable
   backend crash the process.
3. **Test it** in `services/api/tests/test_graph_routes.py`, against the fake Neo4j driver and a
   temp-dir corpus, exercising success **and** the unavailable path.
4. **Gate the UI** on the right backend with `<GraphFeatureGate backend="neo4j"|"sidecar"|"any">`
   (`web/src/components/graph/GraphFeatureGate.tsx`) so the feature disables with a tooltip when
   its backend is offline.
5. **Document the row** in the §10b route catalog (method, backend, success shape, degradation).

To add a whole new **dataset** to the shared graph instead, see §9 (map the lexicon file, regenerate
the export). To add it to the explorer, follow the `shared-graph.adapter.ts` pattern (§10b, US-008).

### Cross-links

- **Convergence (data-layer) work — pinakes-side tasklist 15:** the export / reconcile /
  write-back / QA toolchain (§7),
  specified in [`docs/reference/canonical-schema.md`](../reference/canonical-schema.md). It produces the canonical
  `nodes/`/`edges/` TSVs this integration consumes once loaded into Neo4j.
- **Python-side convergence — tasklist 16:**
  the first-party engine under [`engine/`](../../engine) —
  ingestion ([`docs/reconcile-pinakes.md`](../../engine/docs/reconcile-pinakes.md)),
  Neo4j load ([`docs/neo4j.md`](../../engine/docs/neo4j.md)) and Datalog
  ([`docs/datalog.md`](../../engine/docs/datalog.md)). Use its own toolchain
  (`mypy` / `pytest` / `ruff`), not the app's.
- **This app-side PRD:** `graph-app-integration` (US-001…US-012). *(All three Ralph PRD files
  named in this list were retired with `tasks/ralph/`; the work they drove is described in
  §7/§10b/§10c above, which is now the only record in this tree.)*

## 10d. Migrating a correlation from in-memory TS to the graph (US-007)

The first correlation moved off the bespoke in-memory TSV joins and onto the shared
graph is the **cross-domain correlation** (`POST /api/cross-domain/correlate`). This is
the template for retiring the remaining hand-rolled joins (`cross-domain-correlation.ts`,
`genetic-linguistic-correlation.ts`) as the live graph fills in.

- **The scoring is a single pure core, shared by both paths.**
  `cross-domain-correlation.ts` exposes `scoreCorrelations` (co-occurrence Jaccard /
  temporal-overlap / geographic) + `rankCorrelations` (sort → top-50 → summary), and the
  in-memory `CrossDomainCorrelation.queryCorrelation` now just loads entities from
  `TsvStorage` and calls them. The graph path
  (`cross-domain-correlation-graph.ts`) loads the **same** `DomainEntity` shape from Neo4j
  via `graph-store.getNodesByLabel(<:LABEL>)` and calls the identical core. Because the
  math is shared, the two paths produce **bit-identical** ranked results on a shared
  fixture — that is the parity guarantee (`cross-domain-correlation-graph.test.ts`).
- **Domain → `:LABEL` map** (`DOMAIN_LABELS`): `language→Language`, `cuisine→Cuisine`,
  `religion→Religion`, `civilization→Culture`. `music`/`haplogroup` are pinakes-only
  domains with no graph node type, so a query touching them is not graph-eligible and
  always uses the in-memory path. Node props project as: `pinakes_id`→id (fallback
  csid), `lat`/`lon`→coordinates, `time_start`/`time_end`, `region`, and
  `associated_language_ids`→`languageIds`.
- **Feature-flagged + degrades cleanly.** `correlateWithGraphFallback` is the single
  decision point the route calls: it uses the graph only when
  `CORRELATION_GRAPH_ENABLED` is truthy **and** both domains are graph-eligible **and**
  Neo4j is reachable; a `GraphUnavailableError` (graph down, or a non-graph domain) falls
  back to the in-memory path. The flag is **off by default**, so the app keeps serving the
  in-memory path out of the box. The response carries a `source: "graph" | "memory"` field.

## 11. Non-goals

- ~~Rewriting pinakes's backend or frontend language.~~ **OVERTURNED by `80-cutover`
  (2026-08).** The backend was rewritten to Python: all 306 Express routes were ported into
  `services/api/` and `server/` was deleted. The *frontend* half of this non-goal stands —
  `web/` is still React/TypeScript.
- Abandoning TSV as a format — it remains the portable, reviewable import/export projection.
  **Stands.**
- ~~Moving CPU-domain compute (linguistic distance, etymology) out of TS.~~ **OVERTURNED by the
  same cutover.** Linguistic distance is `services/api/src/pinakes/distance/`; etymology is
  `pinakes.lexicons.etymology`. The *intent* behind the non-goal survived — the compute stayed
  **in the serving process** rather than moving to a sidecar — but the language changed.

*These are marked rather than deleted deliberately. A non-goal that was later overturned is a
decision record, and knowing the project once ruled a rewrite out is part of understanding why
it happened the way it did.*

## 12. Ralph PRDs

*Historical.* The work was driven by [Ralph](../archive/ralph-workflow.md) PRDs under
`tasks/ralph/`, a directory that no longer exists — this repo drives on Chief (`.chief/`,
`tasks/chief/`) now. Convergence-related PRDs, in dependency order: `data-layer-convergence`
(**implemented**, §7) → `pinakes-convergence-python` (Python side, **implemented**) →
`graph-app-integration` (app-side graph integration, **implemented**, §10b/§10c). The remaining
roadmap PRDs (`data-acquisition`, `narrative-education`, `platform-infra`, `speculative`) built
on them; all were completed and their records retired.
