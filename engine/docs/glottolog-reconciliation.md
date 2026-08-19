# Glottolog reconciliation report

Point-in-time snapshot of the **acquire → normalize → stitch → reconcile → write-back**
run of the Glottolog ingestion. Originally written for the 8-row fixture slice
(source-breadth Phase 4, US-001); **rewritten for the substrate run** that executed it
against a real release (Decision D4(a) §2,
[`docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`](../../docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md);
tasklist 113 US-1). Reproduce with:

```bash
# 1. the one networked step — download a Glottolog CLDF release
curl -sSL -o /tmp/gl.zip https://github.com/glottolog/glottolog-cldf/archive/refs/tags/v5.3.zip
unzip -q /tmp/gl.zip -d /tmp/glottolog-cldf

# 2. materialise the immediate-parent column the release does NOT ship (see below)
uv run python scripts/prepare_glottolog_release.py \
    --release /tmp/glottolog-cldf/glottolog-cldf-5.3/cldf \
    --out out/glottolog/release

# 3. point categories/glottolog.yml's source.query at out/glottolog/release, then
uv run pinakes_engine run inputs/jobs/glottolog.yml   # ingest → normalize → stitch
uv run python scripts/reconcile_glottolog.py          # reconcile → out/.../reconciliation

# 4. curate the reconciliation-new rows into the two COMMITTED replay TSVs, and land them
npx tsx scripts/acquire-glottolog-additions.ts
npx tsx scripts/import-from-engine.ts --add-rows scripts/data/glottolog-families-additions.tsv  --target families.tsv
npx tsx scripts/import-from-engine.ts --add-rows scripts/data/glottolog-languages-additions.tsv --target languages.tsv
```

Steps 1–3 need egress and produce only gitignored output. **`scripts/data/glottolog-{languages,families}-additions.tsv`
are the committed, network-free replay source** — step 4, CI and the QA gate replay those and
never touch the network.

## The release: Glottolog 5.3 as CLDF (`glottolog/glottolog-cldf` v5.3)

| metric | count |
| --- | --- |
| languoids in the release | **27 177** |
| — family-level | 4 853 |
| — language-level | **8 618** |
| — dialect-level | 13 706 |
| languoids with an immediate parent | 26 748 |
| top-level roots (families + isolates) | 429 |
| languoids carrying an ISO 639-3 code | 8 184 |

Licence **`CC-BY-4.0`**, verified from the release's own `cldf/cldf-metadata.json`
`dc:license` and registered with its citation in
[`schema/cldf_licenses.py`](../src/pinakes_engine/schema/cldf_licenses.py) — **not**
`CC-BY-SA-3.0`, which both 107's and 113's tasklist descriptions had asserted. See
[`docs/explanation/ATTRIBUTION.md`](../../docs/explanation/ATTRIBUTION.md) *§CLDF release
licence verification*. `tests/test_cldf_licenses.py` pins the category spec's cell against
that registry, so the spec cannot drift from the verified value.

## Two things the real release does that the fixture did not

Both were found by running the shipped spec against the real thing, and both are the
finding of this story rather than a footnote (the reusable form is in
[`schema/CLAUDE.md`](../src/pinakes_engine/schema/CLAUDE.md)).

1. **The release ships no `Parent_ID` column.** `languages.csv` carries `Family_ID` — the
   family **root** — and the immediate parent lives in the `classification` *parameter* of
   `values.csv`, as a slash-separated glottocode path from the root down to (not including)
   the languoid. The adapter infers `parent_code` as `Parent_ID → ParentID → Family_ID →
   Language_ID`, so a raw release **silently succeeds** and flattens all 26 748 parented
   languoids onto their 429 roots: a two-level star, not a genealogy. The committed 8-row
   fixture had invented the column, which is why 107 never saw this.
   `scripts/prepare_glottolog_release.py` materialises it (and passes through a release
   that already ships one) — the Glottolog analogue of the WALS/PHOIBLE denormalisation
   step, category-side, no adapter code.
2. **Entity resolution had to be turned off** (`fuzzy_threshold: "1.0"`, the lever 118 US-2
   added). A glottocode *is* the identity and Glottolog holds no internal duplicates, so
   every fuzzy merge here is a false one. Measured on the real 27 177-languoid release at
   the shipped 0.85 Jaro floor: 320 matched pairs and **135 distinct languoids destroyed** —
   131 dialects, the languages *Afghanistan Gorbat* and *Tequistlateco Chontal*, and the
   families *East Chadic A.2* and *West Chadic A.2-3*. Glottolog names are systematically
   near-twinned ("Coatlín Mixe" / "Camotlín Mixe"), and the `lang` block key cannot save it:
   only 8 184 of 27 177 languoids carry an ISO code, so 18 993 fall in a single block.
   With the lever set, the ingest is **lossless**: 27 177 in, 27 177 out.

## Result of the ingest (full v5.3 catalogue)

| metric | value |
| --- | --- |
| `:Language` nodes (+ 2 synthetic type/category hubs) | **27 177** (27 179 total) |
| edges | 81 102 |
| — `DESCENDS_FROM` genealogy (`linguistic`) | **26 748** |
| — structural (`instance-of` / `member-of-category`) | 54 354 |
| connectivity | **1 component, 100 % of nodes** |
| corpus QA | ok — duplicate rate 0, dangling-edge rate 0, provenance completeness 0.753 |
| Datalog facts | 459 820 |
| records carrying `license=CC-BY-4.0` | **27 177 / 27 177 (100 %)** |

Provenance on every node: `source=glottolog`,
`source_url=https://glottolog.org/resource/languoid/id/<glottocode>` (Glottolog's own
resolver — no URL is fabricated), `source_query`, `retrieved_at` (ISO-8601 UTC),
`confidence=0.8` (the curated-verified rubric class) and `license=CC-BY-4.0`. Every record
is admitted through 117's gate: `CC-BY-4.0` classifies `attribution`, so the whole ingest
lands in the **permissive core** tier, stored at admission and never re-derived.

## Reconciliation against the curated corpus

Matching logic: [`schema/glottolog_reconcile.py`](../src/pinakes_engine/schema/glottolog_reconcile.py).
Languages run a **two-key offline cascade** — **glottocode first** (Glottolog's own primary
identifier, carried on each node as `language_code`), then **ISO 639-3** (the languoid's
`ISO639P3code`, in the node overflow). Families run their own cascade — **glottocode first,
then normalised name** — because `families.tsv` carries no ISO code and its curated rows are
keyed on prose ids (`sino_tibetan__sinitic`); 113 US-1 added a `glottocode` column to that
lexicon so the strong key exists from now on. **A code (or name) shared by more than one
lexicon row is `ambiguous` and is never auto-merged.**

| | languoids in | curated rows | matched | ambiguous | new |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole catalogue vs `languages.tsv` | 27 177 | 1 099 | 947 | 24 | 26 206 |
| **language-level** vs `languages.tsv` | 8 618 | 1 099 | **909** | 22 | 7 687 |
| **family-level** vs `families.tsv` | 4 853 | 543 | **206** | 32 | 4 615 |

Counted the other way round — the number **119** acts on — Glottolog matches **907 of the
1 099 curated language rows** (the 909 above collapse onto 907 distinct rows) and **206 of
the 543 curated family rows**. The curated language spine carries 1 031 ISO 639-3 codes but
only 576 glottocodes, so the ISO tier of the cascade is doing most of the work; the 192
unmatched language rows and 337 unmatched family rows are the audit 119 inherits.

## What landed in the lexicons

Only Glottolog's own two **spine** levels are appended. Dialect-level languoids
(13 706 of them) stay in the graph corpus and are deliberately **not** appended:
`languages.tsv` is not a dialect register, and the spine 119 audits is languages +
families.

| lexicon | before | added | after | withheld |
| --- | ---: | ---: | ---: | --- |
| `data/source/lexicons/families.tsv` | 543 | **4 607** | **5 150** | 206 matched · 32 ambiguous · 8 name collisions |
| `data/source/lexicons/languages.tsv` | 1 099 | **7 599** | **8 698** | 909 matched · 22 ambiguous · 88 name collisions |

Both `--add-rows` runs reported **0 skipped, 0 conflicts** — `scripts/acquire-glottolog-additions.ts`
pre-applies the same reconciliation *and* the write-back's own duplicate-name normalisation, so
nothing is silently dropped between the candidate count and the added count. No curated cell is
overwritten: the write-back is append-only by construction.

**Foreign keys are resolved through the reconciliation, never emitted raw.** A new language's
`family_id` (and a new family's `parent_id`) points at the *lexicon id* of its immediate
Glottolog parent — the parent's existing curated id when the parent matched, its minted
glottocode id when the parent is new, and **blank** when the parent was withheld as ambiguous
or name-colliding (16 languages and 100 families). A blank foreign key is a missing edge; a
guessed one would be a wrong edge.

### The residual, stated rather than hidden

**172 of the 7 599 appended language rows are invisible to `/api/languages`.**
`pinakes.lexicons.storage.load_languages` enforces its own rule — *a language without a
family is not a language* — so a row with a blank `family_id` is absent from every
downstream read. Glottolog's **183 isolates** have no family *by definition*
(`Is_Isolate=true`, no `Family_ID`, no classification path), and a handful more are the
languages whose parent was withheld as ambiguous. `languages.tsv` holds 8 698 rows;
`load_languages` reads 8 526 of them. Neither number is wrong: the file is the corpus, the
loader is the API's view of it, and the gap is exactly the isolates. Giving an isolate a
synthetic one-member family would make it visible, but it would be a node Glottolog does
not publish — so it is left for 119 to decide with the rest of the spine.

Gate after the run: `bun run convergence-qa` **PASS** — 0 drift, 0 attribution and 0 dedup
regressions against `docs/reference/convergence-qa-baseline.json`
(`duplicateCsids` 0, `ambiguousPinakesIds` 0, `edgesWithUnresolvedEndpoint` 0 all held;
reconciliation `ambiguous` improved 302 → 297, so the ratchet was left where it is rather than
tightened mid-run).
