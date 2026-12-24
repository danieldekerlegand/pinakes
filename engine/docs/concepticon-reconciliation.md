# Concepticon concept-set coverage (D4(a) — tasklist 118 US-3)

Point-in-time snapshot of the **acquire → normalize → stitch → reconcile** step of the
Concepticon ingestion (Decision D4(a) §2, `docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`;
sibling of [`docs/grambank-reconciliation.md`](grambank-reconciliation.md)). Reproduce with:

```bash
git clone https://github.com/concepticon/concepticon-cldf /tmp/concepticon-cldf
# point inputs/categories/concepticon.yml's source.query at /tmp/concepticon-cldf/cldf
uv run pinakes_engine run inputs/jobs/concepticon.yml        # ingest → normalize → stitch
uv run python scripts/reconcile_concepticon.py        # reconcile → out/.../reconciliation
```

The machine-readable report (`out/concepticon/reconciliation/report.{json,md}`) is gitignored
(it tracks the built corpus); this doc is the committed summary. Concepticon is ingested via
the **reusable `cldf-dump` adapter** — no new adapter code — and the join to the curated
`data/source/lexicons/words-base.tsv` is a **reconciliation report**, not a lexicon rewrite.

## Why this source

`words-base.tsv` has always carried a `concepticon` gloss and a `concepticon_id` on every
row, **hand transcribed** from the catalogue (`docs/explanation/ATTRIBUTION.md`, *Core
Language Data*). Ingesting the release makes the base-concept vocabulary a maintained
upstream artifact instead of a transcription — and, as the reconciliation below shows,
immediately turns up four rows where the transcription drifted.

The licence is what gated this story. Concepticon's **curation** repository
`concepticon/concepticon-data` ships no `LICENSE` file at all; the **CLDF release**
`concepticon/concepticon-cldf` declares `"dc:license": {"url": ".../licenses/by/4.0/", …}`
and ships the CC BY 4.0 legal code. 118 US-1 verified that from the release's own metadata
and registered it with its citation in `schema/cldf_licenses.py`, so this ingest runs for
real rather than as a skipped placeholder.

## Modelling (category `concepticon.yml`, job `inputs/jobs/concepticon.yml`)

- **One node per concept set.** Each of the 4 034 concept sets lands as a **ConceptSet** node
  whose `name` is the gloss (`NAPE (OF NECK)`) and whose `description` is the catalogue
  definition. `Semantic_Field`, `Ontological_Category`, `ColumnSpec`, `Replacement_ID` and
  the catalogue `ID` ride into the node's `extra` overflow; the reconciler reads `ID` and
  `Semantic_Field` back out of it.
- **No language.** A concept set is *cross-linguistic* by definition, so `lang` and
  `language_code` are deliberately blank — unlike every other linguistic ingest here.
- **Per-record licence.** Every node's `license` column carries `CC-BY-4.0`, the id verified
  from the release's own `dc:license` (118 US-1). `tests/test_cldf_licenses.py` pins the
  category cell against `schema/cldf_licenses.py`, so the spec cannot drift from it.
- **Connectivity relaxed** (`min_component_fraction: 0.0`), as for `inputs/jobs/grambank.yml`: a
  concept set links only to its synthetic type/category hubs.

### The payload is the release's *parameter* table

Concepticon publishes as a CLDF **Wordlist**, and its tables are named for what they hold
rather than for their CLDF role: `concepticon.csv` is the `ParameterTable` and holds the
concept sets; `glosses.csv` (14 MB) is the `FormTable`; `concepts.csv` (55 MB) is the
concept-list entries. Two spec-only knobs point the adapter at the right one:

- **`values_table: concepticon.csv`** — otherwise `records: values` defaults to
  `glosses.csv` and emits one node per elicitation gloss, which is not a concept set.
- **`parameters_table: concepticon.csv`** — the parameter role's filename fallbacks include
  `concepts.csv`, so leaving it unset makes a full run read the 55 MB concept-list table for
  nothing. Naming the same table is also the honest answer (it *is* the ParameterTable); a
  concept-set row carries no `Parameter_ID`, so the value→parameter join never fires.

`records: languages` is **not** the route: the adapter infers `language_code` from a language
row's `ID`, which would stamp a concept-set number into the column that means *glottocode*.

### Fuzzy entity resolution is off, and the measurement says why

**`fuzzy_threshold: "1.0"`** (`schema/pipeline.py` `category_fuzzy_threshold`), the knob 118
US-2 added. Concept glosses are short, near-twin by design, and — with `lang` blank — all in
one fuzzy block. Measured with the real `find_fuzzy_pairs` over the real 4 034 sets at the
0.85 Jaro floor the dedup uses: **223 merge pairs spanning 299 concept sets**, among them
`NETTLE`/`KETTLE`, `FOG`/`FROG`, `KNEEL`/`KNEE`, `MONEY`/`MONKEY`, `FATHER'S SISTER`/`MOTHER'S
SISTER` and `BLOW (WITH MOUTH)`/`BLOW (WITH NOSE)` — precisely the minimal pairs a
comparative-concept catalogue exists to keep apart. Concepticon's id *is* the identity.

The counterfactual is a test, not a claim: the committed 14-set fixture loses `MONKEY` into
`MONEY` under the default floor
(`tests/test_concepticon_category.py::test_the_default_fuzzy_floor_would_merge_money_into_monkey`).

## Result (the full Concepticon v3.4.0 catalogue)

Numbers below are from a **complete** local ingest of the `concepticon/concepticon-cldf`
release — not the fixture. The committed fixture (`tests/fixtures/concepticon`, 14 concept
sets copied verbatim from the release) is what keeps the job and the tests network-free.

### Coverage

| metric | count |
| --- | --- |
| concept sets in `cldf/concepticon.csv` | 4 034 |
| **total concept sets ingested** | **4 034** (zero loss — one node per set) |
| with a definition | 4 034 (100%) |
| with a semantic field | 4 033 (the exception is the reserved `<NA>` set) |
| with an ontological category | 4 033 |
| carrying a `Replacement_ID` (superseded sets) | 58 |
| concept sets — licence `CC-BY-4.0` | 4 034 (100%) |

Largest semantic fields: Animals 400 · Basic actions and technology 379 · The body 340 ·
Agriculture and vegetation 268 · The physical world 248 · Quantity 247 · Food and drink 226 ·
Kinship 212. Ontological categories: Person/Thing 2 413 · Action/Process 850 · Property 353 ·
Other 208 · Number 163 · Classifier 46.

### Reconciliation against `words-base.tsv`

The cascade is **id-first, then gloss** (`schema/concepticon_reconcile.py`), the concept-set
analogue of the glottocode → ISO cascade the typology reconciler uses. Gloss comparison folds
the underscore-for-space convention words-base transcribes with (`NAPE_(OF_NECK)` ≡
`NAPE (OF NECK)`) but nothing else — the parenthetical disambiguators are the catalogue's
meaning-bearing distinctions, not noise.

| metric | count |
| --- | --- |
| concept sets (incoming) | 4 034 |
| concept sets `words-base.tsv` references (existing) | 768 |
| matched (already curated) | **762** |
| new (breadth to add) | **3 262** |
| ambiguous (held for triage) | **10** |
| **union distinct** | **4 030** |

- **3 262 new concept sets** is the headline breadth number: the curated base-concept
  vocabulary references 768 distinct sets, so the catalogue is 5.3× wider, and every new
  candidate arrives with a definition, a semantic field and an ontological category.
- **762 matched**, all on the id tier with the gloss agreeing after underscore folding. 104
  of those 1 016 curated rows spell their gloss with underscores; folding is what keeps them
  from reading as drift.
- **Ten ambiguous — all real, none auto-merged.** Eight of them are four *crossed pairs*
  where a curated row's `concepticon_id` and its `concepticon` gloss point at **different**
  concept sets. Both sides of each pair are withheld:

  | curated cell in `words-base.tsv` | what the id actually names | what the gloss actually names |
  | --- | --- | --- |
  | `MONEY` / `1350` | 1350 = **MONKEY** | MONEY = **1559** |
  | `DRIVE` / `808` | 808 = **DRIP (FALL IN GLOBULES)** | DRIVE = **741** |
  | `BRANCH` / `826` | 826 = **BRANCH (BIFURCATION)** | BRANCH = **1531** |
  | `THINK_(REFLECT)` / `2271` | 2271 = **THINK** | THINK (REFLECT) = **1415** |

  A ninth, `RAISE (BRING UP)` / `2134`, has the curated gloss `RAISE_(A_CHILD)` with no rival
  set — an upstream rename rather than a crossed id, but still a human's call. The tenth is
  Concepticon's reserved id `0` (`<NA>`, "the set of all concepts not yet mapped"), which
  **249 of the 1 016 curated rows point at**: those rows carry no mapping at all, so the set
  can never *match*.
- **Nothing was written back.** `data/source/lexicons/words-base.tsv` is byte-identical
  before and after a reconcile run (asserted by
  `tests/test_concepticon_category.py::test_reconciling_never_writes_to_the_curated_lexicon`).
  The four crossed pairs above are reported for triage, not silently corrected — a wrong
  merge would corrupt a curated concept mapping, while a missed one merely surfaces a
  candidate (Guiding Principle #8).
- **Provenance & QA.** Every node carries `source=concepticon`, a per-record `source_url`
  (`https://concepticon.clld.org/parameters/{id}`), `source_query`, `retrieved_at` (ISO-8601
  UTC), `confidence=0.8` (curated-verified rubric) and `license=CC-BY-4.0`. **Corpus QA on
  the full run: ok** — 4 036 nodes / 8 068 edges, row count PASS, duplicate rate 0,
  provenance completeness 1.000, dangling-edge rate 0, connectivity 100%; 44 382 Datalog
  facts exported.

## Re-verified at population scale (113 US-2)

118 US-1 cleared Concepticon's licence (CC-BY-4.0, read from the release's own
`dc:license` — the *curation* repo ships none), which is what the 113 US-2 acceptance
gates the run on, so the full ingest was re-executed against
`concepticon/concepticon-cldf` on 2026-08-19: **4,034 concept sets, 4,036 corpus nodes
/ 8,068 edges, corpus QA ok, 100% CC-BY-4.0**, and the reconciliation numbers below
reproduced **exactly** (762 matched / 3,262 new / 10 ambiguous against the 1,016
curated `words-base.tsv` rows). They are unchanged because the join is to
`words-base.tsv`, which this run did not touch — unlike the typology and range ingests,
Concepticon's counterpart lexicon is not the language spine 113 US-1 grew.

## What is not here

- **No lexicon write-back.** `words-base.tsv` is untouched; the 3 262 new sets and the 10
  ambiguous ones are a reconciliation *report*, not an ingest into the curated corpus.
- **No glosses, no concept lists.** `glosses.csv` (the elicitation labels) and
  `concepts.csv` / `conceptlists.csv` (which concept list contains what) are a different
  grain and a different story; this ingest is the concept-set spine only.
- **No edges.** A concept set yields no linguistic edge of its own, so the corpus holds only
  the structural `INSTANCE_OF` / `MEMBER_OF_CATEGORY` edges. Linking `ConceptSet` nodes to
  the Lexibank/kaikki **Wordform** facts that elicit them would need the gloss table and is
  out of scope here.
