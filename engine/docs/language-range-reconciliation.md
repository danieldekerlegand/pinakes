# Language range polygons — the Glottography ingest (113 US-2)

Point-in-time record of the **prepare → acquire → normalize → stitch → reconcile →
write-back** run that closed the one Phase-15 domain Wikidata could not supply
(`language-range-polygons`, ROADMAP §8.4, at 135/200 before this run). Sibling of
[`glottolog-reconciliation.md`](glottolog-reconciliation.md). Reproduce with:

```bash
# 1. the networked step (human-side): a Glottography CLDF speaker-area release
git clone https://github.com/Glottography/asher2007world /tmp/asher2007world
# 2. prepare it — join languages.csv on, rewrite the properties, simplify
uv run python scripts/prepare_glottography_release.py \
    --release /tmp/asher2007world/cldf/contemporary \
    --out out/language-ranges/release \
    --range-type current --time-period-start 2007 \
    --time-period-label "Contemporary speaker area (Asher & Moseley 2007)"
# 3. point inputs/categories/language-range-polygons.yml's source.query at it, then
uv run pinakes_engine run inputs/jobs/language-ranges.yml
# 4. curate + land (from the repo root)
npx tsx scripts/acquire-language-range-additions.ts
npx tsx scripts/import-from-engine.ts \
    --add-rows scripts/data/language-range-polygons-additions.tsv \
    --target language-range-polygons.tsv
```

## The source, and why this one

Glottolog carries a **point** per languoid and no areas; Wikidata carries no inline
range geometry for these languages (the reason `--enrich` dropped its `range_geojson`
column as dead, `scripts/CLAUDE.md`); Ethnologue's WLMS polygons are proprietary. The
open publisher of language **areas** is [Glottography](https://github.com/Glottography),
the CLLD organisation that digitises *published* language maps into glottocode-keyed
CLDF GeoJSON.

**`Glottography/asher2007world`** — areas digitised from Asher & Moseley (eds.) 2007,
*Atlas of the World's Languages*, 2nd edn, Routledge — is the world-scale member of
that collection: 4,062 contemporary + 4,500 traditional speaker areas.

- **Licence: CC-BY-4.0**, verified from the release's own
  `cldf/contemporary/contemporary-metadata.json` (`"dc:license":
  "https://creativecommons.org/licenses/by/4.0/"`), its top-level `metadata.json`
  (`"license": "CC-BY-4.0"`) and its README, and registered with its citation in
  `schema/cldf_licenses.py` as `glottography-asher2007world`. It classifies
  `attribution` → **permissive core** at 117's admission gate.
- **Registered per DATASET, not per organisation.** Glottography publishes ~30
  digitised map datasets and they do **not** share one licence — github's licence
  detection reads `NOASSERTION` on `wurm1981pacific`, `haynie2019modern` and
  `bowern2021australia`. A `glottography` blanket registry key would have stamped a
  licence some of them do not carry.

## Three things a real Glottography release does that the fixture did not

The 109 spec was written against a hand-made "Glottolog-style" fixture. Measured
against the real release on 2026-08-19:

1. **Its feature properties are the *rendering* vocabulary.** `languages.geojson`
   carries `title` / `fill` / `fill-opacity` / `family` plus the CLDF reference
   `cldf:languageReference` — there is no `glottocode`, no `iso639_3` and no `name`
   for the adapter's inference chain to find, so every area would have attached to
   nothing. `engine/scripts/prepare_glottography_release.py` joins the sibling
   `languages.csv` on by glottocode and rewrites the properties into the ones the
   category maps (the Glottography analogue of `prepare_glottolog_release.py`).
2. **`ISO639P3code` is declared and empty** — 0 of 4,062 areas carry one, exactly as
   Grambank's language table does. The ISO tier of the reconciliation cascade is inert
   for this source: **every** match below is on the glottocode.
3. **The coordinates are digitisation-precise, not survey-precise.** 2,227,958
   positions over 4,062 areas — 93 MB — at up to 15 decimal places, for polygons
   traced from printed atlas pages whose own resolution is ~20 km per millimetre of
   ink. The preparation step simplifies (Douglas–Peucker, **0.01° ≈ 1.1 km**, plus
   4-decimal rounding): **275,176 positions retained (12.35%)**, 7.0 MB, and every
   feature carries `simplified_tolerance_degrees` so the transformation is recorded in
   the corpus rather than implied by the file size. An area *smaller* than the
   tolerance is kept whole at finer precision rather than dropped — 6 of the 4,062 are,
   and dropping them would have deleted exactly the languages a range map is most
   useful for.

The category also takes 118's **`fuzzy_threshold: "1.0"`** lever: a glottocode is the
identity, and these names are near-twins by construction (each area is named for its
language, so "West Makian"/"East Makian" are one Jaro hair apart).

## Result

### Ingest (`inputs/jobs/language-ranges.yml`)

| metric | count |
| --- | --- |
| speaker areas in the prepared release | 4 062 |
| **areas ingested** | **4 062** (zero loss — one node per area) |
| corpus nodes / edges | 4 064 (incl. 2 synthetic hubs) / 8 124 structural |
| areas — licence `CC-BY-4.0` | 4 062 (100%) |
| corpus QA | **ok** — duplicate rate 0, dangling-edge rate 0, connectivity 100% |

Provenance per record: `source=glottography-asher2007world`,
`source_url=https://github.com/Glottography/asher2007world` (Glottography publishes no
per-area landing page, so a per-glottocode URL would be **fabricated**),
`source_query`, `retrieved_at`, `confidence=0.8`, `license=CC-BY-4.0`, and the atlas's
own `dc:bibliographicCitation` in `sources`.

### Reconciliation against `languages.tsv` (the Glottolog substrate 113 US-1 landed)

| metric | count |
| --- | --- |
| areas (incoming) | 4 062 |
| curated languages (existing) | 8 698 |
| matched — glottocode tier | **3 801** |
| matched — ISO 639-3 tier | 0 (the release ships no ISO codes) |
| ambiguous (held, never merged) | **0** |
| unmatched (no lexicon row) | **261** |
| already carrying a curated polygon of this range type | **56** |
| **emitted** | **3 745** |

- **The substrate is what makes this land.** Against the pre-113 lexicon of 1,099
  languages this ingest would have matched a few hundred; against the 8,698-row
  Glottolog-anchored spine it matches **93.6%** of the areas on the glottocode alone.
- **A polygon with no language is not written.** 261 areas name a languoid the lexicon
  does not carry (Glottolog dialect-level languoids, which 113 US-1 deliberately did
  not append, and a handful of codes retired since the atlas). They are withheld and
  counted, never written with a dangling `language_id`.
- **`family_id` comes from the matched lexicon row**, never from the release's family
  *name* ("South Omotic" is not a lexicon id). 99 matched languages carry no family in
  the lexicon, so their polygon's `family_id` is blank rather than guessed.
- **Curated polygons are never displaced.** 56 areas describe a language that already
  has a `current` polygon; the curated row stands.

### Landed

`data/source/lexicons/language-range-polygons.tsv`: **135 → 3 880 rows**
(`--add-rows` reported 3 745 added / 0 skipped / 0 conflicts), through the committed
replay source `scripts/data/language-range-polygons-additions.tsv` (4.2 MB).

> **Re-running is a no-op, but it reports 3 745 *conflicts*, not skips.** The target
> lexicon has no `name` or `wikidata_qid` column, so the write-back's two "duplicate"
> tests cannot fire and every row is caught by the id-collision test instead. Nothing is
> appended and nothing is overwritten — `added: 0, updated: 0, rowsAfter == rowsBefore` —
> but the wording is alarming if you expect the civilizations-style `skipped` report. The
`/api/data-quality` coverage for `language-range-polygons` moves **135/200 → 3 880/200**
— from the one domain under target to 19× its target, and Phase-15 coverage to
**15/15**.

## What is not here

- **The `traditional` half of the release** (4 500 "time of contact" areas) is not
  landed. It is a second, historically-typed range per language — genuinely valuable
  for a deep-history atlas and directly supported by the lexicon's `range_type` /
  `time_period_*` columns — but it doubles the layer and is a separate curation call:
  run the same three commands with `--release cldf/traditional --range-type historical`
  to add it.
- **No route-level pagination.** The layer `/api/map/language-range-polygons` serves is
  now ~4 MB of geometry rather than ~300 KB. That is the honest cost of a substrate
  ingest on a route that returns its whole layer; adding pagination or a tile route is
  a service change, not this run's.
- **No curated row is retired.** The 56 skipped areas and any duplicate coverage
  between a curated polygon and a Glottography one are 119's business, deliberately
  separate so the ingest can be reviewed before anything curated is displaced.
