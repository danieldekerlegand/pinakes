# Wikibase property ontology — the canonical schema as statements

> **Status:** Current · **Updated:** 2026-08-19 · **Owner:** pinakes

**Machine-readable source of truth:** [`contracts/wikibase-mapping.json`](../../contracts/wikibase-mapping.json)
(typed + validated by [`contracts/wikibase-mapping.ts`](../../contracts/wikibase-mapping.ts),
pinned by `contracts/wikibase-mapping.test.ts`). This page is the prose companion; where
the two disagree, the contract wins.

**Why it exists.** [D4(b)](../decisions/DECISION-D4-CLDF-AND-WIKIBASE.md) §5 adopts Wikibase
because **statements + qualifiers + references + ranks are primitives** rather than TSV
conventions. That value is only realised if every element of
[`contracts/canonical-schema.json`](../../contracts/canonical-schema.json) is *placed* —
as an item class, a statement property, a qualifier, a reference snak, or a rank. A
column-for-column transliteration would produce one flat property per column and leave
scoping and provenance to be reconstructed by every reader, which is the situation the
migration exists to leave. `chief/121` is that placement; `chief/122` is the import.

Modelling method follows the peer-reviewed CIDOC-CRM-over-Wikibase practice and the
FactGrid / Enslaved.org property schemes, **without** adopting the CRM class vocabulary —
[that was declined separately](../decisions/DECISION-ONTOLOGY-CIDOC-CRM.md).

## 1. The five destinations

| Destination | What lands there |
|---|---|
| **term** | `name` → label, `description` → description, `aliases` → aliases, `lang` → the term language. Terms carry no qualifiers, references or rank — right for a name, wrong for a fact. |
| **item class** | Each of the 21 canonical node types becomes a class item; `:LABEL` selects it. Two further groups: one item per confidence-rubric class, one per stored licence tier. |
| **statement property** | Identity anchors (`csid`, `wikidata_qid`, `pinakes_id`, `getty_id`, `language_code`, `place_qid`, `tgn_id`, `pleiades_id`), attributes (`script`, `etymology`), and the 21 relation properties the canonical edge types become. |
| **qualifier** | Every scoping column — `time_start` / `time_end` / `time_start_iso` / `period`, `lat` + `lon`, the edge `weight` and `pinakes_id`, and the learned-inference pair. |
| **reference** | The provenance quartet plus `source_query`, `license`, and the two derived snaks: the rubric class and the `117` licence tier. |

`:START_ID`, `:END_ID` and `:TYPE` are **structural** — they are the statement's subject,
value and property selection, not values of their own.

## 2. The anchor statement — what a node's qualifiers hang on

A node row is not a single fact, so its dimension columns have no fact to qualify unless
one is designated. The mapping designates the node's **`instance of <class item>`**
statement. It is the one claim every node makes, it is the claim the time and place
columns actually bound (*a language existed, there, then*), and it gives node rows the
same statement/qualifier/reference/rank shape as edge rows instead of a second, flatter
model for half the corpus.

The consequence is the point: **"true at time T, in place P, per source S" is expressible
for a node, not only for an edge.**

Worked example, from the live corpus (`languages.tsv`, `hit`, pinned by the test):

```
cs:language:Q35668  "Hittite"@en
  instance of → pinakes class: language        [rank: normal]
    qualifiers  start time -1650 (year precision) · end time -1100 · coordinate 40N 35E
    reference   stated in · reference URL · retrieved · confidence 0.9
                confidence class = referenced-wikidata · licence CC0-1.0 · licence tier = core
  csid          "cs:language:Q35668"
  Wikidata QID  "Q35668"
```

Eleven independent TSV cells become one claim, its scope, and its warrant.

Two details the design pins rather than leaves to the importer:

- `time_start` (an integer year) and `time_start_iso` (a precision-bearing string) project
  into **one** `start time` qualifier. Two temporal encodings on a statement is how a
  consumer ends up filtering on the wrong one.
- Year-precision values are munged from Wikibase's `+YYYY-00-00T00:00:00Z` to `-01-01`
  before export, because the raw form is not a legal `xsd:dateTime` and QLever silently
  drops its datatype — a temporal `FILTER` then returns *fewer rows*, not an error
  ([D4(b) outcome §6.4](../decisions/DECISION-D4B-STORE-OUTCOME.md)).

## 3. Provenance is a reference block

The quartet (`source`, `source_url`, `retrieved_at`, `confidence`) stops being row-level
metadata and becomes a property of the statement it supports. A statement asserted by two
sources carries two reference blocks, each with its own confidence and its own licence —
the case a TSV cannot represent at all, because a row has one quartet and one row per fact.

**Where the rubric priors live.** The numeric prior is a `confidence` snak; the
[rubric class](../../contracts/confidence-rubric.json) that produced it is a
`confidence class` snak whose value is a class item. The priors themselves are **not**
copied into the store. Writing only the number would lose which class produced it, so a
re-calibration could never be applied to existing statements; writing the priors in as
data would fork the rubric, which `CLAUDE.md` forbids for exactly this reason. Value +
class reference keeps re-calibration a one-place change *and* keeps every statement's
class recoverable.

**A statement with no reference is refused.** Not written at normal rank with an empty
block — refused at import and reported. The canonical schema marks all five provenance
columns `required`, so a reference-free statement is a defect in the row, not a weaker
claim; and an unsourced statement sitting at the same rank as sourced ones is
indistinguishable from them in the truthy projection, which would let an unattributed
claim win a competition it should not have entered. Structural rows are not an exception:
admission stamps them `unstamped`, so their reference block still carries `stated in`,
`licence` and `licence tier`. `chief/122`'s completeness proof enforces it.

**The trust tier stays derived.** It is not written as a property.
[`contracts/trust-tier.ts`](../../contracts/trust-tier.ts) computes it from `source`,
`wikidata_qid` and `source_url`, and all three have destinations, so the tier remains
derivable *inside* the store and remains a derived value — never a new canonical column.

## 4. Ranks — how competing claims are resolved

The rule, in order (implemented as `wikibaseRankFor`, pinned against the document):

1. **An explicit supersession signal → `deprecated`.** A curation decision, or the zero
   confidence of a `stub-needs-curation` placeholder (a minted stub is not a fact).
2. **A source-recorded consensus level bands the claim**, and *outranks* the tier:
   `≥ 0.8` preferred, `≥ 0.3` normal, below that deprecated. The trust tier says how much
   the **provenance** is trusted; the consensus says what the **field** concluded, and for
   competing scholarly claims the second is the question rank exists to answer. The bands
   are the ones `chief/120` measured (`infra/wikibase-statement-model.py`).
3. **Otherwise, the base rank from the derived trust tier.**

| Trust tier | Rank | Why |
|---|---|---|
| `curated` | preferred | Human vetting is the strongest signal the corpus has. |
| `auto-admitted` | normal | QID-anchored and reference-backed but unvetted — the truthy answer whenever nothing curated competes. |
| `quarantine` | **normal** | Deliberately not deprecated. `deprecated` asserts a claim is *wrong*; quarantine means *not yet vetted*. Deprecating it would drop every unvetted fact out of the truthy projection — data loss wearing a rank's clothes. The quarantine partition is enforced by the egress policy, where an admission decision belongs. |
| `inferred` | normal | Deprecating linker-minted scaffolding would make every inferred edge invisible to the traversal that uses it. Its low confidence and `inferred:<linker>` citation are already in the reference block. |

Rank is scoped to a **competition group** — the statements sharing one (subject,
property). A lone preferred statement is indistinguishable from a normal one in the truthy
projection, so promoting every curated claim is harmless. Two curated claims that disagree
are *both* preferred and the truthy projection returns both: the honest answer for "two
vetted sources disagree and the corpus has not chosen", and strictly better than the TSV's
answer, which is to drop one.

**Which tier form feeds step 3.** The readiness form —
`classifyTrustTier` with `source` omitted — except for `inferred:<linker>` rows. The
canonical export stamps `source = "pinakes"` on every row and preserves the bibliographic
citations in `source_query`, so the full form classifies the entire corpus `curated` and a
tier-derived rank would carry no information. The readiness form asks the question rank
needs answered, and is what this repo's own tier reports already use. Recorded as a known
limitation rather than hidden.

The Indo-European homelands, from `urheimat-hypotheses.tsv`, reproduce
[D4(b) outcome §3](../decisions/DECISION-D4B-STORE-OUTCOME.md) as a rule rather than a script:

| Claim | Consensus | Rank |
|---|---:|---|
| Pontic-Caspian Steppe | 0.85 | **preferred** — the one truthy answer |
| Anatolian | 0.35 | normal |
| Armenian Highland | 0.15 | deprecated, still addressable |
| Balkans | 0.10 | deprecated, still addressable |

`families.tsv` gives the same family one `region` cell, and it is blank: the TSV resolves
the disagreement by dropping the fact.

## 5. Identity

Wikibase mints its own `Q<n>` entity ids and will not accept an imposed one, so **the csid
cannot be the entity id**. It is carried as a statement, and `csid → entity` is a query.
A QID-anchored csid (`cs:<type>:Q12345`) must resolve to the same entity by either key.

The `cs:` id-space is **shared data** (with lugh and the client) and is not renamed,
re-minted or re-scoped by this migration — changing it is a corpus migration, not a
refactor. Nothing downstream may treat a `Q<n>` as stable across deployments.
`chief/121` US-2 proves the round trip; the same story states what each downstream
consumer must and must not change.

## 6. Known limitations

Recorded here rather than discovered during the import. Each carries a workaround in the
contract's `knownLimitations` block:

| # | Limitation | Workaround |
|---|---|---|
| `geo-shape-datatype` | Wikibase's `geo-shape` stores a pointer to a Commons map-data page, which a standalone deployment has no equivalent of. | `range geometry` is a `string` qualifier holding WKT; containment queries run against the `chief/123` read-indexes, not SPARQL. |
| `year-precision-dates` | `+YYYY-00-00T00:00:00Z` is not a legal `xsd:dateTime`; QLever drops the datatype and temporal filters silently miss. | Munge `00` month/day to `01`, as Wikidata's own exporter does (`infra/wikibase_rdf.py`). |
| `entity-id-not-csid` | A fresh deployment assigns different `Q<n>` ids to the same corpus. | The csid is the stable key and is a statement; no consumer may key on a `Q<n>`. |
| `export-stamps-one-acquisition-source` | The export stamps `source = "pinakes"` corpus-wide, so full-form tier classification cannot discriminate. | Rank uses the readiness form (§4). Removable once ingest records real per-row acquisition sources. |

## 7. Related

- [`contracts/wikibase-mapping.json`](../../contracts/wikibase-mapping.json) — the authority.
- [`docs/reference/canonical-schema.md`](canonical-schema.md) — what is being mapped.
- [`docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`](../decisions/DECISION-D4-CLDF-AND-WIKIBASE.md) §5 — the store decision.
- [`docs/decisions/DECISION-D4B-STORE-OUTCOME.md`](../decisions/DECISION-D4B-STORE-OUTCOME.md) — the measured GO, and the failure modes §6.4 this mapping designs around.
- [`infra/README.md`](../../infra/README.md) — the `chief/120` stack the model is instantiated on.
