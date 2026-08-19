# Decision — CIDOC-CRM is DECLINED as pinakes's canonical model (crosswalk retained)

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** pinakes

**Verdict:** **DECLINE** — measured, not assumed. CIDOC-CRM does not become pinakes's
canonical node/edge model, and pinakes's schema is not restated as a CRM profile.
A **non-normative crosswalk** (§7) is kept so the door stays open as an *export
projection*, and CRMinf's vocabulary is borrowed for **naming** the attributes
`115` adds (§6).

**Asked by:** the 2026-08-13 portfolio scan, on `115-canonical-schema-v1-2` US-0 —
*"this tasklist extends a canonical schema; check first whether a standard one already
exists."* The scan was right to ask: authoring a schema without checking for a standard
is the exact failure the portfolio review exists to catch. This file is the answer, so
the question closes rather than being re-proposed at every scan.

**Scope of the verdict.** This decides the **ontology** only. The **substrate** question
was already decided and is untouched: Wikibase, per
[D4(b)](DECISION-D4-CLDF-AND-WIKIBASE.md) §5, which the same scan independently
confirmed (FactGrid, Lingua Libre, enslaved.org, Qichwabase all run domain Wikibases).

---

## 1. What was assessed

**CIDOC-CRM** — the ISO 21127 conceptual reference model for cultural heritage, the
`7.1.x` release family, plus the extensions that matter here: **CRMinf** (the
Argumentation Model), **CRMsci**, **CRMgeo**, **CRMdig**, **LRMoo**. Its stance is
**event-centric**: entities relate to one another *through* events and activities
(`E5 Event`, `E7 Activity`, `E13 Attribute Assignment`), rather than through direct
binary relations.

Assessed against it: the 21 node types and 21 edge types declared in
[`contracts/canonical-schema.json`](../../contracts/canonical-schema.json) `1.3.0`,
weighted by the **row counts actually in the committed export**
([`docs/reference/engine-export-manifest.json`](../reference/engine-export-manifest.json)
— 6,849 nodes across 17 node types, 5,836 edges across 8 edge types). Weighting by real
counts matters: a mapping that covers 15 of 21 *type names* but misses the four largest
*populations* is not a mapping.

---

## 2. Node types — what maps, what does not

| pinakes type | rows | CRM class | Fit |
|---|---:|---|---|
| `place` | 1,213 | `E53 Place` | ✅ clean |
| `language` | 1,099 | `E56 Language` | ✅ clean |
| `archaeological-culture` | 286 | `E4 Period` | ✅ clean — established CRM practice |
| `battle` | 53 | `E7 Activity` | ✅ clean |
| `urheimat-hypothesis` | 24 | `E89 Propositional Object` / CRMinf `I4 Proposition Set` | ✅ clean, and a genuinely good fit |
| `culture` | 341 | `E4 Period` *or* `E74 Group` | ⚠️ two incompatible readings, CRM picks neither |
| `art-tradition` | 237 | `E55 Type` / `E4 Period` | ⚠️ same ambiguity |
| `writing-system` | 115 | `E55 Type` | ⚠️ no dedicated class (`E56 Language` has no script sibling) |
| `cuisine` | 101 | `E55 Type` | ⚠️ catch-all |
| `literary-tradition` | 62 | `E55 Type` / `E4 Period` | ⚠️ catch-all |
| `myth-motif` | 61 | `E89 Propositional Object` | ⚠️ lossy |
| `trade-good` | 59 | `E55 Type` | ⚠️ catch-all |
| `religion` | 20 | `E55 Type` / `E74 Group` | ⚠️ two readings |
| `ingredient` | **2,208** | — | ❌ no class; degrades to a bare `E55 Type` that asserts nothing |
| `language-family` | **636** | — | ❌ **no class** — see §3 |
| `deity` | 230 | — | ❌ `E21 Person` is scoped to *"real persons who live or are assumed to have lived"*; no divine-figure class exists |
| `migration-route` | 104 | — | ❌ `E9 Move` is an *event*; a route as a persistent entity has no class |

**By population: 39.1% clean · 14.5% ambiguous-or-lossy · 46.4% unexpressible.**
The single largest node type in the corpus (`ingredient`, 2,208 rows) and the second
(`language-family`, 636) are both in the unexpressible column.

Declared but not yet exported: `asset` maps cleanly (`E73 Information Object` /
`E36 Visual Item` — CRM's home turf), and `character` / `building` / `business` map
*structurally* onto `E21 Person` / `E22 Human-Made Object` / `E74 Group` — but those rows
are **synthetic Insimul-world entities**, and CRM asserts real-world referents throughout.
It has no fiction-or-simulation modality, so the structural fit would be an assertion CRM
means as true about the world.

---

## 3. Edge types — the load-bearing failure

CRM's relation vocabulary is about *things, actors and events*. pinakes's is about
**lineage and correspondence between abstractions** — languages, families, traditions,
cuisines. There is no overlap where the corpus is heaviest.

| pinakes edge | rows | CRM property | Fit |
|---|---:|---|---|
| `cognate-with` | 1,739 | — | ❌ none |
| `descended-from` | 1,683 | — | ❌ none — see below |
| `derived-from` | 1,259 | — | ❌ `P130 shows features of` is similarity between `E70 Thing`s, not derivation between types |
| `borrowed-from` | 660 | — | ❌ none |
| `syncretized-with` | 242 | — | ❌ none |
| `influenced-by` | 103 | `P15 was influenced by` | ⚠️ only after reification — `P15`'s domain is `E7 Activity`, and pinakes's endpoints are types and groups, not activities |
| `absorbed-into` | 103 | — | ❌ none |
| `split-from` | 47 | — | ❌ none |

**5,733 of 5,836 exported edges (98.2%) have no CIDOC-CRM property at any domain/range.**
Zero have one usable without reification.

**The specific trap.** `E56 Language` is a subclass of `E55 Type`, and the only
type-to-type relation CRM offers is **`P127 has broader term`** — a *thesaurus* broader/
narrower relation. Using it for `descended-from` would encode **phylogenetic descent as
taxonomic subsumption**. Those are different claims: Latin is not a *broader term* than
Spanish, it is its *ancestor*, and the corpus's Datalog rules reason over the difference.
This is not a cosmetic mismatch — it silently corrupts 1,683 edges (28.8% of the corpus)
into a claim nobody made, and it is precisely the "forced fit is worse than a fitted
schema of your own" case the tasklist named.

---

## 4. The probabilistic case — CRMinf, tested specifically

This is the load-bearing check, because a probabilistic edge is where a heritage ontology
is least likely to fit — and it is exactly what `115` exists to carry: lugh `210` feeds a
trained Scallop edge-scorer's probabilities back onto `inferred:<linker>` edges (minted by
[`engine/src/pinakes_engine/ontology/linker.py`](../../engine/src/pinakes_engine/ontology/linker.py),
never curated in TSV).

**CRMinf has the right shape, and that must be said plainly.** Its `I5 Inference Making`
(an activity) → `J2 concluded that` → `I2 Belief` → `J4 that` → `I4 Proposition Set` chain
models *"reasoning run R concluded proposition P"* natively. That is a real, principled
home for the **reasoning-scope marker**, and it is better thought through than anything
invented here. Its influence on naming is kept (§6).

**Two findings sink it as the carrier:**

1. **No interoperable probability.** `I6 Belief Value`'s standardized vocabulary is
   qualitative — `true` / `false` / `unknown`. The specification allows other value
   systems but standardizes none, so a soft `[0,1]` model probability has **no
   interoperable encoding**: two CRMinf implementations would represent it differently
   and neither would be wrong. Adopting the standard therefore buys no interoperability
   for the one value this tasklist exists to carry. It would have to be bolted on as an
   `E54 Dimension` — i.e. a local convention, wearing a standard's namespace.
2. **Reification is a carrier change, not a schema change.** One probabilistic edge
   becomes `I5 Inference Making` + `I2 Belief` + `I4 Proposition Set` + `I6 Belief Value`
   + the reified relation — **five or more resources per edge**. The carrier being
   extended here is one TSV row with `:START_ID`/`:END_ID`/`:TYPE`, imported by
   `neo4j-admin import` **without transformation** (the invariant in
   [`docs/reference/canonical-schema.md`](../reference/canonical-schema.md)). Expanding
   5,836 edges into ~30,000 resources changes the carrier, the importer, the Datalog
   materialization and every consumer — to express two values that fit in two columns.

---

## 5. What pinakes needs that CIDOC-CRM does not express

1. **Type-level lineage** — descent, splitting, merging and absorption *between
   abstractions*. CRM models the lineage of things and events; `P127 has broader term` is
   taxonomy, not phylogeny (§3). This is not incidental: D4(a) makes the **cross-domain
   lineage DAG** pinakes's differentiator and the thing hand-curation is redirected *onto*.
2. **Linguistic correspondence** — `cognate-with`, `borrowed-from`. CIDOC-CRM has no
   comparative-linguistics vocabulary at all; that lives in CLDF/Glottolog, which pinakes
   already ingests (D4(a)).
3. **A continuous probability on a relation**, without reification (§4).
4. **A trust tier on the row** — `curated` / `auto-admitted` / `quarantine` / `inferred`
   ([`contracts/trust-tier.ts`](../../contracts/trust-tier.ts)). CRM's nearest device,
   `E13 Attribute Assignment`, records *who asserted what when*, not an admission tier.
5. **A licence tier at claim granularity** (`117`, F5). `E30 Right` / `P104 is subject to`
   attach rights to things, not to statements.

---

## 6. Verdict, and why not PROFILE-OVER

**DECLINE.** Not ADOPT: 46.4% of nodes and 98.2% of edges have no expression (§2, §3), and
the one relation that does map corrupts the claim (§3).

**Not PROFILE-OVER either**, which is the harder call, since a constrained profile is
koine's usual posture toward a standard. A profile *constrains* — every class a subclass,
every relation a subproperty of something the standard already has. Here there is nothing
to subclass for the corpus's core: `language-family` has no parent class, and
`descended-from` / `cognate-with` / `borrowed-from` / `derived-from` (5,341 edges, 91.5%)
have no parent property. A "profile" that must introduce a new class and six new
properties to carry 91.5% of its own content is a **fork wearing the standard's
namespace** — it inherits CRM's constraints and conformance expectations while conforming
to almost none of it, and it misleads every reader who sees the `crm:` prefix. That is
worse than either honest option.

**Adopting nothing does not mean learning nothing.** Kept from this assessment:

- **CRMinf's naming discipline.** `115` US-1's reasoning-scope marker is named and
  documented after `I5 Inference Making` — *the activity that produced the belief* — so a
  future CRM projection is mechanical rather than interpretive. The distinction CRMinf
  draws between a **belief** and the **inference-making that produced it** is the same
  distinction `115` draws between the learned probability and the curated `confidence`
  column, and it is drawn here on purpose.
- **The crosswalk in §2/§3**, non-normative. It is documentation, not a contract: nothing
  in `contracts/canonical-schema.json` carries a `crm:` term, and nothing validates
  against CRM.

---

## 7. Re-open triggers — the conditions, stated once

This is DECLINED **as the canonical model**, not forbidden. Re-open only on one of these,
and re-open as an **export projection** — a view emitted alongside the TSV — never as a
change to the canonical schema:

- **pinakes publishes into a heritage aggregator** (Europeana, ARIADNE) that requires CRM
  ingest. Then §2/§3's crosswalk becomes an export mapping over the 39.1% that maps
  cleanly, and the rest is published as extension terms with the loss documented.
- **`121-wikibase-property-ontology`** follows the peer-reviewed CIDOC-CRM-over-Wikibase
  modelling *method* (D4(b) §5 already names it as prior art to follow). Following the
  method is not adopting the ontology; `121` may reuse CRM's statement/qualifier/reference
  patterns while §6's verdict on the class and property vocabulary still stands.
- **CRMinf standardizes a numeric belief value.** That removes finding §4.1 — though not
  §4.2 — and this file should be re-read rather than re-derived.

Absent one of those: **do not re-propose CIDOC-CRM.** The evidence is in §2–§5 and the
numbers are reproducible from
[`docs/reference/engine-export-manifest.json`](../reference/engine-export-manifest.json).

---

## 8. Related

- [Decision D4 — ingest CLDF, adopt Wikibase, tier by licence at ingest](DECISION-D4-CLDF-AND-WIKIBASE.md)
  — §5 decides the *substrate*; this file decides the *ontology*. They are independent and
  both stand.
- [Canonical Node/Edge Schema](../reference/canonical-schema.md) — the model that was assessed.
- [`contracts/canonical-schema.json`](../../contracts/canonical-schema.json) — its machine-readable source.
- [`engine/docs/prior-art.md`](../../engine/docs/prior-art.md) — the earlier sweep that listed
  CIDOC-CRM as *"named but not independently verified"*. This file verifies it.
