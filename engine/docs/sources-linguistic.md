# Linguistic sources — vetted candidates

The prior-art pass (`docs/prior-art.md`) closed with linguistic sources marked
**unconfirmed**: "Linguistic sources (language-family trees, etymological
networks) … have no confirmed open structured source yet." This document closes
that gap. It evaluates each candidate lead for **coverage**, **format**, and
**license**, records the **Wikidata properties** that express the ontology's
linguistic edges (`DESCENDS_FROM` / `BORROWED_FROM` / `COGNATE_WITH`, see
`docs/data-model.md`), and picks one source that is **ingestible today** with the
existing acquisition stack.

## Candidate comparison

| Source | Coverage | Format | License | Ingestible now? |
|---|---|---|---|---|
| **Glottolog** 5.x | ~26k languoids; full genealogical family trees; glottocodes + ISO 639-3 | CLDF StructureDataset (CSV, tab/comma); GitHub + Zenodo dumps | CC-BY-SA 3.0 | Dump adapter (not yet built — `chief/107`, proposed) |
| **Wikidata** language-family properties | Languages, families, proto-languages as items; lexemes for etymology | SPARQL → native TSV/CSV/JSON | CC0 1.0 | **Yes** — existing `wikidata-sparql` adapter |
| **WALS** (2020) | ~2.6k languages × ~190 structural features (phonology/grammar/lexicon) | CLDF StructureDataset (CSV); GitHub + Zenodo dumps | CC-BY 4.0 | **Yes** — shipped dump adapter (US-002; see Decision §3) |
| **Grambank** v1.0 | 195 binary/ordinal grammatical features × 2,467 languoids = 441,663 datapoints; glottocode-keyed (**no ISO 639-3 codes**) | CLDF StructureDataset (CSV); GitHub + Zenodo | CC-BY 4.0 | **Yes** — shipped on the reusable `cldf-dump` adapter, category-only (118 US-2) |
| **PHOIBLE** 2.0 | ~3k inventories, ~2.1k languages; segment/phoneme inventories | CLDF dataset (CSV); GitHub + Zenodo dumps | CC-BY-SA 3.0 | **Yes** — shipped dump adapter (US-002; see Decision §3) |
| **Concepticon** v3.4.0 | 4,034 comparative **concept sets** (gloss + definition + semantic field + ontological category) — the catalogue `words-base.tsv` was transcribed from | CLDF **Wordlist** (CSV); GitHub + Zenodo | CC-BY 4.0 (on the *release*; the curation repo ships no LICENSE) | **Yes** — shipped on the reusable `cldf-dump` adapter, category-only (118 US-3) |
| **Lexibank** wordlists (e.g. ABVD) | Concept/form wordlists across languages, many with expert cognate judgements; ABVD alone spans ~1,050 glottocodes | CLDF Wordlist (CSV); GitHub + Zenodo dumps | Per-dataset (mostly CC-BY 4.0) | Dump adapter — category-only |
| **Wiktionary** etymology (via **kaikki.org** / wiktextract) | Broad cross-language etymologies/cognates/borrowings — the template vocabulary machine-parsed to structured JSON | kaikki.org JSONL (one object per word sense group) | CC-BY-SA 3.0 + GFDL | **Yes** — `kaikki` JSONL adapter |

### Glottolog
The canonical open **language-family tree**: every languoid carries its
`Family_ID` (top-level family glottocode) and `Language_ID` (parent language for
dialects), which is exactly the `DESCENDS_FROM` genealogy this project links on.
The CLDF release `languages.csv` columns are:
`ID, Name, Macroarea, Latitude, Longitude, Glottocode, ISO639P3code, Level,
Countries, Family_ID, Language_ID, Closest_ISO369P3code,
First_Year_Of_Documentation, Last_Year_Of_Documentation, Is_Isolate`.
Best next target for a dedicated dump adapter; CC-BY-SA requires attribution +
share-alike, so the licence string must travel with each record (as the Getty
and Pleiades adapters already do).

### Wikidata language-family properties — **the pick**
Items model languages (`instance of` language, `Q34770`), language families
(`Q25295`), and proto-languages; the genealogy is the **`subclass of` (`P279`)
chain** up to a family root such as Indo-European (`Q19860`). Etymology lives at
the **lexeme** layer. Coverage is uneven versus Glottolog but it is **CC0** and,
crucially, reachable **with no new code**: the existing `wikidata-sparql` adapter
already returns native TSV. This is the source the shipped category spec uses
(`inputs/categories/indo-european-languages.yml`).

### WALS / PHOIBLE
Typological and phonological **feature** datasets rather than genealogies — they
enrich language nodes (structural attributes, phoneme inventories) but do not by
themselves yield the linguistic *edges*. Both are clean CLDF/CSV dumps; WALS is
CC-BY 4.0, PHOIBLE CC-BY-SA 3.0. **Both shipped** as dump-adapter ingests
(US-002 — Decision §3 records them done), so of the CLDF trio only Glottolog's
adapter remains to build (`chief/107`).

### Grambank
WALS's natural partner: the same glottocode key, a different question set. Grambank v1.0
codes 195 **binary/ordinal grammatical** features over 2,467 languoids — 441,663 datapoints,
the largest open typological release — and ships as a plain CLDF StructureDataset, so it is a
category-only ingest on the reusable `cldf-dump` adapter (`inputs/categories/grambank.yml` +
`inputs/jobs/grambank.yml`), with no denormalisation step. Like WALS it is enrichment: each
datapoint is a `Typology` attribute-fact node keyed by glottocode, and the language join is a
reconciliation, not a descent edge.

Two Grambank-specific traps, both documented with their measurements in
`docs/grambank-reconciliation.md`: the release ships **no ISO 639-3 codes at all** (the
`ISO639P3code` column exists and is empty for every language), and its feature names are
survey questions differing by one word, so *no* name synthesised from them survives the
dedup's fuzzy pass. The category therefore names each fact by Grambank's own **valueset id**
(`GB020-stan1293`) and turns fuzzy entity resolution off (`fuzzy_threshold: "1.0"`) — the
setting any attribute-fact ingest should carry.

### Concepticon
The **concept-set catalogue** — 4,034 cross-linguistic comparative concepts, each with a
gloss (`NAPE (OF NECK)`), a definition, a semantic field and an ontological category.
`data/source/lexicons/words-base.tsv` has always carried a hand-transcribed `concepticon`
gloss + `concepticon_id` on every row, so ingesting the release turns an informal
transcription into a maintained upstream artifact
(`inputs/categories/concepticon.yml` + `inputs/jobs/concepticon.yml`, category-only on the `cldf-dump`
adapter). It is **not** a lexicon rewrite: the join is a reconciliation report
(`schema/concepticon_reconcile.py`, `docs/concepticon-reconciliation.md`) and curated cells
are never overwritten.

Three things this source does unlike every other linguistic ingest here:

- **The payload is the release's `ParameterTable`, not its value table.** Concepticon
  publishes as a CLDF Wordlist whose tables are named for what they hold: `concepticon.csv`
  is the ParameterTable (the concept sets), `glosses.csv` is the FormTable, `concepts.csv`
  (55 MB) is the concept-list entries. The spec names `values_table` **and**
  `parameters_table` explicitly — the first so the row source is the concept sets, the
  second so a full run does not read the 55 MB fallback for nothing.
- **A concept set belongs to no language**, so `lang` and `language_code` are blank by
  design. `records: languages` would have been the wrong route twice over: it also infers
  `language_code` from a row's `ID`, stamping a concept-set number into the glottocode column.
- **Fuzzy entity resolution is off** (`fuzzy_threshold: "1.0"`). Measured over the real 4,034
  sets at the 0.85 floor: 223 merge pairs spanning 299 sets — `NETTLE`/`KETTLE`, `FOG`/`FROG`,
  `MONEY`/`MONKEY`, `BLOW (WITH MOUTH)`/`BLOW (WITH NOSE)`. Concepticon's id *is* the identity.

### Lexibank wordlists (ABVD)
Lexibank aggregates hundreds of independently-published CLDF **wordlist** datasets
(concept/form tables keyed by language) — the lexical breadth `words.tsv` only
approximates from ~108 curated languages. It is a **graph-side** corpus, not a
`words.tsv` rewrite: each form lands as a `Wordform` attribute-fact node keyed by
glottocode, and forms sharing a source **cognate set** are linked with
`COGNATE_WITH` (a representative star — a Lexibank cognate class can span thousands
of doculects, so a clique is intractable). The shipped ingest is **ABVD**
(Austronesian Basic Vocabulary Database): ~2,000 doculects over **~1,050 distinct
glottocodes** with ~250k expert cognate judgements, plain CLDF CSV — a category-only
tabular-dump ingest (`inputs/categories/lexibank-abvd.yml` + `inputs/jobs/lexibank.yml`).
**Licence is per-dataset, not per-collection:** Lexibank licences vary by dataset
(most CC-BY 4.0, but the ecosystem also holds share-alike / non-commercial data), so
the SPDX id is resolved from the per-dataset registry
(`src/pinakes_engine/schema/lexibank_licenses.py`) — ABVD is `CC-BY-4.0`. See
`docs/lexibank-reconciliation.md`.

### Wiktionary etymology (via kaikki.org)
Richest etymological/cognate coverage — and no longer deferred. Rather than parse
raw wikitext (a research effort of its own), the `kaikki` JSONL adapter ingests
**kaikki.org**'s wiktextract-parsed extracts, which preserve each entry's etymology
templates (`{{bor|…}}`, `{{inh|…}}`, `{{cog|…}}`, …) as structured `{name, args}`
objects. `schema/kaikki_etymology.py` maps the directed-relation tokens onto the
canonical edge vocabulary (`BORROWED_FROM` / `DERIVED_FROM` / `COGNATE_WITH`) and
skips + reports every unmappable token (display helpers, ambiguous calques, and the
`ncog` **non**-cognate assertion — never mis-typed). Category `inputs/categories/kaikki.yml`
+ job `inputs/jobs/kaikki.yml`; per-record `CC-BY-SA-3.0` (dual GFDL). See
`docs/kaikki-reconciliation.md` (source-breadth US-004).

## Wikidata properties for the linguistic ontology edges

The ontology's linguistic `:TYPE`s (`src/pinakes_engine/ontology/registry.py`)
map onto Wikidata as follows. Wikidata has **no single dedicated "descends from
language" property**; the community convention is the `subclass of` chain, and
etymology is expressed at the lexeme layer.

| Ontology `:TYPE` | Wikidata expression | Notes |
|---|---|---|
| `DESCENDS_FROM` (language → ancestor) | **`P279`** `subclass of` (transitive chain to a family root); **`P4913`** `dialect of` for dialect → parent | No dedicated property; the family tree is the `wdt:P279*` path. |
| `BORROWED_FROM` (term → source) | **`P5191`** `derived from lexeme`, qualified by **`P5886`** `mode of derivation` = *linguistic borrowing* | Lexeme-layer; references recommended (default constraint on `P5191`). |
| `COGNATE_WITH` (term ↔ term) | No dedicated property — inferred: two lexemes sharing a `P5191` etymon are cognate | `P5886` separates inheritance from borrowing along the shared chain. |

Supporting properties: `P220` ISO 639-3 code, `P1394` Glottolog code (anchor
language nodes to Glottolog), `P5238` `combines lexemes`, `P5920` `root`.

## Decision

1. **Ship now:** a Wikidata SPARQL category spec
   (`inputs/categories/indo-european-languages.yml`) — ingestible immediately via the
   existing adapter, demonstrates the linguistic dimension and `DESCENDS_FROM`.
2. **Next:** a **Glottolog** CLDF dump adapter (`source.type: dump`) for
   authoritative family trees, modelled on the Getty/Pleiades dump adapters.
3. **Later:** WALS/PHOIBLE dump adapters for feature enrichment (done — US-002);
   Wiktionary etymology via kaikki.org's structured extracts (done — the `kaikki`
   JSONL adapter, US-004).

## Sources

- Glottolog CLDF — <https://github.com/glottolog/glottolog-cldf>, downloads <https://glottolog.org/meta/downloads>
- Wikidata `subclass of` (P279) — <https://www.wikidata.org/wiki/Property:P279>
- Wikidata `derived from lexeme` (P5191) — <https://www.wikidata.org/wiki/Property:P5191>
- Wikidata `mode of derivation` (P5886) — <https://www.wikidata.org/wiki/Property:P5886>
- WALS CLDF — <https://github.com/cldf-datasets/wals>
- Grambank CLDF — <https://github.com/grambank/grambank>, portal <https://grambank.clld.org>
- PHOIBLE — <https://en.wikipedia.org/wiki/PHOIBLE>, CLDF <https://github.com/cldf-datasets/phoible>
- Concepticon CLDF — <https://github.com/concepticon/concepticon-cldf>, portal <https://concepticon.clld.org>
