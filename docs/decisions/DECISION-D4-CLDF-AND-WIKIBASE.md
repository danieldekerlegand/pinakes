# Decision D4 — ingest CLDF, adopt Wikibase, tier by licence at ingest

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

**Status:** Canonical decision, taken 2026-08-11. Both halves approved.
**Source:** `~/Development/rosetta/strategy/DECISIONS.md` D4 (+ finding F5), from the completed
prior-art sweep. This file is pinakes's in-repo record of it — the register is the
portfolio-wide ledger; this is the repo's own authority for what changes here and why.
**Tasklists:** `117`–`124` (+ the rewrite of `113` and the re-scope of `107`/`114`/`115`).

**TL;DR** — three changes, in dependency order:

1. **Licence tiering moves to ingest** (`117`). It is at publication today, which is a latent
   legal defect, not a design preference. This blocks everything else.
2. **Published CLDF datasets become the linguistics substrate** (`113`, `118`, `119`);
   hand-curation is retired into them and redirected to the **cross-domain lineage DAG**.
3. **Wikibase becomes the canonical store** (`120`–`124`); Neo4j/DuckDB become derived
   read-indexes and TSV becomes import/export only. A 2–3 month program with a measured
   go/no-go gate and a documented fallback.

---

## 1. What was actually decided

| | Decision | Consequence here |
|---|---|---|
| **D4(a) DATA** | Ingest the published CLDF corpora; reserve curation for the cross-domain lineage DAG | `113` rewritten, `118` + `119` authored, `107` corrected |
| **D4(b) STORE** | Wikibase canonical; Neo4j/DuckDB derived; TSV import/export only | Phase D: `120`–`124` |
| **F5 ⚠ CRITICAL** | Corpus tiering by licence must happen **at ingest**, not at publication | `117`, head of the chain |

---

## 2. D4(a) — retire hand-curation into ingest

**The finding.** Hand-curating 1,100 languages is the largest avoidable cost in this repo,
and the published alternatives are better resourced than we are:

| Dataset | Scale | Licence | Status here |
|---|---|---|---|
| **Glottolog** (CLDF) | ~8,600 language-level languoids inside ~26k total | `CC-BY-4.0` | adapter `107`, run `113` |
| **Grambank** (CLDF) | 195 features × 2,467 languoids (441,663 datapoints) | `CC-BY-4.0` (verified from the release's own `dc:license`, `118` US-1) | ✅ shipped in `118` US-2 — `categories/grambank.yml` on the `cldf-dump` adapter; `engine/docs/grambank-reconciliation.md` |
| **WALS** (CLDF) | 192 features × 2,600+ languages | `CC-BY-4.0` | ✅ shipped |
| **PHOIBLE** (CLDF) | 3,000+ languages | data `CC-BY-SA-3.0` (kept — the GPL-3.0 is on the *code* repo `phoible/dev`; split resolved in `118` US-1) | ✅ shipped |
| **Concepticon** | concept-set catalogue — 4,034 concept sets (v3.4.0) | `CC-BY-4.0` (the *curation* repo has no LICENSE at all; the CLDF **release**'s own `dc:license` settles it, `118` US-1) | ✅ shipped in `118` US-3 — `categories/concepticon.yml` on the `cldf-dump` adapter; reconciled against `words-base.tsv`, never written back; `engine/docs/concepticon-reconciliation.md` |
| **Lexibank / ABVD** (CLDF) | ≥500 languages | `CC-BY-4.0` (per-dataset) | ✅ shipped |
| **wiktextract / kaikki** | etymologies | `CC-BY-SA-3.0` ⚠ share-alike propagates | ✅ shipped |

**CLLD is the framework those datasets already publish through** — the presentation layer
pinakes has been rebuilding. That is not an argument to stop building the atlas; it is an
argument to stop building the *catalogue* underneath it.

**The measured case, from our own tree.** `docs/explanation/corpus-tier-report.md` shows the curation
spend is not buying provenance quality: **552 of 1,099** language rows and **0 of 543**
family rows are QID-anchored *and* reference-backed. Glottolog publishes that identity and
genealogy, maintained, with a release cycle.

**What curation is for instead.** The **cross-domain lineage DAG** — cuisine · religion ·
genetics · trade × language, temporally and geographically situated. No CLDF dataset, no
CLLD instance, and no other open project publishes it. It is pinakes's real differentiator
and is currently the least-resourced part of the corpus. `119` gives it a schema, a
coverage report, and a target for the first time.

**What is *not* retired.** Anything nobody publishes stays curated and is now a *known,
countable* set rather than an unbounded backlog: reconstructed proto-languages, historical
variants and dialect-level entries Glottolog does not carry, the language **range polygons**
(`109` — Glottolog publishes point coordinates, not boundaries; the pre-Phase-B 133/200 gap is now partially closed by the GeoJSON source),
and every curated field the ingest has no counterpart for.

**A correction found in the review.** `107` and the superseded `113` both stated Glottolog
is **CC-BY-SA-3.0**. It is **CC-BY-4.0** (`docs/explanation/ATTRIBUTION.md` already had it right).
Mis-stamping it share-alike would have propagated a duty the licence does not impose —
which is precisely the class of error §4 exists to prevent, in the opposite direction.

## 3. Sequencing D4(a)

```
117 (licence tiering at ingest)  ─┬─> 118 (Grambank + Concepticon specs) ─┐
106 ─> 107/108/109 (adapters) ────┴──────────────────────────────────────┴─> 113 (run) ─> 119 (retire + redirect)
```

`119` is deliberately separate from `113`: the ingest is reviewed *before* anything curated
is displaced, and the retirement is gated on a committed delta report that classifies every
curated row as **superseded**, **additive**, or **unmatched**.

---

## 4. ⚠ Licence tiering at ingest — the latent defect this closes

**This is the most important part of D4 and the only part that is a defect rather than an
improvement.** Licences propagate *through our own pipeline*: pinakes → lugh's training
corpus → trained models, and pinakes → insimul synthetic worlds. **Seshat is
`CC-BY-NC-SA-4.0`** (blocks commercial use); **Wiktionary-derived etymology is
`CC-BY-SA-3.0`** (share-alike). Neither obligation can be undone by a downstream filter
once a mis-stamped row has left the repo.

**Where enforcement sits now — verified on disk:**

- `contracts/egress-policy.json` names `ingest` as the primary enforcement point and
  `pack-construction` as the second, defence-in-depth gate.
- Every `data/source/lexicons/*.tsv` carries a stored per-row `license` value. Admission
  selects its tier before mapping/write-back; it does not infer a permissive value from the
  `source` citation.
- `engine/src/pinakes_engine/schema/license_gate.py` refuses an unregistered SPDX id, maps
  admitted records into `core`, `share-alike`, `non-commercial`, `unstamped`, or `unknown`, and
  carries the most restrictive endpoint licence onto linker-derived edges.
- `scripts/export-insimul-pack.ts` and the private lugh corpus-export cascade select on that
  stored tier and emit included/excluded tier tallies. Their publication filter is retained as
  a report-producing safety net, not the source of the decision.

The obligation attaches at admission because a downstream consumer cannot undo a mis-stamped
row after it reaches lugh's training corpus or insimul's synthetic worlds. The permissive core
(`public-domain` + `attribution`) is separate from the **share-alike overlay**; **non-commercial**
records remain quarantined from commercial redistribution; `unknown` is all-rights-reserved and
is never admitted for ordinary acquisition. That is `117`, and `113`, `114`, `118` and `122` all
depend on it.

---

## 5. D4(b) — Wikibase as the canonical store

> **✅ CUTOVER EXECUTED 2026-08-21.** Wikibase Suite **7.1.0** with QLever
> **v0.5.48** is canonical. At the cutover snapshot, the deterministic projection
> contained **19,055 nodes and 17,532 edges** across 17 node types and 8 edge types
> (36,587 projected records; manifest: `docs/reference/engine-export-manifest.json`).
> The store snapshot is the rebuild boundary, while TSV remains the portable import/export
> format. Rollback was rehearsed before this flip; its 90-day degraded-support boundary is
> recorded below.
>
> **✅ OUTCOME RECORDED 2026-08-18 — GO.** `120` stood the four-service stack up, loaded a
> corpus slice, measured it, and confirmed Wikibase as canonical with the numbers attached:
> [`DECISION-D4B-STORE-OUTCOME.md`](DECISION-D4B-STORE-OUTCOME.md). The Oxigraph fallback
> below was **not taken** and is retained as a live reversal (that record's §5 states the
> triggers, §7 its shape). Three measured findings bind the rest of the program: the
> **updater cannot be the bulk-import path** (1.54 changes/s vs 50×-faster write-then-rebuild,
> so `122` imports and rebuilds); **SPARQL is never on the atlas read path** (QLever loses 3
> of 4 read benchmarks, which makes `123`'s derived read-indexes load-bearing rather than
> optional); and the **backup obligation starts at `124`**, not before — until the authority
> flips, the whole store is reconstructible from TSV by re-running `122`. Evidence:
> [US-1](../explanation/wikibase-assessment-us1.md) · [US-2](../explanation/wikibase-assessment-us2.md).

**Why.** Wikibase natively models **statements + qualifiers + references + ranks**, so
*"true at time T, place P, per source S"* is a **primitive** rather than a TSV convention
every reader has to reconstruct. Two competing classifications from two sources become two
ranked statements instead of a resolution the corpus has to bake in and lose. The
provenance quartet that rides on every row today becomes a reference block on the statement
it actually supports. And the `117` licence tier becomes a queryable attribute at statement
granularity rather than a per-row approximation.

**Proven in this exact domain**, which is why the risk is adoption rather than research:
**FactGrid**, **Enslaved.org**, **Rhizome ArtBase**, plus a peer-reviewed
CIDOC-CRM-over-Wikibase modelling method to follow rather than reinvent.

**The honest costs — encoded in the tasklists, not discovered during them:**

- A **four-service stack** (MediaWiki + relational backing store + triplestore query service
  + updater), which Wikibase's own guidance says may demand dedicated sysadmin attention.
- An **inherited migration**: the Blazegraph-era query service is end-of-life, the WDQS
  graph split went live **2025-05-09**, and the legacy endpoint sunset in **Dec 2025** — a
  new deployment lands on QLever-era tooling, not on what most tutorials assume.
- Realistically a **2–3 month program** across five tasklists. Sizing it as a sprint is how
  this fails.

**The documented fallback**, a legitimate outcome and not a failure: **Oxigraph**
(Apache-2.0, single binary, no updater, no MediaWiki) with the Wikibase **data model**
replicated on top. pinakes keeps statements/qualifiers/references/ranks and loses the
curation UI and the ecosystem tooling. `120` recorded the GO outcome; the fallback remains documented.

### The program

| # | Tasklist | Delivers | Gate |
|---|---|---|---|
| `120` | assessment + ops gate | the stack stood up for real, measured import/query numbers, the **go / fallback decision with numbers attached** | ✅ **passed — GO** ([outcome](DECISION-D4B-STORE-OUTCOME.md)) |
| `121` | property ontology | canonical-schema → items/properties/qualifiers/references/ranks, csid identity preserved, licence tier queryable | ✅ shipped — round-trip proof on a deliberately hard slice |
| `122` | corpus import | idempotent, resumable, re-runnable import with a **completeness proof that fails loudly** | ✅ shipped — store statements, references and tiers preserved |
| `123` | derived read-index rebuild | Neo4j + DuckDB rebuilt from the store, reproducibly; atlas read path unchanged and no slower | ✅ shipped — benchmarked against the `120` baseline |
| `124` | cutover | writes go to the store; TSV becomes import/export only; every doc that states the authority is corrected | ✅ shipped 2026-08-21 — rollback rehearsed before the flip |

### Rollback boundary (124 US-1)

The point of no return is the first admission of a write that exists only as a
statement-level Wikibase feature: a qualifier, reference block, or rank with no
lossless representation in the legacy TSV row. Until that point, the store can be
projected to TSV and the pre-cutover build can be run from the projection. After it,
rollback remains supported for **90 days after the cutover**, but it is a degraded
rollback: the TSV projection is still valid for identity, row provenance, and licence,
while statement references, qualifiers, and ranks must be retained in the store audit
snapshot and reconciled manually before restoring the store.

The escape hatch is exercised by `bun run wikibase:rollback -- <store-snapshot> <tsv-dir>`;
the hermetic rehearsal and its round-trip assertions live in
`scripts/wikibase-rollback.test.ts`. The command is deterministic and reports every
store-only field rather than silently discarding it. No Wikibase entities are deleted by
rollback; the known-good store is restored, then Neo4j and DuckDB are rebuilt from the
validated TSV projection or restored store snapshot.

**What does not change across the migration:** the `cs:` id-space stays stable and
QID-anchored (it is shared data — with lugh and the client — so changing it is a corpus
migration, not a refactor); provenance still rides on every claim; the `117` tier is still
stamped at admission and still gates every export; and `chief/91`/`102`'s citable DOI
snapshots keep working, now fed from the store.

**What `124` deliberately changed:** the former TSV-first authoring invariant is retired.
`data/source/lexicons/*.tsv` is now a deterministic import/export projection, while Wikibase
is the authority for admitted statements and their references, qualifiers, ranks and licence
tiers. The updated agent guidance and architecture documents name this order explicitly.

---

## 6. Related

- `~/Development/rosetta/strategy/DECISIONS.md` — the portfolio decision register (D4, F5).
- [`ROADMAP.md`](../../ROADMAP.md) — Phases B and D carry these rows.
- [`docs/explanation/ATTRIBUTION.md`](../explanation/ATTRIBUTION.md) — per-source licences and the redistribution
  partition (rewritten by `117` US-3 to describe ingest-time tiering).
- [`contracts/egress-policy.json`](../../contracts/egress-policy.json) — the enforcement point
  `117` re-points.
- [`engine/docs/sources-linguistic.md`](../../engine/docs/sources-linguistic.md) — the vetted
  CLDF source candidates.
- [`DECISION-D4B-STORE-OUTCOME.md`](DECISION-D4B-STORE-OUTCOME.md) — **the §5 outcome**:
  GO, with the `120` measurements as evidence and the Oxigraph fallback kept live.
