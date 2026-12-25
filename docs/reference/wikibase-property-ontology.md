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

## 5. Identity — the csid round trip

Wikibase mints its own `Q<n>` entity ids and will not accept an imposed one, so **the csid
cannot be the entity id**. It is carried as a statement, and resolution is a query:

| Key | Lookup | Single-valued? |
|---|---|---|
| csid | `?e wdt:<csid> "cs:<type>:<local>"` | **Yes**, corpus-wide. 18928 node rows mint 18928 distinct csids — no collisions, no blanks. |
| Wikidata QID | `?e wdt:<Wikidata QID> "Q<n>"` **plus the anchor class** | Yes *per node type*. Not globally — see below. |

`csid → entity → csid` is the identity function over the whole node corpus, not a sampled
slice: [`scripts/wikibase-roundtrip.ts`](../../scripts/wikibase-roundtrip.ts) mints with the
same `mintCsid` the canonical export uses and
[its test](../../scripts/wikibase-roundtrip.test.ts) runs all 18928 rows through it —
**2042 QID-anchored** (both keys must reach the one entity) and **16886 alias-minted**
(no QID at all, which is precisely the population a QID-keyed migration would silently
lose). The committed [`entity-by-identity.rq`](../../contracts/wikibase-queries/entity-by-identity.rq)
is the same resolution as SPARQL, for `chief/121` US-3 to run against the live stack.

**A QID is not a globally unique anchor.** `idScheme` scopes the local part by type, so
one Wikidata item can anchor two canonical entities: 14 corpus QIDs are carried by rows of
two node types — `Q478805` is both `cs:archaeological-culture:Q478805` and
`cs:culture:Q478805`. That is not corruption (an archaeological culture and the living
culture named for it *are* two entities that reconcile to one item); it means an
unconstrained QID lookup is ambiguous for those 14. The resolver returns every candidate
rather than picking one, and the csid — never ambiguous — stays the primary key.

**Stability is a property of the import path, not of the store.** Wikibase would happily
create a second item for the same csid. `build/wikibase-us2/entity-map.json` (written by
`infra/wikibase-load-slice.py`) is what prevents it: a re-import resolves a known csid to
its recorded item and mints nothing. The map is a cache, not a second source of truth — it
is fully reconstructible by querying every `csid` statement, so losing `build/` is an
inconvenience rather than a corpus migration.

**Identity statements share the anchor statement's reference block.** They came off the
same row, so they carry the same warrant. This is not tidiness: §3 admits no statement
without a reference, and a `csid` statement that fell outside the permissive-core
partition would leave a redistributable export unresolvable by its own primary key.

## 6. The licence tier — selectable per statement

`chief/117` selects a licence tier **once, at ingest**, and stores it. This mapping keeps
it a stored decision and makes it queryable at statement granularity.

It rides the **reference block** (`licence` = the SPDX id, `licence tier` = the 117 tier as
an item), because a licence is a property of the *source*, not of the claim. A statement
asserted by a CC0 source and a CC-BY-SA source carries two licences at once; a single
statement-level property would have to pick one, which is exactly how a share-alike duty
gets propagated onto a permissive core. Reference position keeps the selection per
statement anyway — `?statement prov:wasDerivedFrom/pr:<licence tier> ?tier`.

**A statement's effective tier is the *least* restrictive of its references.** One free
warrant is enough to redistribute a claim: the restricted reference block is dropped from
the export, the statement is not. (This is the inverse of `most_restrictive_license`, which
is right for a *derived* edge — an inferred edge inherits every duty of both endpoints it
was computed from — and wrong for a claim with independent warrants.)

| Partition | Tiers | Query |
|---|---|---|
| `permissive-core` | `core`, `unstamped` | [`permissive-core-statements.rq`](../../contracts/wikibase-queries/permissive-core-statements.rq) — every statement with ≥1 permissive reference |
| `restricted` | `share-alike`, `non-commercial` | [`restricted-statements.rq`](../../contracts/wikibase-queries/restricted-statements.rq) — ≥1 restricted reference **and no permissive one** |
| `withheld` | `unknown`, `contained` | none — never published, which is an admission decision rather than a redistribution one |

The partitions are disjoint and total over the stored tiers, and the validator fails if a
tier is placed twice or not at all — "*exactly* the permissive core" is only a meaningful
claim over a complete cover. The `FILTER NOT EXISTS` in the restricted query is what makes
disjointness structural: without it, a statement rescued by a freer second source would be
withheld on the strength of a reference it does not need.

**The corpus has no share-alike or non-commercial row yet** (stored values are `CC0-1.0`,
`CC-BY-4.0`, and the literal `unknown` placeholder on 2543 of 18928 node rows). The
restricted query is therefore demonstrated on the `licence-tier-selectability` worked
example rather than on corpus data. It has to exist and be right *before* the first CC-BY-SA
source lands, because the alternative is discovering at ingest that the corpus cannot say
what to exclude.

## 7. What downstream must change — and must not

The `cs:` id-space is **shared data** (lugh, the Insimul bridge, the atlas client) and
changing it is a corpus migration, not a refactor. This migration changes where a csid is
*stored* and nothing about what a csid *is*, so:

| Consumer | Must not change | Must change |
|---|---|---|
| [lugh corpus export](../explanation/LUGH-EXTRACTION-PLAN.md) | the csids in its manifests and shards; its TSV-shaped input (the canonical export) | nothing now. On cutover: a permissive-core shard selects on the partition instead of filtering an SPDX column |
| [insimul pack](../../scripts/export-insimul-pack.ts) | `mintCsid` and the seeded csids; the predicate-mapping registry mirror | nothing now. On cutover: per-element provenance is read from the reference block — one function, not a format change |
| [KGP grounding packs](../../scripts/export-entity-grounding.ts) | `csidToKinpCurie`; the content-addressed envelope; the §7.1 licence-class vocabulary | nothing now. On cutover: the licence manifest is computed from reference tiers rather than row cells |
| the atlas client (`web/`) | it addresses entities by csid through `/api` and never sees a `Q<n>` | nothing, now or at cutover |

Two things **nobody** may adopt: a Wikibase `Q<n>` (minted per deployment — a consumer that
persists one has adopted a key that does not survive a rebuild) and a `P<n>` (consumers
address properties by the registry key in the contract; the bootstrap resolves keys to ids
per deployment).

## 8. Known limitations

Recorded here rather than discovered during the import. Each carries a workaround in the
contract's `knownLimitations` block:

| # | Limitation | Workaround |
|---|---|---|
| `geo-shape-datatype` | Wikibase's `geo-shape` stores a pointer to a Commons map-data page, which a standalone deployment has no equivalent of. | `range geometry` is a `string` qualifier holding WKT; containment queries run against the `chief/123` read-indexes, not SPARQL. |
| `year-precision-dates` | `+YYYY-00-00T00:00:00Z` is not a legal `xsd:dateTime`; QLever drops the datatype and temporal filters silently miss. | Munge `00` month/day to `01`, as Wikidata's own exporter does (`infra/wikibase_rdf.py`). |
| `entity-id-not-csid` | A fresh deployment assigns different `Q<n>` ids to the same corpus. | The csid is the stable key and is a statement; no consumer may key on a `Q<n>`. |
| `export-stamps-one-acquisition-source` | The export stamps `source = "pinakes"` corpus-wide, so full-form tier classification cannot discriminate. | Rank uses the readiness form (§4). Removable once ingest records real per-row acquisition sources. |
| `qid-anchor-not-globally-unique` | A QID anchors at most one entity *per node type*; 14 corpus QIDs are carried by two types, so a bare-QID lookup is ambiguous. | `entity-by-identity.rq` constrains the QID branch by the anchor class; the resolver reports the ambiguity instead of guessing (§5). |
| `no-share-alike-rows-to-test-against` | The corpus has no share-alike or non-commercial row, so the restricted query cannot be run against real data. | Demonstrated on the `licence-tier-selectability` worked example, pinned by a test; real rows arrive through 117's admission gate (§6). |
| `qualifier-coordinate-has-no-value-node` | A coordinate in *qualifier* position projects only its WKT literal — the numeric `psv:`/`geoLatitude` value node is emitted for mainsnaks only — so a bounding-box FILTER cannot run over a statement's geographic scope. | Compare the WKT, or filter outside the store (`chief/123`). The projection fix belongs to `chief/122`: the updater and the bulk exporter share it and must change together. |
| `wkt-literal-is-normalised-on-read` | `Point(35 40)` is written and `POINT(35.000000 40.000000)` comes back — QLever normalises the literal it returns. | Parse the WKT; never key on its literal form. The hard slice's expectation quotes the normalised form for this reason. |
| `supersession-has-no-stored-column` | The rank rule's supersession signal is a curation decision with no canonical column and no property, so it does not survive a re-import. | `chief/122` needs a column or a curation sidecar; until then a deprecated-by-decision rank is set by the loader, and the hard slice takes it from the contract. |
| `no-corpus-claim-reaches-preferred` | Under the readiness tier form nothing classifies `curated`, and only `urheimat-hypotheses.tsv` records a consensus, so `preferred` is unreachable elsewhere. | Nothing to fix: a group whose best rank is `normal` projects exactly as one whose best is `preferred`. It becomes informative when ingest records per-row acquisition sources. |

## 9. Proving it on the hard slice (`hardSlice`)

A mapping that works on the easy rows gets found wrong during the bulk import, which is the
expensive place to find it. So the model is **instantiated** on the `chief/120` stack before
`chief/122` commits to it, on the four shapes the TSV schema handles worst — and every case
is read back through a committed fixture in
[`contracts/wikibase-queries/`](../../contracts/wikibase-queries/):

| Case | The shape | Read back by |
|---|---|---|
| `competing-classifications` | Japanese classified two ways by two sources at two ranks — `languages.tsv` has one `family_id` column and can hold only one. | `competing-classifications.rq` (all of them) + `best-ranked-classification.rq` (the truthy one) |
| `temporal-and-geographic-qualifiers` | Hittite, scoped to 1650–1100 BCE at 40N 35E, as qualifiers on the anchor statement. | `qualified-fact.rq` + `fact-true-at-time.rq` (the temporal question asked *in* the store) |
| `cross-domain-lineage` | `cl-072`, Elam (culture) influenced by Sumer (archaeological culture), found by its own `pinakes_id`. | `cross-domain-lineage.rq` |
| `share-alike-statement` | A claim whose only warrant is CC-BY-SA, beside one rescued by a freer second source. | `restricted-statements.rq` + `permissive-core-statements.rq` |

Two rules hold the slice honest. **The ontology is scripted, not clicked**
([`infra/wikibase-bootstrap-ontology.py`](../../infra/wikibase-bootstrap-ontology.py)):
every property and class item is derived from the contract, so two empty deployments reach
an equivalent ontology — the same labels, datatypes and descriptions, digested into one
fingerprint computed from what the instance *holds*, not from what was sent to it. **Nothing
is invented**: every statement is a `build/corpus` row unless the contract marks it
`synthetic`, which it does only where the corpus provably cannot supply the case, and
synthetic material never reaches `data/source/lexicons`.

Run it: `./infra/measure-wikibase-us3.sh`. Report:
[`docs/explanation/wikibase-property-ontology-us3.md`](../explanation/wikibase-property-ontology-us3.md).

## 10. Related

- [`contracts/wikibase-mapping.json`](../../contracts/wikibase-mapping.json) — the authority.
- [`docs/reference/canonical-schema.md`](canonical-schema.md) — what is being mapped.
- [`docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`](../decisions/DECISION-D4-CLDF-AND-WIKIBASE.md) §5 — the store decision.
- [`docs/decisions/DECISION-D4B-STORE-OUTCOME.md`](../decisions/DECISION-D4B-STORE-OUTCOME.md) — the measured GO, and the failure modes §6.4 this mapping designs around.
- [`contracts/wikibase-queries/`](../../contracts/wikibase-queries/) — the committed SPARQL fixtures §5 and §6 point at.
- [`scripts/wikibase-roundtrip.ts`](../../scripts/wikibase-roundtrip.ts) — the round-trip and licence-partition harness.
- [`infra/README.md`](../../infra/README.md) — the `chief/120` stack the model is instantiated on.
- [`docs/explanation/wikibase-property-ontology-us3.md`](../explanation/wikibase-property-ontology-us3.md) — the measured instantiation of §9.
