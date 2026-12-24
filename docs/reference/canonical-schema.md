# Canonical Node/Edge Schema — the shared data contract

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

**Status:** Ratified (US-001) · **Last updated:** 2026-07-02
**Machine-readable source of truth:** [`contracts/canonical-schema.json`](../../contracts/canonical-schema.json)
(typed + validated by [`contracts/canonical-schema.ts`](../../contracts/canonical-schema.ts)).

This is the single canonical model both **pinakes-engine** (Python pipeline) and
**pinakes** (TypeScript app) target so that a language, an archaeological culture,
a cuisine, a deity, and a trade good mean the same thing in one correlatable graph.
It is the concrete realisation of the contract sketched in
[`engine-integration.md` §5](../explanation/engine-integration.md). The column
contracts are pinakes-engine's typed Neo4j-import headers
([`engine/.../schema/headers.py`](../../engine/src/pinakes_engine/schema/headers.py)
and [`docs/data-model.md`](../../engine/docs/data-model.md)) so pinakes
exports are import-compatible with `neo4j-admin import` **without transformation**.

> **How to consume it.** Import from `@contracts/canonical-schema` in TS. On the Python
> side, `contracts/canonical-schema.json` is the artifact to validate exported node/edge
> TSV headers against. Both repos read the *same file*; do not fork it.

> **Which way the mirror points (pinakes:50).** This file leads and `headers.py`
> follows — not the other way round. The embedded agora translation engine
> (`agora:60-translation-engine-rust`) renders *this* contract's columns, so a
> pinakes-engine header that has drifted from it produces different bytes for the
> same graph. `headers.py` transcribes the column tuples (the contract lives outside
> that package, and a standalone checkout must still know its schema) and
> `engine/tests/test_canonical_schema_parity.py` pins the
> transcription to this file, and both to the engine, column-for-column. Columns
> pinakes-engine needs but this contract does not declare — the acquisition
> `parent_code` ref, the `extra` overflow — are **extensions**: they are appended
> after the canonical columns by `schema.mapper.node_schema()`, never inserted into
> them. Add a column here first.

> **How to operationalize it.** This doc is the *contract*; the end-to-end operational
> recipe that turns lexicons into a live, queryable graph (export → build → publish →
> Neo4j load → Datalog materialize → app smoke-test, plus refresh cadence and the
> add-a-domain checklist) is the runbook
> [`engine/docs/convergence-build.md`](../../engine/docs/convergence-build.md).

> **Why this and not CIDOC-CRM?** Asked and answered on 2026-08-18, so it need not be
> re-derived: CIDOC-CRM (ISO 21127) was assessed against this model and **DECLINED** —
> 46.4% of exported nodes and 98.2% of exported edges have no CRM expression, and its
> only type-to-type relation (`P127 has broader term`) would encode genealogical descent
> as taxonomic subsumption. The reasons, the crosswalk for the 39.1% that *does* map, and
> the conditions for re-opening are in
> [`docs/decisions/DECISION-ONTOLOGY-CIDOC-CRM.md`](../decisions/DECISION-ONTOLOGY-CIDOC-CRM.md).

---

## 1. Node types

Each node type has a kebab-case canonical `name` and a PascalCase Neo4j `:LABEL`.

| `name` | `:LABEL` | Description |
|---|---|---|
| `language` | `Language` | A natural language or genealogical language node |
| `language-family` | `LanguageFamily` | A language family / stock / branch grouping |
| `writing-system` | `WritingSystem` | A script or writing system (ISO 15924) |
| `culture` | `Culture` | A living or historical culture / civilization |
| `archaeological-culture` | `ArchaeologicalCulture` | A material-culture horizon attested archaeologically |
| `urheimat-hypothesis` | `UrheimatHypothesis` | A proposed homeland hypothesis for a language family |
| `religion` | `Religion` | A religion or religious tradition |
| `deity` | `Deity` | A god, goddess, or divine figure |
| `myth-motif` | `MythMotif` | A recurring narrative motif in myth |
| `art-tradition` | `ArtTradition` | An artistic tradition or style lineage |
| `literary-tradition` | `LiteraryTradition` | A literary tradition or corpus |
| `cuisine` | `Cuisine` | A regional or cultural cuisine |
| `ingredient` | `Ingredient` | A food ingredient or foodstuff |
| `trade-good` | `TradeGood` | A commodity moved along trade networks |
| `battle` | `Battle` | A military engagement or conflict event |
| `place` | `Place` | A geographic place, settlement, or site |
| `migration-route` | `MigrationRoute` | A route of human or cultural migration |
| `asset` | `Asset` | A content-addressed media asset (csid local part = sha256 of the file bytes); personal tier (v1.2) |
| `character` | `Character` | A person in a generated Insimul world; synthetic tier (v1.3) |
| `building` | `Building` | A built structure on a settlement lot in a generated Insimul world; synthetic tier (v1.3) |
| `business` | `Business` | A commercial establishment in a generated Insimul world; synthetic tier (v1.3) |

The vocabulary is **extensible** — add an entry to `nodeTypes` in the JSON (and a row
here). US-002 maps every `data/source/lexicons/*.tsv` onto one of these types.

## 2. Edge types

Each edge type has a kebab-case canonical `name` and a SCREAMING_SNAKE Neo4j `:TYPE`
token. Where an edge already exists in pinakes-engine's ontology
([`data-model.md`](../../engine/docs/data-model.md)) we reuse its exact
token so the two graphs share relationship semantics.

| `name` | `:TYPE` | Description |
|---|---|---|
| `descended-from` | `DESCENDS_FROM` | Genealogical descent (language→ancestor, culture→predecessor) |
| `split-from` | `SPLIT_FROM` | Diverged from a common ancestor |
| `merged-with` | `MERGED_WITH` | Merged with another lineage |
| `influenced-by` | `INFLUENCED_BY` | Received influence from another entity |
| `conquered-by` | `CONQUERED_BY` | Militarily conquered by another polity |
| `absorbed-into` | `ABSORBED_INTO` | Absorbed into a successor culture/polity |
| `spoken-in` | `SPOKEN_IN` | A language is spoken in a place |
| `located-in` | `LOCATED_IN` | An entity is located within a place |
| `contemporary-with` | `CONTEMPORARY_WITH` | Overlapping time spans |
| `part-of-period` | `PART_OF_PERIOD` | Falls within a named period |
| `borrowed-from` | `BORROWED_FROM` | A term/word borrowed from a source language |
| `cognate-with` | `COGNATE_WITH` | Terms sharing a common ancestral form |
| `derived-from` | `DERIVED_FROM` | A cultural artifact/style/dish derived from an ancestor |
| `syncretized-with` | `SYNCRETIZED_WITH` | Religious/deity syncretism between traditions |
| `depicts` | `DEPICTS` | An asset visually depicts an entity; personal tier (v1.2) |
| `mentions` | `MENTIONS` | An asset textually mentions an entity; personal tier (v1.2) |
| `parent-of` | `PARENT_OF` | Genealogical parenthood, canonical order (parent, child); synthetic tier (v1.3) |
| `spouse-of` | `SPOUSE_OF` | Marriage, symmetric — the two stored directions collapse to one edge (v1.3) |
| `employed-by` | `EMPLOYED_BY` | A character works for a business (v1.3) |
| `resides-in` | `RESIDES_IN` | A character dwells in a building — occupancy, not containment (v1.3) |
| `caused-by` | `CAUSED_BY` | Event causality, canonical order (effect, cause); endpoint-unconstrained (v1.3) |

> **Naming note.** The PRD lists the concept as `descended-from`; the Neo4j `:TYPE`
> token is pinakes-engine's pre-existing **`DESCENDS_FROM`** so both graphs use one
> token. The five tokens `SPLIT_FROM`, `MERGED_WITH`, `CONQUERED_BY`, `ABSORBED_INTO`,
> and `SYNCRETIZED_WITH` are new — contributed by pinakes's lineage domains and
> should be added to pinakes-engine's `ontology/` as the graphs merge.

## 3. Identity scheme

- **Primary key: `csid`** — pinakes-engine's global id, unique across all nodes,
  minted as `cs:<type>:<local>`. When a Wikidata QID is known it *is* the identity
  (`cs:language:Q1860`); otherwise the local part is a readable slug plus a hash of the
  normalized `(name, lang)` pair. Minting is deterministic, so re-runs are idempotent
  (see [`ids.py`](../../engine/src/pinakes_engine/schema/ids.py)).
- **Anchors** (drive reconciliation; see US-005):
  - all node types → `wikidata_qid`
  - `language` → `language_code` (ISO 639-3 / Glottocode)
  - `place` → `pleiades_id`, `tgn_id`, `place_qid`
- **Alias column: `pinakes_id`.** Every pinakes-origin row retains its
  original lexicon id here so the canonical→lexicon mapping survives the bidirectional
  write-back (US-007). It is a plain property column on both node and edge files.

### 3.1 `csid` as a KINP entity CURIE

Pinakes is the **canonical authority for real-world entities** in the Koine ecosystem
(`koine/specs/identity.md` §3.4, §10), and `csid` *is* — structurally — a KINP **entity**
identifier: minted, stable, QID-anchored, independent of the row's current attributes
(KINP §2). This section is the **mapping note**; it is not a data migration. `csid` stays
the primary key on the wire and in the graph, and the KINP forms are a *derived view* of it.

| Form | Shape | Example |
|---|---|---|
| `csid` (stored) | `cs:<type>:<local>` | `cs:language:Q1860` |
| KINP CURIE (§3.2) | `pinakes:ent:<type>.<kinp-local>` | `pinakes:ent:language.q1860` |
| KINP IRI (§3.1) | `https://id.koine.example/ent/pinakes/<type>.<kinp-local>` | `https://id.koine.example/ent/pinakes/language.q1860` |

Derivation of `<kinp-local>` from the csid's `<local>` part, in order:

1. lowercase ASCII `A–Z`;
2. percent-encode every remaining character outside `[a-z0-9._-]` as lowercase `%XX` of
   its UTF-8 bytes (this covers the `:` an alias-anchored local may itself contain, so the
   `.` after `<type>` is unambiguously the first `.` in the local-id).

The `<kinp-local>` grammar is KINP §3.1's `[a-z0-9][a-z0-9._-]*`; the `<type>.` prefix keeps
csids of different node types disjoint inside the single flat `pinakes` entity namespace, and
the three id-minting paths (QID-, alias-, name-anchored) all survive it unchanged.

**One-way by design.** The derivation is not reversed by string surgery: an alias-anchored
local whose source id differs from another only by ASCII case would fold onto one CURIE.
That does not bite today (locals are QIDs `Q<n>` or already-lowercase slugs), and it never
needs to: every Pinakes emission carries the verbatim `csid` alongside any KINP form —
the same discipline the `pinakes_id` alias column applies to lexicon ids — so the csid is
always recoverable from the record, never from the CURIE.

The Prolog term form (KINP §3.3) follows mechanically: `id(ent, pinakes, 'language.q1860')`.

## 4. Column contract

The exact header rows are emitted by `nodeHeaderRow()` / `edgeHeaderRow()` in
`@contracts/canonical-schema`. Headers use Neo4j's CSV conventions but **tab-delimited**:
a structural cell (`csid:ID`, `:LABEL`, `:START_ID`, `:END_ID`, `:TYPE`) or a property
cell `name` / `name:int` / `name:float`.

### Node columns (`nodes/<type>.tsv`)

| Header | Role | Notes |
|---|---|---|
| `csid:ID` | id | primary key |
| `:LABEL` | label | `;`-separated Neo4j labels (primary label = the node type) |
| `name` | core | canonical display name (required) |
| `lang` | core | BCP-47 language of `name` |
| `wikidata_qid` | core | reconciled Wikidata QID |
| `getty_id` | core | AAT/TGN/ULAN id |
| `aliases` | core | `;`-separated alternative names |
| `description` | core | short gloss |
| `pinakes_id` | alias | original lexicon id (round-trip key) |
| `time_start:int` | dimension | year, negative = BCE |
| `time_end:int` | dimension | |
| `time_start_iso` | dimension | ISO date when finer than a year |
| `period` | dimension | named period |
| `lat:float`, `lon:float` | dimension | WGS84 |
| `place_qid`, `tgn_id`, `pleiades_id` | dimension | geographic anchors |
| `language_code` | dimension | ISO 639-3 / Glottocode |
| `script` | dimension | ISO 15924 |
| `etymology` | dimension | free-text or structured ref |
| `derived_from_csid` | dimension | denormalized pointer (also a `derived-from` edge) |
| `source` | **provenance** | adapter id — `pinakes` for pinakes rows |
| `source_url` | **provenance** | canonical URL/URI (blank when unknown) |
| `source_query` | provenance | query/page/citation that produced the row |
| `retrieved_at` | **provenance** | ISO-8601 UTC timestamp |
| `confidence:float` | **provenance** | 0–1 |
| `license` | **provenance** | SPDX id (schema v1.1) — the record's distribution licence |

### Edge columns (`edges/<type>.tsv`)

| Header | Role | Notes |
|---|---|---|
| `:START_ID` | start_id | source node `csid` |
| `:END_ID` | end_id | target node `csid` |
| `:TYPE` | type | one of the `:TYPE` tokens in §2 |
| `weight:float` | dimension | optional strength |
| `time_start:int`, `time_end:int` | dimension | when the relation held |
| `pinakes_id` | alias | original lexicon row id (round-trip key) |
| `source`, `source_url`, `source_query`, `retrieved_at`, `confidence:float`, `license` | **provenance** | same as nodes; `source_query` (edge citation) + `license` added in schema **v1.1** |

Two further cells — `learned_probability:float` and `reasoning_scope` — are declared by the
contract's `learnedInference` block and **append after** the row above rather than sitting in
it. See §4.5.

### Mandatory provenance (US-006 + US-003)

`source`, `source_url`, `retrieved_at`, `confidence`, and (schema **v1.1**, US-003) the SPDX
`license` are **required on every node and every edge** — the column must always be present,
though `source_url` may be blank when no URL is derivable (never fabricated; flagged instead).
`nodeProvenanceColumns()` / `edgeProvenanceColumns()` expose the list programmatically.

The export (§7) applies these rules concretely:

- **`source`** = `pinakes` (the acquisition-source id) on 100% of rows — "no fact
  without a source", matching pinakes-engine's `validate.py`.
- **`source_query`** preserves the *original* pinakes bibliographic `sources` citation
  — it is never dropped. Schema **v1.1** added `source_query` to the **edge** family too, so
  an edge that carried a citation now keeps it (the earlier
  `provenance.edge.citationsWithoutCanonicalColumn` residue is now permanently `0`).
- **`license`** is the stored SPDX identifier admitted with the Wikibase statement. The TSV
  projection carries that value and the exporter reads it from the projected `license` cell;
  it consults the legacy `SOURCE_LICENSES` registry only for a blank legacy fixture cell and
  reports that fallback in the manifest. The literal `unknown` sentinel is fail-closed and
  classifies as all-rights-reserved until curation verifies and registers the upstream.
  pinakes-engine's `pinakes-export` adapter lifts the projected row-level `license` cell into
  `Provenance.license` (a row cell wins over the export-level `license` param).
- **`source_url`** is filled only when a real `http(s)` URL is present in the source
  data; otherwise blank and flagged. URLs are **never fabricated**.
- **`retrieved_at`** is blank — pinakes records no retrieval timestamp.
- The manifest's `provenance` block reports per-type non-blank counts for every
  provenance column plus a human-readable `flags` list (US-006 coverage metric).

### 4.4 Confidence rubric — what a `confidence` number MEANS (US-001)

`confidence` is the probabilistic substrate for the tiered-trust corpus (and any
downstream inference / ProbLog engine), so it must mean something. Before US-001 it was a
blanket per-source constant scattered across the acquire scripts and adapters — Wikidata
pulls stamped `1.0`, HTML scraping `0.5`, the named-in linker `0.95` — so a probabilistic
consumer would have learned from **fake uncertainty**. The **confidence rubric** replaces
those literals with a single, documented table of per-provenance-class priors.

- **Source of truth:** `contracts/confidence-rubric.json` (typed accessors in
  `contracts/confidence-rubric.ts`: `confidenceForClass(cls, {scale})` /
  `confidenceCellForClass(...)`; `assertValidConfidenceRubric()` pins it well-formed).
  pinakes-engine mirrors it in `engine/src/pinakes_engine/confidence.py`
  (`confidence_for(cls)`), kept in lockstep by `tests/test_confidence.py`.
- **How it's stamped:** acquisition, linkers, and the TS export name their provenance
  **class** instead of hard-coding a number. TS acquire/curate scripts call
  `confidenceCellForClass(...)` (the archaeological lexicons use `{scale: 100}` for their
  0–100 columns); the export's `DEFAULT_NODE_CONFIDENCE` / edge `DEFAULT_EDGE_CONFIDENCE` /
  needs-curation stub confidence derive from the rubric; the Python adapters
  (`wikidata`/`getty`/`pleiades`/`petscan`/`wikitext`/`pinakes`/`html`) and the
  `named_in` linker default their `confidence` from `confidence_for(...)`.

Classes, most- to least-trusted (`order` in the JSON):

| Class | Prior | Meaning |
|---|---|---|
| `qid-anchored` | 1.0 | Identity IS a resolved external authority (Wikidata/Getty/Pleiades/PetScan/Wikitext; a curated lexicon row is QID-anchored identity). |
| `named-in-linker` | 0.95 | High-precision name+type match by the ontology named-in linker. |
| `referenced-wikidata` | 0.9 | Wikidata statement backed by a reference/authority (UNESCO P1999, Glottolog P1394) or a strong notability floor (sitelinks). |
| `exact-reconciled` | 0.9 | Lexicon row reconciled to a QID by an exact blocking key (ISO/glottocode/unambiguous name). *(forward-looking, US-003)* |
| `curated-verified` | 0.8 | Hand-curated record anchored to a manually verified QID (route / myth-motif curate scripts). |
| `unreferenced-wikidata` | 0.8 | Bulk WDQS class-membership pull taken as-is, no per-statement reference. |
| `fuzzy-reconciled` | 0.7 | Lexicon row reconciled by a fuzzy label match. *(forward-looking, US-003)* |
| `inferred` | 0.6 | Derived by inference/linker with no external anchor on the value. *(forward-looking)* |
| `scraped-html` | 0.5 | Brittle HTML scraping. |
| `legacy-curated` | 0.5 | Human-curated lexicon row with no explicit confidence — "present but unverified". |
| `stub-needs-curation` | 0.0 | Auto-minted placeholder for an unresolved edge endpoint (US-007) — not a real fact. |

**Grandfathering (migration policy).** The priors were chosen to **preserve every
historically-emitted confidence value**, so introducing the rubric is data-neutral — the
export manifest is byte-identical and no committed acquired/curated row moves. Existing
human-curated lexicon rows that carry no explicit `confidence` are **grandfathered** at the
`legacy-curated` prior (the export default) rather than back-filled: re-deriving confidence
for the thousands of pre-rubric rows is out of scope for US-001, and the corpus-merge job
(US-002) is where lexicon rows earn a real tier. Re-calibrating any tier is now a one-line
edit to `contracts/confidence-rubric.json` (+ the Python mirror), after which the affected
acquire scripts re-emit and the snapshots are regenerated.

### 4.5 Learned inference — `learned_probability` + `reasoning_scope` (schema v1.4)

> **Alias.** Cross-repo references — lugh `210-scallop-virtuous-loop-writeback`, insimul `210`
> — call this extension **"canonical schema v1.2"**. That label was coined before this
> contract reached 1.3.0, so it never matched a real version here; it lands as **v1.4.0**, the
> next bump from the version on disk. When you read "canonical schema v1.2" in a lugh or
> insimul tasklist, it means *this section*. (Actual v1.2.0 was the Argos `asset` vocabulary
> and v1.3.0 the Insimul Bridge-2 vocabulary — both unrelated.)

A trained edge-scorer produces a **soft probability** per edge. Storing it in `confidence`
would be a category error, and the whole point of this extension is to make that error
impossible to make silently:

| | `confidence:float` | `learned_probability:float` |
|---|---|---|
| Question it answers | *How much do we trust the **source** of this row?* | *How likely does the trained scorer think this edge is **true**?* |
| Where the number comes from | the curated per-provenance-class prior in [`contracts/confidence-rubric.json`](../../contracts/confidence-rubric.json) (§4.4) | a model, over the graph |
| `role` | `provenance` (required) | `inference` (optional) |
| Who **reads** it | trust-tier + attribution evaluators ([`contracts/trust-tier.ts`](../../contracts/trust-tier.ts), the convergence-QA attribution gate), the confidence rubric | learned-inference consumers only (lugh's Scallop write-back, probabilistic / ProbLog evaluation) |
| Who **writes** it | acquisition, linkers, the export | a reasoning run |

Neither is ever merged into, averaged with, or defaulted from the other. A trust-tier
evaluator that read `learned_probability` would be laundering a model output into a
provenance claim; a scorer that overwrote `confidence` would destroy the curated prior. Both
may ride the same row.

`reasoning_scope` is the companion marker: it names the reasoning **scope/run** that produced
the probability (e.g. `scallop:edge-scorer@2026-08-01`), so a consistency or tier evaluator
can partition learned values by producer instead of treating every model's output as one
population. It is meaningless without a probability. The naming follows CIDOC-CRMinf's
**`I5 Inference Making`** — *the activity that produced the belief* — the one piece of CRM
vocabulary [`DECISION-ONTOLOGY-CIDOC-CRM.md`](../decisions/DECISION-ONTOLOGY-CIDOC-CRM.md)
adopts (CRM itself was declined; only this naming carries over, so that a future CRM
projection of the reasoning provenance is mechanical rather than invented).

**Placement: an extension, not a canonical cell.** `learnedInference.placement` is
`extension` — the two cells are **appended after** the canonical edge header, never inserted
into it, which is the same rule pinakes-engine's `parent_code` / `extra` follow
([`schema/mapper.py`](../../engine/src/pinakes_engine/schema/mapper.py)). The canonical tuple
is the prefix the embedded agora translation engine renders, so a column *inside* it would
break byte-parity with a repo pinakes does not own. Consequences:

- `edgeHeaderRow()` is unchanged (13 cells) and is a strict prefix of
  `edgeInferenceHeaderRow()` (15 cells) — a canonical-only consumer needs no change at all,
  and the committed export keeps emitting the canonical row.
- A producer of learned edges writes the extended header; every reader here is keyed on the
  header, so it sees the extension the way it already sees `parent_code`/`extra`.

**Ownership: graph-owned, `writeBack: false`.** Both columns are produced by a reasoning run
over the graph and are never curated in a lexicon, so the write-back path must never push
them into `data/source/lexicons/*.tsv` — they join the non-writeback set alongside provenance
(§9.2).

**Consuming it.** TS: `edgeInferenceColumns()`, `edgeInferenceHeaderRow()`,
`isValidLearnedProbability(v)` from `@contracts/canonical-schema`. Python:
`pinakes_contracts.canonical_schema`'s `EDGE_INFERENCE_COLUMNS` (full `CanonicalColumn`
objects, so `parse_column` reads their headers), `EDGE_INFERENCE_FIELDS`,
`EDGE_INFERENCE_HEADER_ROW`, `LEARNED_PROBABILITY_MIN` / `LEARNED_PROBABILITY_MAX`. Never
restate the bounds or the column names — both languages read them from the same JSON block.

**What the engine does with them.** pinakes-engine accepts the extension on every surface a
written-back edge crosses, and does so by reading the contract rather than restating it
(115 US-2; `engine/tests/test_learned_inference.py` covers each with *and* without the cells):

| Surface | Behaviour |
|---|---|
| `schema/headers.py` | `EdgeSchema.canonical_with_inference()` is `canonical()` + the two cells; `EDGE_PROPERTY_TYPES` folds in their declared types, so `learned_probability:int` is rejected as import-incompatible. `is_valid_learned_probability(v)` is the Python twin of the TS guard. |
| `schema/validate.py` | An edge file carrying the columns must hold a probability inside `[0, 1]`; a `reasoning_scope` with no probability is an error (it names the run that produced a *value*). A file without the columns validates exactly as before. |
| `schema/mapper.py` | `map_pinakes_edge` / `map_preserving_edge` carry the cells through, range-checked, and never touch `confidence`. |
| `schema/pipeline.py` | `edge_schema_for(rows)` widens an edge file's header **only** when a row carries a value, so no committed output moves. |
| `datalog/edges.py` | Projects `rel_learned/4` + `rel_scope/4` — separate relations from `rel_conf/4` / `rel_source/4`, never merged with or defaulted from them. Out-of-range is rejected, not clamped. ProbLog keeps both companions *certain* (`engine/docs/datalog.md`). |
| `scripts/import-from-engine.ts` | Both fields join `NON_WRITEBACK_FIELDS`, derived from `learnedInference.writeBack === false`. |

The convergence-QA drift gate needs no change and gets none: the cells are declared outside
`edge.columns`, so they are neither a missing canonical provenance column nor an unmapped
lexicon one. A test pins that reasoning so moving them *into* the canonical tuple fails with
an explanation rather than downstream.

**Upstream landing.** This is the pinakes-side change lugh `210`'s writeback is contract-bound
to propose rather than fork; with the contract (US-1) and the engine-side acceptance above
(US-2) on `main`, lugh `210`'s `dependsOn` is satisfied and it re-vendors its byte-mirror.
Under the Wikibase migration (D4(b), [`DECISION-D4-CLDF-AND-WIKIBASE.md`](../decisions/DECISION-D4-CLDF-AND-WIKIBASE.md)
§5) the probability becomes a statement **qualifier** and the scope a **reference**; these two
columns are the transitional carrier until `121`'s property ontology gives both a home.

## 5. Validation

- **Compile time:** `contracts/canonical-schema.ts` asserts the JSON against the
  `CanonicalSchema` type, so structural drift breaks `npm run check`.
- **Runtime:** `assertValidCanonicalSchema()` checks every column's `type`/`role`, the
  structural columns per family, that each provenance name resolves to a real column, and
  that the §4.5 learned-inference columns are well-typed and do not shadow a canonical edge
  column. Covered by `contracts/canonical-schema.test.ts`.
- **Python side:** validate exported headers against `contracts/canonical-schema.json`
  before ingestion (US-004/US-008).

## 6. Per-lexicon mapping table (US-002)

The mapping from each of the 58 `data/source/lexicons/*.tsv` to a canonical node/edge type is ratified
here and, machine-readably, in [`contracts/lexicon-mapping.json`](../../contracts/lexicon-mapping.json)
(typed accessors in `contracts/lexicon-mapping.ts`; totality + real-column checks in
`contracts/lexicon-mapping.test.ts`). The JSON is the source of truth; this table is the
human-readable summary — the JSON carries the full column-by-column disposition.

### 6.1 File `kind`s

Each file declares one `kind`:

- **node** — rows become canonical nodes of the declared node type.
- **edge** — rows become canonical edges (`:START_ID`/`:END_ID`/`:TYPE` present); `node` is `null`.
- **attribute** — describes/attaches to a host node via a foreign key (e.g. `language_id`);
  not a standalone canonical node in v1. Columns are retained as properties for a later pass.
- **excluded** — operational / presentation / asset table, not part of the shared graph;
  all columns dropped.

### 6.2 Column dispositions

Every source column carries exactly one disposition:

- **target** → a canonical field (a node field for node files, an edge field for edge files).
- **edge** → an embedded relationship extracted as a canonical edge in US-003.
- **property** → no dedicated canonical field; retained as an extra Neo4j property / future field.
- **drop** → not carried into the canonical model (each has a documented `reason`).

Convention across node files: `id → pinakes_id` (alias), `name/hypothesis_name → name`,
`native_name/alternate_names → aliases`, `description/summary_description → description`,
`sources → source`, `confidence → confidence`, `*_start/origin_date/time_origin → time_start`,
`*_end/end_date → time_end`, `*_label/style_period/time_period → period`,
`latitude/longitude → lat/lon`. Combined `coordinates` strings are kept as `property` and split
into `lat`/`lon` by the export (US-004). Loose `associated_*` id lists are kept as `property`
(candidate edges for a later pass); only directional foreign keys become edges.

### 6.3 File → node/edge type

| File | kind | node type / edge role |
| --- | --- | --- |
| `languages.tsv` | node | language |
| `families.tsv` | node | language-family |
| `writing-systems.tsv` | node | writing-system |
| `civilizations.tsv` | node | culture |
| `culture-profiles.tsv` | node | culture |
| `archaeological-cultures.tsv` | node | archaeological-culture |
| `archaeological-sites.tsv` | node | place |
| `settlements.tsv` | node | place |
| `rivers-and-waters.tsv` | node | place |
| `urheimat-hypotheses.tsv` | node | urheimat-hypothesis |
| `religions.tsv` | node | religion |
| `deities.tsv` | node | deity |
| `myth-motifs.tsv` | node | myth-motif |
| `art-traditions.tsv` | node | art-tradition |
| `architectural-styles.tsv` | node | art-tradition |
| `dance-traditions.tsv` | node | art-tradition |
| `music-traditions.tsv` | node | art-tradition |
| `literary-traditions.tsv` | node | literary-tradition |
| `cuisines.tsv` | node | cuisine |
| `cuisine-items.tsv` | node | ingredient |
| `ingredient-origins.tsv` | node | ingredient |
| `trade-goods.tsv` | node | trade-good |
| `battles.tsv` | node | battle |
| `migration-routes.tsv` | node | migration-route |
| `cultural-lineages.tsv` | edge | `relationship_type` → edge `:TYPE` (descended-from, influenced-by, absorbed-into, …) |
| `art-style-evolutions.tsv` | edge | `transition_type` → derived-from / influenced-by |
| `etymology-relations.tsv` | edge | `relation_type` → borrowed-from / cognate-with / derived-from (between language nodes) |
| `language-contacts.tsv` | edge | `contact_type` → influenced-by / borrowed-from |
| `building-types.tsv` | attribute | typology → art-tradition / place |
| `city-layouts.tsv` | attribute | → place (`settlement_id`) |
| `civilization-boundaries.tsv` | attribute | → culture (`civilization_id`) |
| `cooking-techniques.tsv` | attribute | → cuisine (`cuisine_id`) |
| `culture-events.tsv` | attribute | → culture (`culture_profile_id`) |
| `daily-life.tsv` | attribute | → culture (`culture_profile_id`) |
| `empire-phases.tsv` | attribute | one stage of an empire → culture (`empire_id`) |
| `empires-timeline.tsv` | attribute | dated events in an empire's life → culture (`empire_id`) |
| `foodway-events.tsv` | attribute | diffusion event (candidate migration/derived-from edges) |
| `grammar-features.tsv` | attribute | → language (`language_id`) |
| `haplogroups.tsv` | attribute | genetic (no v1 node type) |
| `innovations.tsv` | attribute | innovation (no v1 node type) |
| `kinship-systems.tsv` | attribute | → language / culture (`language_ids`) |
| `language-range-polygons.tsv` | attribute | → language (`language_id`) |
| `language-ranges.tsv` | attribute | → language (`language_id`) |
| `literary-works.tsv` | attribute | → literary-tradition (`tradition_id`) |
| `material-culture.tsv` | attribute | artifact class (overlaps trade-good) |
| `musical-instruments.tsv` | attribute | → art-tradition (`associated_tradition_ids`) |
| `phonological-inventories.tsv` | attribute | → language (`language_id`) |
| `sample-texts.tsv` | attribute | → language (`language_id`) |
| `social-organization.tsv` | attribute | → culture / language (`culture_or_language`) |
| `social-structures.tsv` | attribute | → culture (`culture_profile_id`) |
| `sound-changes.tsv` | attribute | → language pair (candidate descended-from annotation) |
| `trade-routes.tsv` | attribute | route (no v1 node type; distinct from migration-route) |
| `verb-paradigms.tsv` | attribute | → language (`language_id`) |
| `words.tsv` | attribute | → language (word forms; feed etymology edges) |
| `words-base.tsv` | attribute | Concepticon base concept list (reference vocab) |
| `genai-prompts.tsv` | excluded | GenAI prompt operational table |
| `media-assets.tsv` | excluded | media asset registry (presentation-only) |
| `narratives.tsv` | excluded | guided-tour narrative content |

### 6.4 Embedded relationships → edges (US-003 targets)

| File.column | Canonical edge |
| --- | --- |
| `families.parent_id` | descended-from |
| `languages.family_id` | descended-from |
| `languages.parent_language_id` | descended-from |
| `writing-systems.parent_system_id` | descended-from |
| `archaeological-cultures.predecessor_culture_ids` | descended-from |
| `archaeological-cultures.successor_culture_ids` | absorbed-into |
| `deities.syncretism_links` | syncretized-with |
| `cultural-lineages` (whole file) | `relationship_type` → edge `:TYPE` |
| `art-style-evolutions` (whole file) | `transition_type` → edge `:TYPE` |
| `etymology-relations` (whole file) | `relation_type` → edge `:TYPE` |
| `language-contacts` (whole file) | `contact_type` → edge `:TYPE` |

### 6.5 Columns with no canonical home

Handled two ways (see `contracts/lexicon-mapping.json` for the per-column list):

- **Kept as property** — the majority: domain-specific descriptive columns
  (e.g. `pottery_style`, `word_order`, `deity_pantheon`), loose `associated_*` id lists,
  combined `coordinates` strings, and secondary reconciliation keys (`iso639_2`). These ride
  along as extra Neo4j properties and are candidates for future canonical fields.
- **Dropped (with reason)** — presentation/pipeline-only columns: `culture-events.lane` and
  `culture-profiles.image_gallery_tags` (UI), `words.Next_Step` (pipeline marker), and every
  column of the three `excluded` files.

> Note: `words-base.tsv` has a duplicated `annotation_en` header column; the mapping records it
> once and the validator compares unique column names.

## 7. Canonical export (US-004)

`scripts/export-for-engine.ts` emits pinakes's lexicons in this canonical
shape so pinakes-engine's tabular adapter can ingest them without transformation. Run it
with `npx tsx scripts/export-for-engine.ts` (build/write API: `buildExport()` is
pure over a lexicons dir; `writeExport()` / `runExport()` touch the filesystem).

**Output location** — `build/corpus/` (gitignored; see `.gitignore`):

```
build/corpus/
  nodes/<node-type>.tsv   # one file per canonical node type, header = nodeHeaderRow()
  edges/<edge-type>.tsv   # one file per canonical edge type, header = edgeHeaderRow()
  manifest.json           # node/edge type counts + diagnostics
```

A committed snapshot of the manifest lives at
[`docs/reference/engine-export-manifest.json`](./engine-export-manifest.json).

- **Headers** are the exact typed Neo4j-import rows from §4, so the output validates
  against `contracts/canonical-schema.json` (asserted by `scripts/export-for-engine.test.ts`).
- **Identity** — `csid` is minted deterministically as `cs:<node-type>:<pinakes-id>`;
  every row keeps its original id in `pinakes_id` (the US-007 round-trip key). Edge
  `:START_ID`/`:END_ID` are rewritten from pinakes ids to the csids of exported nodes.
- **Provenance (US-006 + US-003)** — every node and edge carries its provenance columns.
  `source = "pinakes"` on 100% of rows; the original pinakes citation is preserved
  in the `source_query` column — for **nodes and (schema v1.1) edges** — never dropped;
  every row also carries an SPDX **`license`** resolved from its `source` (schema v1.1);
  `source_url` is derived only from a real URL in the data (never fabricated) and otherwise
  blank + flagged; `retrieved_at` is blank (pinakes records none). The manifest's
  `provenance` block reports per-type completeness + flags. Edge `confidence` and time ranges carry through from the US-003
  extractor; a node with no `confidence` column defaults to `0.5`.
- **Idempotent** — rows are sorted (nodes by `csid`, edges by `:START_ID/:END_ID/:TYPE`)
  and no wall-clock is written, so re-runs are byte-identical.
- **Diagnostics** (never silent) — the manifest reports `skippedNodeRowsMissingId`,
  `duplicateCsids`, `ambiguousPinakesIds`, and `edgesWithUnresolvedEndpoint` (edges
  whose endpoint has no exported node are counted + sampled, not emitted, so the output
  stays `neo4j-admin import`-clean; reconciling those endpoints is US-005's job).

## 8. Reconciliation keys & dry-run report (US-005)

pinakes-engine merges the *same* real-world thing acquired from different sources onto one
graph node by a strict **cascade** of identity signals (strongest first — see
`engine/src/pinakes_engine/schema/reconcile.py` and `.../merge.py`):

| # | Signal | Meaning |
|---|--------|---------|
| 1 | `wikidata_qid` | The QID *is* the identity. |
| 2 | `getty_id` | A shared Getty (TGN/AAT/ULAN) subject. |
| 3 | **language code** (`iso639_1`/`iso639_2`/`glottocode`, via `language_code`) | A globally-unique code for a language. |
| 4 | exact `(name, type, region)` | Same normalized name, node type, and region. |
| 5 | fuzzy `name` | Same type/region, name similarity above a threshold. |

pinakes rows carry **no** `wikidata_qid`/`getty_id` (steps 1–2 are inert for our data),
so `scripts/reconciliation-report.ts` emits the keys the reconciler actually keys on —
language codes for languages, and the normalized `(name, type, region)` blocking key for
every other domain — and estimates, **without touching the network or the live graph**, how
the export would land. Run it with `npx tsx scripts/reconciliation-report.ts`
(`buildReconciliation()` is pure over a lexicons dir; `writeReconciliation()` /
`runReport()` touch the filesystem).

**Output** — under the gitignored export tree, plus a committed snapshot:

```
build/corpus/reconciliation/
  keys.tsv      # one row per exported node: csid, pinakes id, iso codes, region, name_key, bucket
  report.json   # full dry-run report (all ambiguity groups)
docs/reference/reconciliation-report.json   # committed snapshot (ambiguities bounded to 50)
```

Each node is classified into exactly one **bucket**:

- **matched** — carries a deterministic global anchor (a language code today; a QID/getty id
  if ever present) that resolves the same entity every time → collapses onto an existing node.
- **ambiguous** — its blocking key collides with another *distinct* exported node, so the
  reconciler cannot auto-pick one. These are listed with their competing candidates (and each
  candidate's `confidence`) and are **never auto-merged** — a human (or step 1–2 evidence)
  must decide. Example: iso639_1 `hmn` is shared by *Hmong Njua* and *Hmong Daw* (distinct
  iso639-3 languages under one macro-code), so both are flagged, not merged.
- **likely-new** — a unique name-anchored key with no global anchor; probably mints a new node
  (or fuzzy-matches downstream at step 5).

`report.json` also carries `keyCoverage` (language iso/glottocode coverage, region coverage,
`duplicateCsidsDropped`) and `byType` roll-ups. See
[`engine/docs/reconcile-pinakes.md`](../../engine/docs/reconcile-pinakes.md)
for how to feed the export into pinakes-engine's reconcile step.

## 9. Bidirectional projection & field ownership (US-007)

The store is the **canonical** write boundary. The export (§7) is the deterministic
projection from a Wikibase snapshot to portable canonical TSV. The legacy
[`scripts/import-from-engine.ts`](../../scripts/import-from-engine.ts) return leg remains
available for importing a derived engine result into the store admission workflow, but it
must not treat `data/source/lexicons/*.tsv` as an authority. The explicit store-to-TSV
command is [`scripts/wikibase-store.ts`](../../scripts/wikibase-store.ts), and its manifest
makes hand-edits to generated TSV fail closed. The report lands at
`build/corpus/writeback/report.json` (gitignored).

### 9.1 Legacy projection rules (conservative by default)

- **Join key = `pinakes_id`.** A canonical node is matched back to a lexicon row by the
  original pinakes id (the reverse of the §7 csid minting). Only canonical fields with a
  real reverse `data/source/lexicons/*.tsv` column — the inverse of the US-002 `target` map — are
  writeable ("where a canonical→lexicon mapping exists").
- **Enrichment (gap fill).** A *blank* lexicon cell for which the graph supplies a value is
  filled. This is the only edit applied by default.
- **Conflict (never silently resolved).** A lexicon cell that already holds a *different*
  value is a conflict: it is **reported** (`report.conflicts`), and the curated value is
  **kept**. `--overwrite` / `{ overwrite: true }` is the only way to apply the incoming value,
  and even then the override is still listed as a conflict for the audit trail.
- **Ambiguous join key (skipped, reported).** `pinakes_id` is **not globally unique** in
  the live corpus — e.g. `languages.tsv` reuses `abe` for both *Western Abenaki* and *Great
  Andamanese*, and `mohenjo-daro` appears in both `archaeological-sites.tsv` and
  `settlements.tsv` (both → `place`). Because such an id cannot address a single lexicon row,
  the export dedups it to one canonical row and the write-back **skips it entirely** (never
  writes), surfacing it in `report.ambiguousIds` (with `lexiconRows` / `canonicalAmbiguous`).
  This is what keeps "no data loss" true: the write-back never risks writing one entity's
  facts into another entity's row.
- **No-op round-trip.** A pure export→import with no graph enrichment changes nothing: every
  writeable cell already matches, so no lexicon file is rewritten (asserted by
  `import-from-engine.test.ts`, including a live-corpus round-trip).
- **Edges are graph-owned.** Relationships are never written back into lexicon FK columns — an
  edge has no lexicon row identity to target (see the ownership table below).

### 9.2 Field ownership — who is authoritative

| Field group | Authoritative side | Write-back disposition |
|---|---|---|
| Identity (`csid`, `pinakes_id`, `:LABEL`) | pinakes (ids) / schema (label) | Never written (join key / structural) |
| Core descriptive fields with a lexicon column (`name`, `aliases`, `language_code`, `script`, `region`, `time_start`/`time_end`, `lat`/`lon`, `description`, …) | **Wikibase statements** | Curated edits are admitted with references and rank; the TSV projection is regenerated |
| Provenance, confidence & licence (`source`, `source_url`, `source_query`, `retrieved_at`, `confidence`, `license`) | **Wikibase statement references** | Preserved at admission and carried into every export; never inferred from a TSV citation |
| Relationships / edges | **Wikibase statements** | Projected to canonical edge TSV and derived indexes; never authored by editing generated TSV |
| Learned inference (`learned_probability`, `reasoning_scope`) — §4.5 | **pinakes-engine graph** (a reasoning run) | Never written — `learnedInference.writeBack` is `false`; they join the non-writeback set |
| Graph-only enrichments with **no** lexicon column (external ids like `wikidata_qid`/`getty_id`, graph-derived metrics) | Wikibase or derived index, as applicable | Store-owned values remain in the store; indexes are rebuilt projections |

Rule of thumb: **Wikibase owns admitted facts, references, ranks and licence tiers; Neo4j
and DuckDB own only derived read projections.** The TSV corpus is a deterministic export,
not an authoring surface; any correction must enter through store admission.

### 9.3 Sync cadence & ownership process

- **Outbound** (store → graph): run `scripts/wikibase-store.ts` to project a store snapshot,
  then feed `build/corpus/` into pinakes-engine's reconcile + load. This is the release and
  rebuild path.
- **Admission** (curation/acquisition → store): submit statements through the Wikibase
  write path with their references, rank and licence tier; never edit generated TSV directly.
- **Legacy import** (graph → store): use the write-back report as an admission review, not as
  permission to make the TSV authoritative. Review `report.json` first:
  - `enrichments` are safe gap-fills and can be committed as a data PR.
  - `conflicts` require a human decision per field; re-run with `--overwrite` only for fields
    the graph is meant to win (rare), otherwise fix the source and re-export.
  - `ambiguousIds` flag id-collisions to clean up in the lexicons (dedupe ids) before those
    rows can round-trip.
- **Contribution-system edits** (human curation in the pinakes app) are admitted as Wikibase
  statements with their references and rank. The next TSV export carries the resulting
  projection; generated TSV is never an unattended write target.

### 9.4 Languoid field authority — Glottolog vs curated (D4(a), tasklist 119)

§9.2 settles pinakes-vs-graph. This settles **pinakes-vs-published-catalogue** for the two
spine lexicons, which is a different question: 113 landed Glottolog 5.3 as the language/family
substrate, so for every column below there is now an answer to *which side is authoritative*.
**What a published CLDF release covers is INGESTED, never hand-curated**; the curated columns
are what the curation budget is actually for. The counts behind the mapping are in
[`docs/explanation/curated-spine-delta-report.md`](../explanation/curated-spine-delta-report.md).

`provenance` columns ride with whichever side supplied the row — except a `sources`/`source_url`
cell that does **not** cite Glottolog, which is a curated citation and is kept.

**`data/source/lexicons/languages.tsv`**

| Column | Authoritative side | Evidence in the languoid index | Note |
|---|---|---|---|
| `id` | structural | — | the lexicon row key |
| `name` | **Glottolog** (ingest) | `name` | Glottolog's languoid name |
| `native_name` | **curated** (pinakes) | — | the release publishes no endonym |
| `iso639_1` | **curated** (pinakes) | — | Glottolog publishes ISO 639-3 only |
| `iso639_2` | **Glottolog** (ingest) | `iso639_3` | the languoid's ISO 639-3 code |
| `family_id` | **Glottolog** (ingest) | `parent_glottocode` › `family_glottocode` | genealogy — the immediate parent, else the family root |
| `parent_language_id` | **Glottolog** (ingest) | `parent_glottocode` | genealogy — the immediate parent languoid |
| `region` | **Glottolog** (ingest) | `region` | Glottolog macroarea |
| `countries` | **Glottolog** (ingest) | `countries` | ISO 3166 country codes |
| `native_speakers` | **curated** (pinakes) | — | no speaker counts in the release |
| `total_speakers` | **curated** (pinakes) | — | no speaker counts in the release |
| `status` | **curated** (pinakes) | — | vitality is a separate CLDF dataset, not this one |
| `time_origin` | **curated** (pinakes) | — | no temporal extent in the catalogue |
| `time_end` | **curated** (pinakes) | — | no temporal extent in the catalogue |
| `classification` | **Glottolog** (ingest) | `family_glottocode` | the genealogy path IS the classification |
| `writing_system` | **curated** (pinakes) | — | the catalogue carries no script |
| `is_historical_variant` | **curated** (pinakes) | — | a pinakes distinction Glottolog does not draw |
| `is_dialect` | **Glottolog** (ingest) | `level` | Glottolog's languoid level |
| `chronological_order` | **curated** (pinakes) | — | a pinakes presentation order |
| `historical_context` | **curated** (pinakes) | — | curated prose — the clearest thing nobody publishes |
| `latitude` | **Glottolog** (ingest) | `latitude` | the languoid's point coordinate |
| `longitude` | **Glottolog** (ingest) | `longitude` | the languoid's point coordinate |
| `confidence` | provenance | — | rides with whichever side supplied the row |
| `endangerment_status` | **curated** (pinakes) | — | Glottolog's AES ships in a different CLDF dataset |
| `retrieved_at` | provenance | — | rides with whichever side supplied the row |
| `source_url` | provenance | — | a non-Glottolog URL is a curated citation and is kept |
| `sources` | provenance | — | a non-Glottolog citation is curated and is kept |
| `wikidata_qid` | **curated** (pinakes) | — | the release publishes no QID — pinakes's anchor is its own |
| `glottocode` | **Glottolog** (ingest) | `glottocode` | Glottolog's own primary identifier |
| `license` | provenance | — | stored at admission; never re-derived |
| `curation_status` | structural | — | retirement marker, not corpus content |

**`data/source/lexicons/families.tsv`**

| Column | Authoritative side | Evidence in the languoid index | Note |
|---|---|---|---|
| `id` | structural | — | the lexicon row key |
| `name` | **Glottolog** (ingest) | `name` | Glottolog's languoid name |
| `parent_id` | **Glottolog** (ingest) | `parent_glottocode` | genealogy — the immediate parent family |
| `description` | **curated** (pinakes) | — | curated prose — the catalogue carries none |
| `taxonomic_level` | **Glottolog** (ingest) | `level` | Glottolog's languoid level |
| `region` | **Glottolog** (ingest) | `region` | Glottolog macroarea |
| `total_speakers` | **curated** (pinakes) | — | no speaker counts in the release |
| `language_count` | **curated** (pinakes) | — | derivable from the tree, but not published as a column |
| `license` | provenance | — | stored at admission; never re-derived |
| `wikidata_qid` | **curated** (pinakes) | — | the release publishes no QID |
| `source_url` | provenance | — | a non-Glottolog URL is a curated citation and is kept |
| `retrieved_at` | provenance | — | rides with whichever side supplied the row |
| `confidence` | provenance | — | rides with whichever side supplied the row |
| `sources` | provenance | — | a non-Glottolog citation is curated and is kept |
| `glottocode` | **Glottolog** (ingest) | `glottocode` | Glottolog's own primary identifier |
| `curation_status` | structural | — | retirement marker, not corpus content |

Rendered from `SPINE_FIELD_AUTHORITY` in
[`scripts/curated-spine-delta-report.ts`](../../scripts/curated-spine-delta-report.ts) and pinned
by `scripts/curated-spine-delta-report.test.ts`, so the reference and the audit cannot disagree
about which side owns a column.

## 10. Convergence QA gate & drift detection (US-008)

[`scripts/convergence-qa.ts`](../../scripts/convergence-qa.ts) is a single, network-free health
check that both projects run to catch schema / id drift **before** it reaches the shared graph.
Run it with `npx tsx scripts/convergence-qa.ts`. `buildConvergenceQA(lexiconsDir)` /
`detectDrift(lexiconsDir)` are pure; `writeConvergenceQA` / `runQA` do the filesystem side. The
artifact (`convergence-qa.json` + human-readable `convergence-qa.md`) lands in the gitignored
`build/corpus/convergence/` tree.

### 10.1 What it reports

| Signal | Meaning | Source |
|---|---|---|
| **id-overlap** | Nodes carrying a global anchor that overlaps pinakes-engine's identity space (the reconciliation dry-run's `matched`), plus pinakes-internal id-collision counts (`duplicateCsids`, `ambiguousPinakesIds`, unresolved edge endpoints) | export manifest (§7) + reconciliation report (§8) |
| **unreconciled rate** | `(ambiguous + likely-new) / nodes` — the share of exported nodes that will **not** collapse onto an existing node | reconciliation report (§8) |
| **provenance completeness** | Per node/edge family, the non-blank rate of each required provenance column | export coverage report (§4.3, US-006) |
| **schema drift** | The drift findings below | canonical schema (§5) + lexicon mapping (§6) + live headers |

### 10.2 What fails the gate

`runQA` exits non-zero (`1`) — `report.ok === false` — when **any** of three hard checks trips.
Since US-001 (data-population), the gate is the attribution / QA guard for scaled data, not just
a schema-drift check.

**1. Schema drift** — `detectDrift` returns any of:

- `schema-invalid` — `canonical-schema.json` no longer validates (`assertValidCanonicalSchema`);
- `mapping-invalid` — `lexicon-mapping.json` no longer validates (`assertValidLexiconMapping`);
  a **renamed canonical column** surfaces here as a mapping `target` pointing at a field that no
  longer exists;
- `canonical-column-missing` — a canonical **provenance** column the export writes disappeared;
- `unmapped-lexicon-file` — a `data/source/lexicons/*.tsv` on disk that is not in `contracts/lexicon-mapping.json`;
- `missing-source-column` — a mapped column that no longer exists in its live TSV header.

**2. Attribution** (`detectAttributionGaps`) — every **acquisition-imported** row must carry full
provenance. A row is imported iff its `wikidata_qid`-mapped cell is non-blank; each such row must
have a non-blank `source`, `source_url`, `retrieved_at`, and `confidence` (the columns are named
per file by `contracts/lexicon-mapping.json`, so this generalises across domains). It reads the deterministic **TSV projection** — *not* the canonical export, which
force-blanks `source_url`/`retrieved_at`. Files with no `wikidata_qid` mapping have no
imported rows (all curated seed) and are skipped. The projection is regenerated from the
Wikibase snapshot before this gate runs.

**3. Dedup / reconciliation regression** (`detectRegressions`) — a monotone ratchet against
`docs/reference/convergence-qa-baseline.json`. The gate fails if `duplicateCsids`,
`ambiguousPinakesIds`, `edgesWithUnresolvedEndpoint`, or reconciliation `ambiguous` climbs
**above** its committed ceiling. Scaled data may hold or lower these freely; a legitimate increase
is re-baselined deliberately — `npx tsx scripts/convergence-qa.ts --write-baseline` (or
`npm run convergence-qa:baseline`) — which is the reviewed act that keeps a bulk import from
silently regressing dedup. An absent baseline disables only this check.

The id-overlap / unreconciled / provenance-coverage numbers are still reported for humans but
never fail the build on their own (they drift gradually and belong to review). A directory is
treated faithfully as a *corpus*: only files actually present are checked for column drift, so a
mapped file being absent is **not** drift.

### 10.3 Running it in CI

The gate ships as [`.github/workflows/convergence-qa.yml`](../../.github/workflows/convergence-qa.yml),
which runs on every push / PR. Three jobs:

- **`convergence-qa`** (TS) — `npm run check`, `npx tsc -p scripts/tsconfig.json`, the whole
  vitest suite, `npm run check:contracts`, the roadmap and doc-link checks, then
  `npm run convergence-qa` (the gate; exits `1` on any of the three failures above).
- **`pinakes-service`** (Python) — ruff, mypy and pytest for `services/api`.
- **`pinakes-engine`** (Python) — `uv run ruff check .`, `uv run mypy src`, `uv run pytest` in
  `engine/`.

So a data change lands green only when **TS + Python** checks pass. Locally the equivalents are
`npm run convergence-qa` and the `engine` toolchain. The CLI prints a one-line
summary (`PASS`/`FAIL`, node count, id-overlap %, unreconciled %, and drift / attribution /
regression issue counts) and, on failure, one line per issue to stderr. The per-domain data
workflow that this gate guards is [`data-population-runbook.md`](../archive/data-population-runbook.md).
