# Grambank typology coverage (D4(a) — tasklist 118 US-2)

Point-in-time snapshot of the **acquire → normalize → stitch → reconcile** step of the
Grambank v1.0 ingestion (Decision D4(a) §2, `docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`;
sibling of [`docs/wals-phoible-reconciliation.md`](wals-phoible-reconciliation.md)).
Reproduce with:

```bash
git clone https://github.com/grambank/grambank /tmp/grambank        # the CLDF release
# point inputs/categories/grambank.yml's source.query at /tmp/grambank/cldf
uv run pinakes_engine run inputs/jobs/grambank.yml          # ingest → normalize → stitch
uv run python scripts/reconcile_grambank.py          # reconcile → out/.../reconciliation
```

The machine-readable report (`out/grambank/reconciliation/report.{json,md}`) is gitignored
(it tracks the built corpus); this doc is the committed summary. Grambank is ingested via
the **reusable `cldf-dump` adapter** — no new adapter code, and no denormalisation step
either: the adapter reads the release's own `StructureDataset-metadata.json` and joins
`values.csv` → `languages.csv` / `parameters.csv` itself. Like WALS/PHOIBLE this is
*enrichment*: the join to the language lexicon is a **reconciliation**, not a graph descent
edge.

## Modelling (category `grambank.yml`, job `inputs/jobs/grambank.yml`)

- **Keyed by glottocode.** Each datapoint lands as its own **Typology** attribute-fact node
  carrying the language's Glottocode on `language_code` (the reconciler's primary blocking
  key). Grambank's `languages.csv` `ID` *is* the glottocode.
- **Per-record licence.** Every node's `license` column carries `CC-BY-4.0`, the id verified
  from the release's own `dc:license` and registered with its citation in
  `schema/cldf_licenses.py` (118 US-1). `tests/test_cldf_licenses.py` pins the category cell
  against that registry, so the spec cannot drift from the verified value.
- **Reconciliation** (`schema/typology_reconcile.py`, shared with WALS/PHOIBLE) rolls the
  facts up per language and classifies each distinct language against
  `data/source/lexicons/languages.tsv` by the **glottocode-first, then ISO 639-3** cascade. A
  code shared by more than one lexicon row is **ambiguous** and is never auto-merged.
- **Connectivity relaxed** (`min_component_fraction: 0.0`): typology facts are disjoint
  per-language attribute stars linking only to their synthetic type/category hubs.

### Two things Grambank does differently from WALS — and what they forced

Both WALS/PHOIBLE levers for keeping attribute facts distinct (`schema/CLAUDE.md`, *WALS /
PHOIBLE: attribute-fact nodes*) turned out to be unavailable here. This is the finding of
the story, not a footnote:

1. **The release ships no ISO 639-3 codes.** `languages.csv` declares `ISO639P3code` and
   leaves it **empty for all 2,467 languages** (verified against v1.0, 2026-08-18). So `lang`
   is blank on every Grambank node and cannot serve as the per-language fuzzy-merge *block*
   key the way it does for WALS/PHOIBLE — the whole 441k-row ingest would be one block. The
   ISO tier of the reconciliation cascade is likewise inert: every language below resolves,
   or fails to, on the **glottocode** tier alone.
2. **The feature names are near-twins by construction.** Grambank features are survey
   questions differing by a single word — "…where **sex** is a factor in class assignment?"
   (GB051) vs "…**shape**…" (GB052) vs "…**animacy**…" (GB053) vs "…**plant status**…"
   (GB054). Measured over the real 195 parameters at the 0.85 Jaro floor the dedup uses:
   **94** of them fuzzy-merge with another under the WALS-style `"<Feature>: <Value>"` name.
   The bare `GB0NN` id is worse (1,852 merged pairs — short ids lose to digit permutations),
   and the `Grambank_ID_desc` mnemonic ("GB051 GenderSex") still merges 63. There is no
   "distinct enough" name for Grambank.

Two category-only knobs replace them:

- **`field.name: ID`** maps Grambank's own **valueset id** (`GB020-stan1293` — the id behind
  <https://grambank.clld.org/valuesets/GB020-stan1293>) onto `name`. It is unique per
  (language, feature) by construction, so neither the exact-name pass nor the csid mint
  (which anchors a source-less node on `(name, lang)`) can collide even with `lang` blank.
  Nothing readable is lost: the adapter still sets `parameter_name` (the question) and
  `value` (the code), and `Code_ID` / `Comment` / `Source` / `Source_comment` / `Coders` /
  `Language_ID` ride into the node's `extra` overflow.
- **`fuzzy_threshold: "1.0"`** turns fuzzy entity resolution off for the category
  (`schema/pipeline.py` `category_fuzzy_threshold`; `merge_rows` skips the Splink pass
  outright at 1.0). Attribute facts are not entities — two facts are never the same thing
  however alike their labels read — so this is the honest setting for *any* fact ingest, and
  it is also what makes a 441k-row normalize tractable.

The counterfactual is a test, not a claim: the committed 24-datapoint fixture collapses to
**3** nodes under the WALS-style spec
(`tests/test_grambank_category.py::test_the_wals_style_spec_would_lose_most_of_the_same_fixture`).

## Result (the full Grambank v1.0 catalogue)

Numbers below are from a **complete** local ingest of the `grambank/grambank` CLDF release —
not the fixture. The committed fixture (`tests/fixtures/grambank`, 4 languages × 6 features,
rows copied verbatim from the release) is what keeps the job and the tests network-free.

### Coverage

| metric | count |
| --- | --- |
| datapoints in `cldf/values.csv` | 441 663 |
| **total facts ingested** | **441 663** (zero loss — one node per datapoint) |
| distinct languages | **2 467** |
| facts — `typology` | 441 663 (2 467 languages) |
| facts — licence `CC-BY-4.0` | 441 663 (100%) |
| features per language | median **195**, min 4, max 195 |

Value distribution as coded upstream: `0` 242 782 · `1` 112 315 · `?` 79 638 · `2` 5 410 ·
`3` 1 518. The **`?` datapoints are ingested, not dropped**: in Grambank `?` is a coded
verdict ("the source does not permit a determination"), which is information about the
documentation, and discarding it would silently overstate how much of the world is
described. They are distinguishable at query time by the node's `value` cell.

### Language reconciliation

| metric | count |
| --- | --- |
| distinct languages (incoming) | 2 467 |
| existing (curated `data/source/lexicons/languages.tsv`) | 1 099 |
| matched (already curated) | **348** |
| new (candidates to add) | **2 119** |
| ambiguous (held for triage) | **0** |
| **union distinct** | **3 218** |

- **One tier, by necessity.** All 348 matches are on the **glottocode** tier (confidence
  1.0); the ISO 639-3 fallback contributes nothing because Grambank publishes no ISO codes.
  A curated language whose lexicon row carries an ISO code but no glottocode therefore reads
  as `new` here even when it is the same language — Swahili is one such case. That is the
  conservative outcome by design: a missed match surfaces a duplicate for triage, a wrong
  merge corrupts a curated row (Guiding Principle #8).
- **Zero ambiguous.** No glottocode in the ingest is claimed by more than one lexicon row,
  so nothing was withheld for triage.
- **2 119 new languages** is the headline breadth number: Grambank alone nearly triples the
  language coverage of the curated lexicon (1 099 rows), and every one of those candidates
  arrives with up to 195 grammatical features already attached.
- **The report names languages by glottocode**, not by their English name: Grambank's value
  rows carry no `Language_Name`, and the adapter joins only the language's codes onto a
  value record. The glottocode is the join key, so the report is complete — just terser than
  the WALS one.
- **Provenance & QA.** Every node carries `source=grambank`, a per-record `source_url`
  (`https://grambank.clld.org/valuesets/{id}`), `source_query`, `retrieved_at` (ISO-8601
  UTC), `confidence=0.8` (curated-verified rubric) and `license=CC-BY-4.0`. **Corpus QA on
  the full run: ok** — 441 665 nodes / 883 326 edges, row count PASS, duplicate rate 0,
  provenance completeness 1.000, dangling-edge rate 0, connectivity 100%. The job also
  exported 5 299 964 Datalog facts. End-to-end wall clock ~11 min (acquire 12.7 s for
  441 663 rows; the neo4j/Datalog export is the slow half), 8.4 GB peak RSS.

### One engine bug this ingest found

`pipeline.read_raw_records` read the acquired `records.jsonl` with `str.splitlines()`, which
breaks on U+2028 / U+2029 / U+0085 — characters that are *legal* inside a JSON string and
that `json.dumps(ensure_ascii=False)` leaves raw. A single U+2028 in one Samoan example
sentence (`GB301-samo1305`) truncated that record and failed the entire 441 663-row normalize
stage. The reader now splits on `\n` alone, which is what JSON Lines means; regression test
in `tests/test_grambank_category.py`.

## Re-run on the Glottolog substrate (113 US-2)

The numbers above are the 118 run, reconciled against the **1,099-row** hand-curated
language lexicon. 113 US-1 replaced that spine with the Glottolog catalogue, so the
ingest was re-executed against the same real release on 2026-08-19 and re-reconciled.
The ingest is unchanged (441,663 facts, 2,467 languages, 100% CC-BY-4.0); **the join
is transformed**:

| metric | against 1 099 curated rows (118) | against the 8 698-row substrate (113) |
| --- | --- | --- |
| matched (already curated) | 348 (14%) | **2 156 (87%)** |
| new (candidates to add) | 2 119 | **311** |
| ambiguous (held for triage) | 0 | **0** |
| union distinct | 3 218 | 9 009 |

That is the D4(a) thesis measured on a second source: the substrate turns a typology
release from *mostly new entities* into *mostly enrichment of entities pinakes already
holds*. All 2,156 matches are on the **glottocode** tier (Grambank publishes no ISO
codes), and the 311 that remain new are Grambank languages Glottolog files at
dialect level, which 113 US-1 deliberately did not append to `languages.tsv`.

**Committed per-language coverage:**
[`docs/reference/grambank-language-coverage.tsv`](../../docs/reference/grambank-language-coverage.tsv)
— one row per Grambank language (`glottocode`, `iso639_3`, `name`, `facts`,
`lexicon_outcome`, `match_tier`, `matched_csid`), written by
`scripts/reconcile_grambank.py` from the same
`schema/glottolog_reconcile.classify_glottolog` cascade the summary counts, so the
table and the summary beside it cannot disagree. It is the artifact that answers "is
*my* language covered, and by how many features?", which no aggregate can.

## What is not here

- **No edges.** A typology fact yields no linguistic edge of its own (`docs/sources-linguistic.md`),
  so the corpus holds only the structural `INSTANCE_OF` / `MEMBER_OF_CATEGORY` edges.
  Grambank's `families.csv` (Newick trees) is a genealogy and is Glottolog's job, not this
  category's.
- **No lexicon write-back.** `data/source/lexicons/languages.tsv` is untouched; the 2 119 new
  candidates are a reconciliation *report*, not an ingest into the curated corpus.
