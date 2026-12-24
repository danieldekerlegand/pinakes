# schema/ — map → anchor → reconcile → dedup → edges

## Wikibase import completeness proof

`pinakes_engine.wikibase_completeness.completeness_check` compares source rows with the
materialized `ImportEntity` projection. It reports counts by node type and fails closed
on unmapped/unlanded values; `reconcile_tier_queries` compares fixture query counts with
the stored licence-tier partition. Tier is a reference snak, so provenance-free counts
must inspect the provenance quartet rather than treating the tier snak as invented
provenance.

## `tsvio` — streaming reader (T-SR-US-002)

`open_rows(path) -> (columns, Iterator[Row])` is the streaming reader: it reads the
**header eagerly** (columns + any malformed-header `TsvError` surface on the call)
then yields one decoded `Row` per physical line, keeping the file open until the
iterator is drained. `read_rows` is now just the eager `list(open_rows(...))`
wrapper — same return shape, same fail-fast on a wrong cell count (the `list()`
drains it). Use `open_rows` for dump-scale files (the datalog projection does);
`read_rows` when you want the whole file. A physical `\n` is only ever a row
terminator (the writer escapes `\n`→`\\n` in values), and files are read in
universal-newline mode, so `_strip_eol` removing one trailing `\n` reproduces
`text.split("\n")` byte-for-byte.

The normalization pipeline (`pipeline.normalize_records`) turns raw acquisition
records into the canonical node/edge TSV family. Two paths:

- **generic** — `map_records → anchor → reconcile → merge_rows (dedup) →
  categorize_rows`. Edges are *built from the merged nodes* by `categorize_rows`,
  so they always reference surviving csids.
- **pinakes export** (`_is_pinakes_export`, `source.params.adapter ==
  "pinakes-export"`) — the records already ship canonical `:LABEL`/`csid`/
  `:TYPE`, so `_normalize_pinakes` only maps, splits nodes from edges, and
  dedups the nodes. **Its edges pre-exist**, so they do NOT automatically follow
  the dedup.

## Gotcha: dedup collapses csids — pre-existing edges must be redirected

`merge_rows` collapses duplicate nodes (same QID / Getty / `(name,lang,type)` /
fuzzy name) to **one primary csid per cluster**, dropping the losers. In the
pinakes path an edge minted against a loser's csid would then **dangle** and
fail `validate` (breaking `neo4j-admin import` downstream) — this was a live-corpus
bug: e.g. two languages named the same collapse, and every `BORROWED_FROM` pointing
at the dropped csid orphaned. `_normalize_pinakes` therefore calls
`_redirect_edges`, which rewrites each `:START_ID`/`:END_ID` through
`merge.merged_csid_remap(merged_nodes)` (`{lost_csid: primary_csid}`, read from the
`MERGE_KEY` record every survivor carries in its overflow JSON) and drops any edge
that still dangles or has become a self-loop. **If you add another path that keeps
pre-existing edges across a `merge_rows` call, redirect them the same way.**

## Gotcha: `PINAKES_EDGE_TYPE_MAP` must cover EVERY exported edge `:TYPE`

`mapper.py`'s `PINAKES_EDGE_TYPE_MAP` (identity for the five registered tokens,
folds for the pinakes-specific ones — `ABSORBED_INTO→PART_OF`,
`SYNCRETIZED_WITH→VARIANT_OF`, `SPLIT_FROM→DESCENDS_FROM`) must list **every** edge
`:TYPE` the TS export can emit, or `_normalize_pinakes` rejects the whole build
(`unknown pinakes edge :TYPE '<TOKEN>'`). The export's edge vocabulary lives on
the TS side in `contracts/canonical-schema.json` `edgeTypes[].type` — when a **new
canonical edge type** is added there (US-005 found `SPLIT_FROM` had been added to the
schema but never registered here, silently breaking the full rebuild since), add the
matching token to this map: identity if it names a registered ontology `:TYPE`
(`ontology/registry.py`), else fold onto the closest registered one. `SPLIT_FROM`
folds onto `DESCENDS_FROM` — the same home pinakes's `evolved-into`/`gave-rise-to`
lineage edges already use; the direction is taken as-is from the source row
(`:START_ID`=source_id=ancestor), matching those siblings. The fixture-only
`test_convergence_build.py` won't catch a missing token if the fixture export lacks
that edge type — the **full** `inputs/jobs/pinakes-full.yml` rebuild is the only thing
that exercises the live edge vocabulary. `test_pinakes_ontology.py` pins that
every map value is registered + one fold assertion per token.

## `_carry_provenance` is where provenance columns land on a node (incl. `license`)

`mapper.py`'s `_carry_provenance` copies each `Provenance` field onto the canonical
node row; a column the adapter fills but this function forgets is **silently dropped**,
even though the schema declares it. This bit the per-record `license` (source-breadth
US-001): the tabular-dump adapter stamped `Provenance.license` and `headers.py`
`NodeSchema.canonical()` gained a `license` column, but the node output was blank until
`_carry_provenance` learned to set `row["license"] = prov.license` (only when truthy, so
license-less sources still emit a blank cell, not the string `None`).
`EdgeSchema.canonical()` declares `license` (the shared contract does — see below),
and `_carry_edge_provenance` copies the acquired edge's declared licence. The
admission gate in `license_gate.py` rejects non-blank unregistered SPDX ids before
mapping; blank values remain reserved for structural rows. During linker orchestration,
`inherit_edge_license` stamps an inferred edge with the most restrictive licence of
its two endpoints, so a non-commercial endpoint can never be weakened into the
permissive core. The rule is intentionally a behaviour change, not a schema change.

## The canonical header IS `contracts/canonical-schema.json` — extensions go after it

`NodeSchema.canonical()` / `EdgeSchema.canonical()` are the repo-wide contract
(`docs/reference/canonical-schema.md`: "do not fork it") transcribed into `headers.py`, and the
embedded agora translation engine renders *that* header — so drift between the two
silently breaks byte-parity with it. `tests/test_canonical_schema_parity.py` pins
header module ↔ contract ↔ engine column-for-column; it is the guard that made the
delegation in `neo4j/export.py` safe.

**A column pinakes-engine needs but the contract does not declare is an extension and
hangs off the END of the canonical tuple**, never inside it — `mapper.node_schema()` is
`NodeSchema.canonical()` + `parent_code` + `extra`. `parent_code` used to sit *inside*
`canonical()`, and that fork is exactly what blocked delegation: the engine emits the
contract's 28 node / 13 edge columns, pinakes-engine emitted 28 *different* node / 8
edge ones, so every byte-pinned TSV/neo4j test would have failed. Readers here are all
header-keyed, so moving it out cost nothing — the linguistic linker still reads a real
persisted column at `build_corpus` time. Need a new column? Add it to
`contracts/canonical-schema.json` first, or make it an extension.

**The contract can declare an extension too.** Canonical schema v1.4's
`learnedInference` block (`learned_probability:float` + `reasoning_scope`) is declared in
`contracts/canonical-schema.json` but carries `placement: "extension"`, so it appends
after `EdgeSchema.canonical()` rather than joining it —
`EdgeSchema.canonical_with_inference()` is the extended header. 115 US-1 learned the hard
way that putting a cell *inside* the canonical edge tuple breaks nine tests at once via the
embedded agora engine; **assume extension-first for any new column.** Two rules follow for
extension columns generally:

- **Widen the output header only when a value is present.** `pipeline.edge_schema_for(rows)`
  returns `canonical()` unless some row carries a learned cell. `write_rows` writes only the
  columns its schema names, so a carried value under a narrow schema is dropped *silently* —
  and widening unconditionally would move every committed golden.
- **A new column that is a number is not automatically the same KIND of number as an
  existing one.** `learned_probability` (a model output) and `confidence` (a curated
  provenance prior) never merge, average, or default from each other — in `_carry_edge_provenance`,
  in `validate.py`, and in the Datalog projection (`rel_learned/4` is its own relation, not a
  second way to populate `rel_conf/4`).

## Glottolog: two-key language reconciliation (`glottolog_reconcile.py`, US-001)

The sibling of `lexicon_reconcile.py` for **languages**, but it does NOT reuse
`reconcile_pinakes`'s single-key cascade: that blocks on one `language_code` field,
and glottocode vs ISO 639-3 are **different code spaces** that can't meet on a single key
(a Glottolog node keyed by glottocode would never match a lexicon row keyed by ISO). So
`reconcile_glottolog` runs its own **glottocode-first, then ISO 639-3** two-key cascade:
glottocode is `language_code` on the corpus node; ISO rides in the node overflow (`extra`
JSON, key `ISO639P3code`) because the glottolog category maps only Glottocode→language_code
and leaves ISO639P3code unmapped. One candidate ⇒ matched, >1 ⇒ ambiguous (never
auto-merged), 0 ⇒ new. It reuses `lexicon_reconcile`'s `ReconciliationSummary`/`OutcomeSample`
report shape (tier encoded in the sample `confidence`: 1.0 glottocode, 0.95 ISO). Driver:
`scripts/reconcile_glottolog.py` (gitignored `out/.../report.{json,md}`); committed summary
`docs/glottolog-reconciliation.md`.

### What a REAL Glottolog release does that the fixture does not (113 US-1)

`107` shipped the spec against an 8-row hand-written fixture. Running it against
`glottolog-cldf` **v5.3** (27,177 languoids: 4,853 families / 8,618 languages / 13,706
dialects) found two things the fixture had papered over. Both generalise: **never trust a
fixture to tell you what a release's columns are.**

- **The release ships NO `Parent_ID` column.** `languages.csv` carries `Family_ID` — the
  family *root* — and the immediate parent lives in the `classification` **parameter** of
  `values.csv`, as a slash-separated glottocode path from the root down to (not including)
  the languoid. The adapter's inference chain is `Parent_ID → ParentID → Family_ID →
  Language_ID`, so a raw release silently *succeeds* and flattens all 26,748 parented
  languoids onto their 429 roots: a two-level star, not a genealogy. The fixture had
  invented the column. `scripts/prepare_glottolog_release.py` materialises it from
  `classification` (and passes a release that already ships it straight through) — the
  Glottolog analogue of the WALS/PHOIBLE denormalisation step, category-side, no adapter
  code.
- **Entity resolution must be OFF (`fuzzy_threshold: "1.0"`, the 118 US-2 lever), for a
  reason that is not Grambank's.** Glottolog nodes *are* entities — but a glottocode IS the
  identity, and Glottolog carries no internal duplicates, so any merge is a false one.
  Measured on the real release at the shipped 0.85 Jaro floor: 320 matched pairs and **135
  distinct languoids destroyed** (131 dialects; the languages *Afghanistan Gorbat* and
  *Tequistlateco Chontal*; the families *East Chadic A.2* and *West Chadic A.2-3*) —
  Glottolog names are systematically near-twinned ("Coatlín Mixe" / "Camotlín Mixe"). The
  `lang` block key cannot save it either: only 8,184 of 27,177 languoids carry an ISO 639-3
  code, so 18,993 fall in one block. **Dedup against pinakes's own corpus is the
  reconciliation step, not the ingest's job** — that one is offline, two-key, and never
  auto-merges.

The **family** half of the reconciliation is its own cascade
(`reconcile_glottolog_families`): `families.tsv` has no ISO column, so it is **glottocode
first, then normalised name**, the name tier existing only because the curated family rows
predate the ingest and are keyed on prose ids (`sino_tibetan__sinitic`). Name folding is
case + whitespace only — hyphens are meaning-bearing in family names, so `Ta-Ne-Omotic` vs
`Tane Omotic` is reported `new` for triage rather than guessed into a merge. 113 US-1 added
a `glottocode` column to `families.tsv` so the *strong* key exists from now on.

## WALS/PHOIBLE: attribute-fact nodes + language coverage (`typology_reconcile.py`, US-002)

CLDF **enrichment** sources (WALS typology, PHOIBLE phonology — and the same shape will
fit Lexibank wordlists, US-003) are ingested category-only as **attribute-fact nodes**:
one node per (language, feature) value / (language, segment), keyed by the language's
Glottocode on `language_code`. They are NOT a genealogy, so the join to the language
lexicon is a **reconciliation**, not a graph edge — `typology_reconcile.py` rolls the
facts up **per language** and reuses `glottolog_reconcile.reconcile_glottolog`'s
glottocode→ISO cascade, reporting coverage (facts / languages by node type and by licence
class). Driver `scripts/reconcile_typology.py`; committed summary
`docs/wals-phoible-reconciliation.md`.

- **GOTCHA — `merge_rows` fuzzy-name dedup will collapse distinct attribute facts.** The
  per-category normalize (`pipeline.normalize_records`) runs `merge_rows`, whose fuzzy
  pass blocks on **`(:LABEL, lang)`** and merges any two rows whose normalized `name`
  are ≥ 0.85 similar. Systematic fact names share long substrings ("English phoneme /m/"
  vs "…/p/" → 0.95 → merged; the *same* feature across languages → merged), so a naïve
  node-per-fact ingest silently loses most facts. Two levers, both category-only, fix it:
  (1) **map the ISO 639-3 code to `lang`** (`field.lang: ISO639P3code`) so facts of
  different languages fall in different fuzzy blocks and are never compared — this also
  serves as the reconciler's ISO fallback key (read from the `lang` column, not the
  overflow); (2) **keep the node `name` short / within-language-distinct** — map `name`
  to the bare segment (PHOIBLE) or a per-language-distinct feature label (WALS), so two
  facts of ONE language stay dissimilar. Verify empirically: `pinakes_engine run` then
  count `out/<job>/corpus/nodes/*.tsv` rows against the fixture row count.
- **Connectivity is relaxed per job.** Attribute facts are disjoint per-language stars
  (each links only to its synthetic type/category hub), so the corpus legitimately
  fragments; set `min_component_fraction: 0.0` in the job (`orchestrate/jobs.py` override)
  — the language join is the reconciliation, not descent connectivity.
- **Per-record `license` is the AC deliverable** (WALS `CC-BY-4.0`, PHOIBLE share-alike
  `CC-BY-SA-3.0`): set it in `source.params.license` and it lands on every node's
  `license` column (via `_carry_provenance`), so the corpus is queryable by licence
  class. `typology_reconcile`'s `facts_by_license` is the coverage proof.

## Glottography speaker areas: a range ingest is a *preparation* problem (113 US-2)

`inputs/categories/language-range-polygons.yml` reads a GeoJSON FeatureCollection through the
shared cldf-dump adapter, and 109 wrote it against a hand-made "Glottolog-style" fixture.
A real [Glottography](https://github.com/Glottography) release
(`Glottography/asher2007world`: 4,062 contemporary + 4,500 traditional speaker areas,
CC-BY-4.0) does not have that shape, and `engine/scripts/prepare_glottography_release.py`
is what bridges it — the sibling of `prepare_glottolog_release.py`:

- **The feature properties are the RENDERING vocabulary** — `title` / `fill` /
  `fill-opacity` / `family` plus `cldf:languageReference`. There is no `glottocode`, no
  `iso639_3`, no `name`, so the adapter's inference chain finds nothing and every area
  attaches to nothing. The language metadata is in a *sibling table* (`languages.csv`)
  and has to be joined on by glottocode.
- **`ISO639P3code` is declared and EMPTY** (0 of 4,062), exactly as in Grambank. Any
  cascade's ISO tier is inert for this source; the glottocode is the only live key.
- **Digitisation precision is not survey precision.** 2.2 M positions at up to 15 decimal
  places over polygons traced from *printed atlas pages* (~20 km per mm of ink) — 93 MB.
  The prepare step simplifies (Douglas–Peucker, default 0.01° ≈ 1.1 km, + 4-decimal
  rounding) to 12.35% of the positions and stamps `simplified_tolerance_degrees` on every
  feature so the loss is recorded in the corpus, not implied by the file size. **An area
  smaller than the tolerance is kept whole at finer precision, never dropped** — 6 of the
  4,062 are, and they are precisely the languages a range map is most useful for.
- Same `fuzzy_threshold: "1.0"` lever as Grambank/Glottolog: each area is named for its
  language, so "West Makian"/"East Makian" sit one Jaro hair apart.
- **Register a CLDF licence per DATASET, not per publisher.** Glottography's ~30 datasets
  do **not** share one licence (three read `NOASSERTION`), so `cldf_licenses.py` keys
  `glottography-asher2007world`, not `glottography`.

## `classify_glottolog` is the one implementation of the language cascade (113 US-2)

`glottolog_reconcile.classify_glottolog(nodes, languages)` returns one `NodeOutcome` per
languoid (`matched` / `ambiguous` / `new`, plus the tier and the row it landed on);
`reconcile_glottolog` counts those outcomes, and `typology_reconcile.build_language_coverage`
lists them. Add a per-language report by consuming that function — never by re-implementing
the cascade beside it, or a coverage table will eventually disagree with the summary it is
filed next to. `scripts/reconcile_grambank.py --coverage-tsv` writes the committed
`docs/reference/grambank-language-coverage.tsv` this way.

## Grambank: when neither typology lever works (`inputs/categories/grambank.yml`, 118 US-2)

Grambank v1.0 (195 grammatical features x 2,467 languoids, 441,663 datapoints) is the same
attribute-fact ingest as WALS — one **Typology** node per (language, feature), keyed by
glottocode — but it rides the reusable **`cldf-dump`** adapter straight off the release's
StructureDataset (no denormalisation step, unlike `wals.yml`/`phoible.yml`, which predate
106). It is also the source that proved **both** WALS/PHOIBLE levers above can fail at once,
so read this before adding the next typology category:

- **Lever 1 is unavailable: Grambank ships no ISO 639-3 codes.** Its `languages.csv`
  *declares* `ISO639P3code` and leaves it empty for all 2,467 languages (`ID` == `Glottocode`
  is the only language key). So `lang` is blank on every node and the `(:LABEL, lang)` fuzzy
  block degenerates to ONE block over the whole ingest. Never assume a CLDF column that
  exists is populated — check, and pin the check
  (`test_grambank_category.py::test_grambank_v1_ships_no_iso_codes_so_lang_is_blank` fails
  the day upstream fills it).
- **Lever 2 is impossible: the feature names are near-twins by construction.** Grambank
  features are survey questions differing by one word ("…where **sex** is a factor in class
  assignment?" GB051 / "…**shape**…" GB052 / "…**animacy**…" GB053 / "…**plant status**…"
  GB054). Measured over the real 195 parameters at the 0.85 Jaro floor: **94** of them
  fuzzy-merge with another under the WALS-style `"<Feature>: <Value>"` name, and neither the
  bare `GB0NN` id (1,852 merged pairs — short ids lose to digit permutations) nor the
  `Grambank_ID_desc` mnemonic (63) is better. There is no "distinct enough" name here.

Two knobs, both category-only, replace them:

1. **`field.name: ID`** — Grambank's own **valueset id** (`GB020-stan1293`, the id behind
   `grambank.clld.org/valuesets/GB020-stan1293`). Unique per (language, feature) *by
   construction*, so the exact-name pass and the csid mint (which anchors a source-less node
   on `(name, lang)`) cannot collide even with `lang` blank. The readable payload is not
   lost: the adapter still sets `parameter_name` + `value`, and every unmapped column rides
   into the `extra` overflow.
2. **`fuzzy_threshold: "1.0"`** — the new third lever, `pipeline.category_fuzzy_threshold`.
   A category declares it in `source.params`; `normalize_records` defaults to it, and
   `merge_rows` **skips the Splink pass entirely** at 1.0 (identical names are already linked
   by the exact-name pass). This is the honest statement for *any* attribute-fact category:
   two facts are never the same thing however alike their labels read, so entity resolution
   does not apply to them. It is also what makes a 441k-row ingest tractable.

The counterfactual is a test, not a claim: the same committed 24-datapoint fixture collapses
to **3** nodes under the WALS-style spec
(`test_the_wals_style_spec_would_lose_most_of_the_same_fixture`). Coverage driver
`scripts/reconcile_grambank.py` (reuses `typology_reconcile.build_coverage`); committed
summary `docs/grambank-reconciliation.md`.

- **A raw U+2028 in a source value used to destroy the acquire→normalize round-trip.**
  `record_to_jsonl` writes with `ensure_ascii=False`, so U+2028 / U+2029 / U+0085 stay raw —
  legal inside a JSON string, but `str.splitlines()` breaks on them, and
  `pipeline.read_raw_records` used to split that way. One Samoan example sentence in Grambank
  (`GB301-samo1305`) was enough to fail the whole 441k-row normalize stage. The reader now
  splits on `\n` alone: **JSON Lines is newline-delimited, so never parse it with
  `splitlines()`.**

## Concepticon: reaching a CLDF release's *parameter* table (`concepticon_reconcile.py`, 118 US-3)

Concepticon v3.4.0 (4,034 comparative concept sets) is the first ingest whose payload is the
release's **`ParameterTable`** rather than its value or language table — `inputs/categories/concepticon.yml`
on the same `cldf-dump` adapter, still with no adapter code. Three things generalise to any
CLLD *catalogue* release:

- **Name the row table explicitly, both ways.** Concepticon's CLDF Wordlist names its tables
  for what they hold, not for their CLDF role: `concepticon.csv` is the ParameterTable (the
  concept sets), `glosses.csv` the FormTable, `concepts.csv` (55 MB) the concept-list entries.
  So the spec sets **`values_table: concepticon.csv`** (else `records: values` defaults to
  `glosses.csv` and emits elicitation glosses, not concept sets) **and**
  `parameters_table: concepticon.csv` (else the parameter role's filename fallbacks match
  `concepts.csv` and a full run reads 55 MB for nothing — the value→parameter join cannot
  fire anyway, since a ParameterTable row has no `Parameter_ID`).
- **`records: languages` is a trap for a non-language table.** `_language_fields` *infers*
  `language_code` from the row's `ID` when no glottocode column exists, so routing a
  parameter table through the language mode stamps a concept-set number into the column that
  means glottocode. `records: values` on an explicitly-named table infers nothing.
- **`dc:license` is not consistently typed.** Grambank/PHOIBLE declare a string; Concepticon
  declares an object (`{"url": …, "name": …}`), which `_metadata_license` does not parse. Only
  ever harmless because every category states its licence explicitly from `cldf_licenses.py` —
  do not lean on that fallback for a CLLD Wordlist.

`fuzzy_threshold: "1.0"` again (the Grambank lever, above), for a *different* reason worth
keeping straight: concept sets **are** entities, but their glosses are minimal pairs by
design and `lang` is blank (a concept set is cross-linguistic), so the whole catalogue is one
fuzzy block. Measured with the real `find_fuzzy_pairs` over the real 4,034 sets at the 0.85
floor: **223 merge pairs spanning 299 sets** — `NETTLE`/`KETTLE`, `FOG`/`FROG`, `KNEEL`/`KNEE`,
`MONEY`/`MONKEY`, `FATHER'S SISTER`/`MOTHER'S SISTER`. Concepticon's id *is* the identity.

**The reconciler is read-only, and its cascade is id-first, then gloss.** The catalogue id has
no canonical schema column, so it rides in the node's `extra` overflow (the adapter leaves the
release's `ID` unmapped) and `read_concept_set_nodes` lifts it back out — the same overflow
round-trip the Lexibank cognate-set id uses. Gloss comparison folds only the
underscore-for-space convention `words-base.tsv` transcribes with (`NAPE_(OF_NECK)` ≡
`NAPE (OF NECK)`); the parentheticals are meaning-bearing. Anything short of full agreement is
**ambiguous** and held for a human — including both sides of a *crossed pair*, where a curated
row's `concepticon_id` and its `concepticon` gloss name different concept sets (the real run
found four: `MONEY`/1350 is really MONKEY, `DRIVE`/808 is really DRIP, `BRANCH`/826 is really
BRANCH (BIFURCATION), `THINK_(REFLECT)`/2271 is really THINK) and Concepticon's reserved id
`0` (`<NA>`, "not yet mapped"), which 249 curated rows point at. Nothing is ever written back
to the lexicon (Guiding Principle #8), and a test hashes `words-base.tsv` before and after a
reconcile run to prove it. Driver `scripts/reconcile_concepticon.py`; committed summary
`docs/concepticon-reconciliation.md`.

## Lexibank wordlists + COGNATE_WITH cognate stars (`lexibank_reconcile.py`, US-003)

A Lexibank CLDF **wordlist** (ABVD) is the same attribute-fact ingest as WALS/PHOIBLE —
one **Wordform** node per (language, concept) form, keyed by glottocode on
`language_code` / ISO on `lang`, `name` = `"<Concept>: <Form>"` (within-language-distinct
so the fuzzy merge doesn't collapse different concepts). `lexibank_reconcile.py` **reuses**
`typology_reconcile.build_coverage` for the per-language glottocode→ISO reconciliation and
adds a `CognateCoverage` (cognate sets / cognated forms / `COGNATE_WITH` edge count).
Category `lexibank-abvd.yml` + job `inputs/jobs/lexibank.yml`; committed summary
`docs/lexibank-reconciliation.md`; `words.tsv` is untouched (graph-side corpus). Three
things that bit here:

- **COGNATE_WITH is a representative STAR, never a clique.** A Lexibank `Cognateset_ID`
  groups forms across *thousands* of doculects — the linguistic linker's etymon-based
  cognate pass is a clique (`n(n-1)/2`), which for a 1,500-form ABVD set is ~1.1M edges
  (the whole of ABVD would be ~46M). The new cognate-**set** pass in
  `ontology/linguistic.py` (`_emit_cognate_sets`, keyed on the `cognateset` field, default
  on but a no-op when no node carries it) emits a star to each set's
  lexicographically-first csid (`n-1` edges). Cognacy is transitive within a set, so
  co-membership survives through the representative.
- **A cognate-set id must ride in the `extra` OVERFLOW, not a `_DIMENSION_REFS` field.**
  `build_corpus` runs linkers *after* re-reading the normalized TSV from disk
  (`corpus._read_normalized`), so a non-persisted `_DIMENSION_REFS` cell (like
  `parent_qid`/`etymon_qid`) is **gone** at link time — only a real schema column
  (`parent_code`) or the `extra` overflow survives the round-trip. So map
  `field.cognateset: Cognateset_ID` as an **unmapped** cell (it lands in overflow) and have
  the linker read it back out of `extra` (`LinguisticLinker._cognate_set`). The
  per-category `link` stage (in-memory) would see a dimension ref, but `build_corpus` does
  not — always verify a linker input reaches link time through disk, not just in memory.
- **`merge_rows` fuzzy uses Splink blocking, not O(k²) Python scanning.** Splink 4 runs in
  DuckDB and blocks normalized names on uncommon character bigrams within each `(:LABEL,
  lang)` domain before applying its Jaro-Winkler comparison level. Exact-name links and the
  union-find identifier-conflict guard remain in `merge.py`; the offline reconciliation
  cascade in `reconcile.py` stays behind its interface for one release. `FuzzyLinkStats` and
  the merge logger report baseline pairs, candidate pairs, matched pairs, and wall-clock, so
  a full Lexibank ingest can be measured rather than inferred from the old ~64M baseline.

## Per-dataset SPDX licence registry (`lexibank_licenses.py`, US-003)

Lexibank is a *collection* of independently-licensed datasets, so its licence is
**per-dataset, not per-collection** (AC2). `lexibank_licenses.py` maps a dataset id →
SPDX (`license_for`), each value read from that dataset's CLDF `dc:license`, plus a
CC-URL→SPDX normaliser (`spdx_from_license_url`, longest-stem-first so `by-nc-sa` beats
`by`). The category's `source.params.license` is the registry value for its dataset (a test
pins `lexibank-abvd`'s licence == `license_for("abvd")`). Most Lexibank datasets are
`CC-BY-4.0`, but the registry + normaliser admit share-alike / NC / CC0 so a differing
dataset stamps correctly — never default a licence into the graph.

## kaikki.org etymology-template → canonical edge mapping (`kaikki_etymology.py`, US-004)

`kaikki_etymology.py` is the pure, tested bridge from Wiktionary's etymology-template
vocabulary (the `{{bor|…}}`/`{{inh|…}}`/`{{cog|…}}` templates kaikki.org preserves in each
entry's `etymology_templates`) to the registered ontology edge `:TYPE`s. Only unambiguous
**directed** relation tokens map: `bor`/`lbor`/`slbor`/`obor`/`ubor` → `BORROWED_FROM`,
`inh`/`der` (+ `+` variants) → `DERIVED_FROM`, `cog` → `COGNATE_WITH`. Everything else is
unmappable and **skipped + reported** (`ExtractResult.skipped_tokens`) — never coerced:
display helpers (`m`/`l`/`mention`), ambiguous calques (`cal`/`clq`), and critically
`ncog`/`noncog` (the **non**-cognate assertion — mapping it would invert the claim).

- **Two arg layouts.** Borrowing/derivation templates put the destination lang in arg `1`,
  the source lang/term in args `2`/`3`; cognate templates put the cognate lang/term in
  args `1`/`2`. `extract_relations` reads whichever layout the token uses, so the
  `EtymologyRelation` always names the *target* (source-side) `(lang, term)`. A recognised
  token with a blank target term can't form an edge → also skipped (never overstates edge
  volume).
- **`relations_cell` / `parse_relations_cell`** serialise the mappable relations to the
  `etymology_relations` node cell (unmapped → `extra` overflow) and back; `parse` re-guards
  the `:TYPE` against the canonical set so a corrupt cell can never inject a non-registered
  edge type. The linker (`ontology/linguistic.py` `_link_etymology`) reads it back out of
  overflow and mints/reuses one `Term` node per `(lang, term)`. See `acquire/CLAUDE.md`.

## kaikki language coverage + edge/skipped-token report (`kaikki_reconcile.py`, US-004)

Reuses `typology_reconcile.build_coverage` for the per-language ISO reconciliation of the
ingested **Wordform** nodes (kaikki carries no glottocode, so the glottocode→ISO cascade
falls straight to the `lang` ISO key; kaikki's `lang_code` is the *Wiktionary* code, often
639-1, so most languages read as `new` — never auto-merged). `analyze_entries` tallies edge
volume by `:TYPE` + the skipped unmappable tokens **from the source JSONL** (pure, no corpus
build), so the two AC deliverables (edge volume recorded, unmappable tokens reported) are one
function. Driver `scripts/reconcile_kaikki.py`; committed summary `docs/kaikki-reconciliation.md`.

## SPDX licence → redistribution class registry (`license_class.py`, US-005)

The pure, tested bridge from a per-record SPDX `license` to the small set of **redistribution
classes** the packaged corpus partitions on (`orchestrate/package.py` `licenses` block):
`public-domain` (CC0), `attribution` (CC-BY), `share-alike` (CC-BY-SA), `non-commercial`
(CC-BY-NC*), `unstamped` (blank), `unknown` (unregistered). `classify_license` upper-cases +
strips, maps via `_SPDX_TO_CLASS`, and — crucially — an **unrecognised id falls to `unknown`,
never a permissive class** (verify-before-redistribute). `REDISTRIBUTION` carries the per-class
"what may be redistributed / what a trained model inherits" statement (US-005 AC3), reviewed
against each CC deed; the share-alike ML caveat is deliberately hedged (whether trained weights
are an "adaptation" of a CC-BY-SA DB is unsettled). Distinct from `lexibank_licenses.py`, which
maps a *dataset id* → SPDX; this maps an *SPDX id* → class. No I/O — unit-test without a build.

## Verified CLDF release licences (`cldf_licenses.py`, 118 US-1)

The evidence-bearing registry behind admission for the CLLD-published substrate (Decision
D4(a)): a **pinakes source id** → `VerifiedLicense(spdx, declared, release, metadata_url,
verified_on, note)`. Sibling of `lexibank_licenses.py` (which keys a *Lexibank dataset id*),
distinct from `license_class.py` (which keys an *SPDX id* → class). Two rules it exists to
enforce, both learned the expensive way:

- **Read the licence from the release's own CLDF metadata, never from a README or a sibling
  dataset**, and commit the URL + release you read it at so a reviewer can re-check rather
  than take it on faith. Concepticon is why: `concepticon/concepticon-data` carries **no
  LICENSE file at all** (404), and only the CLDF release's `dc:license` establishes CC-BY-4.0.
- **Never let a re-packaging loosen a licence, and never default one.** `license_for` *raises*
  for an unregistered source (no fallback — a source that cannot be verified goes in
  `UNVERIFIED_CLDF_SOURCES` and is not ingested; `unknown` is all-rights-reserved). Where a
  publisher contradicts itself, stamp the **more restrictive** statement and record the
  conflict on the entry: PHOIBLE's CLDF release declares `dc:license` CC-BY-**4.0** while
  phoible.org's own footer still asserts CC-BY-**SA**-3.0, so pinakes keeps `CC-BY-SA-3.0`.
  Separately, `phoible/dev` being **GPL-3.0** is a *code* repo licence — pinakes reads only
  the `cldf-datasets/phoible` data distribution, so no GPL duty attaches. Prose + citations:
  `docs/explanation/ATTRIBUTION.md` § *CLDF release licence verification*.

`test_cldf_licenses.py` pins that every registered id is known to `_SPDX_TO_CLASS` (so nothing
classifies `unknown` at admission), and **scans every committed `inputs/categories/*.yml`**:
any spec whose `source.params.source` is a registry key must stamp the registry's SPDX. A new
CLDF category is therefore covered the moment it lands — register the licence first.

## Reconciling an acquired corpus against a lexicon (`lexicon_reconcile.py`)

`lexicon_reconcile.py` is the thin data layer that folds a domain acquired from
Wikidata into the corpus without duplicating what pinakes already curates — it
wraps `reconcile.reconcile_pinakes`'s offline cascade (it adds **no** matching
logic). Used by `scripts/reconcile_civilizations.py` (the civilizations pilot, US-002).

- **`read_corpus_nodes`** loads a built `<corpus>/nodes/<type>.tsv` as reconciler
  `Row`s: strips Neo4j header suffixes (`csid:ID`→`csid`), wraps `:LABEL` in a list,
  drops empty cells. **GOTCHA — it drops the overflow (`extra`) column.** A stitched
  corpus stores the merge-provenance JSON there, and that cell is *not* re-parseable in
  isolation (`_decode_overflow` → `JSONDecodeError`), so carrying it onto a reconciler
  row makes `_region`/the cascade blow up. The cascade never needs it — drop it.
- **`read_lexicon_nodes`** loads a raw `data/source/lexicons/*.tsv` as the *existing* side: mints a
  QID-free `csid` from the row `id` (alias-anchored) or name, tags the canonical
  `:LABEL`, and — only if a `region_column` is given — supplies the region blocking key
  via the row's overflow JSON (the canonical schema has no `region` column).
- **Stricter fuzzy floor.** Pass `fuzzy_threshold` well above the library default
  (0.85 → the module default 0.93) for cross-source name matching: a *wrong* merge
  silently corrupts a curated node (German Empire→Roman Empire fuzzes 0.88), whereas a
  missed match only surfaces a duplicate for triage. Prefer `new` over a bad merge.

## Determinism boundary

Node/edge **counts** and the `nodes_by_label`/`edges_by_type` fingerprint
(`orchestrate/manifest`) are deterministic. But the `pinakes-export` adapter
stamps a blank `retrieved_at` with the ingestion wall-clock, so the *corpus bytes*
(hence a packaged tar.gz digest) are NOT reproducible across live builds — only the
committed fixture build (fixed `now()`) is byte-stable. See
`docs/convergence-build.md`.
