# Decision D4(b) outcome — Wikibase is confirmed canonical; the Oxigraph fallback is retained, not taken

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** pinakes

**Verdict:** **GO — Wikibase becomes the canonical store**, as
[D4(b)](DECISION-D4-CLDF-AND-WIKIBASE.md) §5 proposed, now on measured evidence rather
than on the argument alone. `121`–`124` proceed as written, with **three conditions**
(§6) that the measurements make non-optional. The **Oxigraph fallback is not taken**,
and is deliberately kept *live* rather than archived: §7 states its shape, and §5 states
the conditions that would flip to it.

**Asked by:** `chief/120-wikibase-assessment-and-ops-gate` US-3. D4(b) took the *store*
decision on 2026-08-11 and explicitly left one question open — **not** whether the
statement model is better, but whether pinakes can carry the operational load of a
four-service stack. `120` US-1 and US-2 measured it. This file is the answer, with the
numbers attached, so the whole Phase-D program is gated on evidence rather than on
recollection.

**Scope.** This decides the **substrate outcome** only. The ontology question was
decided separately and is untouched — CIDOC-CRM is DECLINED as pinakes's canonical model
([`DECISION-ONTOLOGY-CIDOC-CRM.md`](DECISION-ONTOLOGY-CIDOC-CRM.md)), so `121` follows
the modelling *method* without adopting the class vocabulary. No corpus change and no
schema change follow from this file.

---

## 1. The evidence, in one table

Measured by [`infra/measure-wikibase.sh`](../../infra/measure-wikibase.sh) and
[`infra/measure-wikibase-us2.sh`](../../infra/measure-wikibase-us2.sh); reported in full
in the [US-1](../explanation/wikibase-assessment-us1.md) and
[US-2](../explanation/wikibase-assessment-us2.md) reports.

| Question the gate asked | Measured | Reading |
|---|---|---|
| Does the four-service stack stand up reproducibly, on non-EOL tooling? | Cold start **6.7 s** (US-1, fresh volumes) / **13.4 s** (US-2); QLever v0.5.48, not the Blazegraph-era WDQS image | **Yes** |
| Does a write round-trip through both surfaces? | write → MediaWiki API **0.058 s**; write → SPARQL **2.079 s** | **Yes** |
| What does it cost to run? | **682 MiB** resident across four services and **283 MB** on disk at slice scale (1,752 items); MariaDB is 280.6 MB of that, 135× the 2.07 MB triple index that answers the queries | **Affordable** |
| Can it absorb the corpus? | 1,752 items + 5,360 edges + **16,081 statements** in **135.9 s** — 20.95 items/s, 118.3 statements/s, 24.46 API edits/s | **Yes** |
| Can the *updater* absorb it? | **1.54 changes/s**, flat — 944 s to drain what the writer produced in 136 s | **No — see §6.1** |
| Is there a path that can? | Bulk RDF export + QLever reindex: **18.7 s** for the same 88,641 triples — **50×** faster | **Yes** |
| Does the statement model earn the stack? | The PIE-homeland case: 4 competing claims kept with place, time, source and rank; exactly 1 truthy answer; 2 deprecated claims still addressable — against a **blank** `families.tsv` `region` cell and **0** linking edges today | **Yes — §3** |
| Does it make the atlas faster? | No. DuckDB wins every question by 1.6×–35×; Neo4j beats QLever 5.6× on the geo filter and 21× on the lineage join; QLever wins only the ancestry closure, 2.2× | **No — §4** |

Extrapolated to full scale (linear, from US-2 §2 — order-of-magnitude, not a sizing
commitment):

| | Today's corpus (6,849 nodes) | Post-`113` substrate (~31,000 nodes, projected) |
|---|---:|---:|
| Statements | ~48,000 | ~1,100,000 |
| Writer (API edits) | ~6 min | ~33 min |
| Updater, incremental | ~93 min | ~8.8 h |
| **Bulk export + reindex** | **~1 min** | **~20 min** |
| MariaDB on disk (≈160 kB/item) | ~1.1 GB | ~5 GB *(a floor — revision blobs grow with statements per item, and Grambank/PHOIBLE feature matrices are statement-dense)* |

## 2. Why GO

The gate's question was operational load, and the load is ordinary: four containers,
under 700 MiB resident, a few gigabytes of disk at projected full scale, and a cold start
in seconds. Wikibase's own guidance warns the stack "may demand dedicated sysadmin
attention"; what was measured is a deployment a single developer brings up with one
command and rebuilds from scratch in about twenty minutes. That warning is about running
Wikibase as a public service, which §6.3 makes an explicit non-goal for `121`–`123`.

The **inherited migration risk that D4(b) flagged is spent, not pending.** The
Blazegraph-era query service is end-of-life and the legacy WDQS endpoint sunset in
December 2025; that is precisely why US-1 deployed QLever v0.5.48 and wrote its own small
update consumer. The deployment already sits on the far side of the migration most
tutorials have not yet crossed. What remains is *upgrade* risk, which §5 makes a reversal
trigger.

**The modelling case is proven on a real corpus failure, not in the abstract.** §3.

**What Oxigraph would save is small, and what it would cost is load-bearing.** It saves
three containers and roughly 490 MiB of resident memory. It costs the curation UI, the
MediaWiki revision history, and the ecosystem tooling (QuickStatements, OpenRefine
reconciliation, WikibaseIntegrator) — and D4(a) has just *redirected pinakes's remaining
hand-curation into the cross-domain lineage DAG*, which is the one part of the corpus a
human authors row by row. A store with no authoring surface sends that work back to
editing TSVs by hand, which is the status quo D4 exists to leave. The 280 MB of MariaDB
is not overhead; it is the curation-provenance feature being bought.

## 3. The modelling case, made concrete

`data/source/lexicons/urheimat-hypotheses.tsv` carries four competing Indo-European
homeland hypotheses, each with its own place, time window, sources and consensus level.
`families.tsv` gives each family exactly one `region` column, so the `indo_european` row's
`region` is **blank** — the corpus resolves the disagreement by dropping the fact — and
the canonical export emits **zero** edges connecting any hypothesis to the family it is
about (counted by [`infra/wikibase-statement-model.py`](../../infra/wikibase-statement-model.py),
not asserted).

Modelled as four ranked statements on one item, each qualified by place and time window
and carrying its own reference block, three things are simultaneously true and each is
verified by a SPARQL query in that script: the truthy projection returns **exactly one**
answer (the Pontic-Caspian Steppe), the full statement model returns **all four** with
place, time, consensus and source, and the two deprecated claims **stay addressable** by
rank. That is *"true at time T, in place P, per source S"* as a primitive.

A second, unlooked-for instance turned up in the read benchmark: the lineage join returns
150 rows from QLever and DuckDB but 149 from Neo4j, because `cultural-lineages.tsv` holds
two distinct rows for *French INFLUENCED_BY English* (`lc-001`, `lc-077`) and the Neo4j
load merges them, discarding the second row's provenance. Wikibase keeps two statements
with two reference blocks. The store found a provenance loss the current stack was
silently taking.

## 4. Why the read-benchmark loss does not decide against it

QLever loses three of four questions, and it loses the cross-domain lineage join — the
very query D4 argues Wikibase models better — by 21× to Neo4j. Taken at face value that
looks like a reason to stop. It is not, for one architectural reason: **Phase D never
puts SPARQL on the atlas read path.** `123` rebuilds Neo4j and DuckDB *from* the store as
derived read-indexes, with the atlas read path "unchanged and no slower". The benchmark
QLever loses measures a path the design does not use.

Two honest qualifications on that:

- It makes `123` **load-bearing rather than optional**. If `123` cannot deliver a
  reproducible rebuild, the atlas would have to serve from SPARQL, and these numbers then
  decide the question in the opposite direction. §5 makes that a reversal trigger.
- The benchmark's own caveats limit what it proves either way. The corpus's genealogy is
  **shallow** — at most 4 hops — so the closure benchmark measures 1,099 shallow
  traversals, not deep-traversal scaling; and 497 ms of QLever's 713 ms labelled-join time
  is one badly-planned join against a 5-item vocabulary, which an atlas would cache away.
  If `113` lands Glottolog's full taxonomy the comparison must be re-run.

The claim this record makes is therefore narrow and matches the evidence: Wikibase is
adopted for **modelling and curation**, and explicitly **not** for read performance.

## 5. What would reverse this

Stated once, so the question closes rather than being re-argued at each tasklist. Any one
of these flips the decision to the §7 fallback:

| # | Trigger | How it would be detected |
|---|---|---|
| R1 | **`123` cannot deliver a reproducible rebuild of Neo4j + DuckDB from the store**, so the atlas would have to serve reads from SPARQL | `123`'s own gate. The §4 numbers then decide against the stack. |
| R2 | **The curation UI goes unused.** If, a quarter after `124`, no human has authored through the Wikibase UI, Oxigraph loses nothing that is being used and three containers stop paying for themselves | Count non-bot edits in RecentChanges. Measurable, not a judgement call. |
| R3 | **The store must become a public, on-call service** before the program ends — i.e. the §6.3 non-goal is broken | Any requirement to expose the MediaWiki or SPARQL endpoint beyond the developer deployment. |
| R4 | **The QLever-era path breaks or diverges** — a Wikibase Suite release drops it, or the upstream updater story lands somewhere incompatible with `infra/wikibase-updater.py` | Re-run `measure-wikibase.sh` on the upgrade; US-1 already requires that before a digest bump. |
| R5 | **Cost diverges from the extrapolation by more than 5×** — MariaDB footprint or `122` import wall-clock | `122`'s completeness proof reports both against the §1 table. |

Nothing on that list is *read latency* on its own. QLever being slower than DuckDB is an
input this decision has already priced in, not a new fact.

## 6. The ops burden being accepted

### 6.1 The updater is demoted to a steady-state trickle — a condition, not a note

The updater sustains **1.54 changes/s** against the writer's **24.46 edits/s**. This is a
throughput ceiling, not degradation: it was flat at 1.59 and 1.54 changes/s over the
first and second halves of the drain. Write-then-rebuild produces the same 88,641 triples
**50× faster** (18.7 s vs 944.2 s), and produces them from the *same* projection module —
[`infra/wikibase_rdf.py`](../../infra/wikibase_rdf.py) is shared by the updater and the
bulk exporter precisely so a rebuilt index cannot silently disagree with an incremental
one. **`122` must import and then rebuild.** Keeping that module single-implementation is
a standing constraint on `122`–`124`.

### 6.2 Who runs the four services

Nobody is on call, and this record accepts that rather than papering over it. pinakes is
a single-maintainer repo; the deployment is **developer-operated and local-first**
([`infra/wikibase-compose.yml`](../../infra/wikibase-compose.yml), pinned digests, one
command). The reason that is a defensible posture is a property of the program, not
optimism:

**Before `124` flipped the authority, the entire store was disposable.** `122` was required to
be idempotent, resumable and re-runnable while TSV was the source, so total loss of all four
services cost an import run — about 6 minutes at today's scale,
about 33 minutes post-`113` — and costs **no data**. There is nothing to back up during
`121`–`123`.

**That changes at `124`, and only at `124`.** Once writes go to the store, MariaDB holds
the MediaWiki revision history, which is the one thing in the stack that is *not* derived
and *not* reconstructible from TSV. QLever is derived (rebuild from export), the updater
is stateless but for a checkpoint file, and MediaWiki's volumes are config. So `124`
acquires exactly one new operational obligation: **a real backup of the MariaDB volume**,
with a documented restore, rehearsed alongside the rollback `124` already requires. This
record makes that a `124` deliverable rather than something discovered after the flip.

### 6.3 Non-goal, stated so it can be violated visibly

The store is **not** a public service for the duration of `121`–`123`. Making it one is
reversal trigger R3, because a publicly-exposed MediaWiki is where the "dedicated
sysadmin attention" warning actually applies — patching, spam, account management, abuse
filtering — and none of that was measured here.

### 6.4 Failure modes, from what actually broke

Each of these was found by measurement in US-2, and each was invisible from inside the
incremental path alone:

| Failure mode | Why it is the dangerous one | Detection | Remedy |
|---|---|---|---|
| **The query service silently diverges from MariaDB** | It is a *derived* store that keeps answering — wrongly. Two of the five US-2 defects were this. A `DELETE WHERE` following truthy triples into a neighbouring entity deleted another item's data | Compare `wikibase-export-rdf.py`'s triple count against QLever's | **Rebuild, never repair in place** (`wikibase-rebuild-qlever.sh`) |
| **Updater backlog** | At 1.54 changes/s a bulk write outruns it 16×, and the checkpoint is the only thing between a backlog and silent loss — the original updater read the newest 100 RecentChanges rows and discarded the rest, against a peak observed backlog of 1,364 | [`infra/wikibase-wait-drain.py`](../../infra/wikibase-wait-drain.py) — checkpoint rcid vs newest rcid. **A flat triple count is not drain completion**; the updater pauses on QLever 429s | Rebuild rather than wait |
| **Date-precision coercion** | Wikibase's year-precision `+1492-00-00T…` is not valid `xsd:dateTime`; untyped or `xsd:gYear` values make every temporal `FILTER` miss, and the query returns fewer rows rather than an error | Row-count assertions in the read benchmark | Munge to `-01-01` as Wikidata's own exporter does (in `wikibase_rdf.py`) |
| **Compose resolves relative bind mounts against `infra/`** | A rebuild seeded from a relative path mounts an empty directory, serves an empty store, and reads as a *very fast* rebuild | Row counts, again | `${PWD}`-anchored paths |
| **amd64-only Wikibase Suite manifest** | Wikibase Suite 7.1.0 runs under emulation on Apple Silicon (the other three services are native arm64) | Observed in US-1, declared in Compose | Accepted, recorded, not hidden behind a portability claim |

The pattern across all five is one thing: **the read surface is derived, and a derived
store fails by answering plausibly.** Every check above is a row count or a triple count,
because that is the only class of check that catches this.

## 7. The fallback, kept live

Not taken, and kept cheap to take. If any §5 trigger fires, "replicate the Wikibase data
model on Oxigraph" means the following for pinakes — and most of it already exists.

**How the model is represented.** Unchanged. The Wikidata-shaped namespace family that
[`infra/wikibase_rdf.py`](../../infra/wikibase_rdf.py) already emits *is* the fallback's
data model: `p:` from item to statement node, `ps:` for the statement value, `pq:` for
qualifiers, `pr:` + `prov:wasDerivedFrom` for reference blocks, `wikibase:rank` with
`PreferredRank`/`NormalRank`/`DeprecatedRank`, and `wdt:` carrying only best-ranked claims
so a deprecated claim stays queryable without polluting the truthy projection. It is
already rooted on the deployment's own concept URI rather than on `wikidata.org`. Every
query in §3 and in the US-2 benchmarks would run unchanged.

**What the swap costs, mechanically.** That module has **no MediaWiki dependency** — it
is a pure entity-JSON → N-Triples projection. `wikibase-load-slice.py` already builds
Wikibase entity-JSON payloads from TSV before it POSTs them. The fallback path is
therefore: build the payloads, skip the API, mint statement ids locally in place of
MediaWiki's GUIDs, project, load into Oxigraph. **Keeping `wikibase_rdf.py` free of
MediaWiki dependencies is a standing condition** of this decision, because it is what
keeps the reversal a load-swap instead of a rewrite.

**What is lost, stated plainly:** the curation UI (the lineage DAG returns to hand-edited
TSV or needs a bespoke authoring tool built); the MediaWiki edit history and its
per-revision attribution; the ecosystem tooling — QuickStatements, OpenRefine
reconciliation, WikibaseIntegrator — and with it the ability to follow FactGrid,
Enslaved.org and Rhizome ArtBase's operational practice rather than invent it.

**What is gained:** one Apache-2.0 binary instead of four services, no updater and so no
divergence class (§6.4 rows 1–2 disappear entirely), no MariaDB and so no ~5 GB revision
store and no backup obligation, and native arm64.

**How `121`–`124` change shape under the fallback:**

| | Under the fallback |
|---|---|
| `121` property ontology | **Unchanged.** It is a mapping onto the data model, and the data model is the same one. |
| `122` corpus import | **Simpler.** A direct RDF load replaces the API write path, so the 24.46 edits/s ceiling and the whole updater question vanish. The completeness proof stays. |
| `123` derived read-index rebuild | **Unchanged**, and unchanged is the point — it is what makes §4 not decide the question. |
| `124` cutover | **Changed materially.** There is no MediaWiki API to write to, so either an authoring surface is built or TSV stays the authoring surface and "canonical store" means canonical *derived* store. This is the one row where the fallback is genuinely worse, and it is the row R2 exists to test in advance. |

## 8. Related

- [US-1 report](../explanation/wikibase-assessment-us1.md) — the stack, its pinned versions, the
  query-service choice and its evidence links.
- [US-2 report](../explanation/wikibase-assessment-us2.md) — the corpus slice, import throughput,
  the read benchmarks, and the statement-model case.
- [Decision D4](DECISION-D4-CLDF-AND-WIKIBASE.md) §5 — the decision this closes.
- [Decision — CIDOC-CRM DECLINED](DECISION-ONTOLOGY-CIDOC-CRM.md) — the separate ontology call.
- [`infra/README.md`](../../infra/README.md) — what each script does and the things that bite.
- [`ROADMAP.md`](../../ROADMAP.md) — Phase D carries the five rows this gates.
