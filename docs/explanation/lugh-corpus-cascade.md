# The cross-repo lugh cascade — 113 US-3 run record

> **Status:** Current · **Updated:** 2026-08-19 · **Owner:** pinakes

pinakes produces the corpus; the private **lugh** repo
(`docs/explanation/LUGH-EXTRACTION-PLAN.md`) trains on it. Six committed manifests
over there are built from the live corpus and asserted against a fresh build by
lugh's own tests, so a pinakes node-lexicon change cascades **out of this repo**.
Nothing in pinakes's merge gate covers that seam — this document is the record of
the cascade being run for the Phase-B population (`113-run-phase-b-acquisitions`),
and the reference for running it again.

## What was run, and in what order

`LUGH_CORPUS_DIR` was pointed at this branch's `build/corpus` (the canonical export
`npx tsx scripts/export-for-engine.ts` writes), and the cascade was run **in order**
— the later exports read the splits the earlier ones write:

```sh
export LUGH_CORPUS_DIR=<pinakes-checkout>/build/corpus
uv run --directory <lugh-checkout> lugh-export-triples
uv run --directory <lugh-checkout> lugh-export-verbalizations
uv run --directory <lugh-checkout> lugh-export-kgqa
uv run --directory <lugh-checkout> lugh-export-queries
uv run --directory <lugh-checkout> lugh-eval-kgqa
uv run --directory <lugh-checkout> lugh-export-scallop
```

**The console scripts are `lugh-*`, not `pinakes-*`.** They were renamed by lugh's
`chief/370` US-2 (`docs/reference/console-script-rename.md` over there); the
`pinakes-export-triples` spellings that `scripts/CLAUDE.md` and this tasklist used
no longer exist. **`lugh-export-scallop` is a sixth** the four-plus-one list omits:
`manifests/scallop-export-manifest.json` is built from the same live corpus and its
snapshot test fails without it (it was the one red manifest after the documented
five had been regenerated).

## What the Phase-B corpus did to lugh's datasets

Measured from the manifests, before → after:

| Manifest | Metric | Before | After |
|---|---|---:|---:|
| `triples-split-manifest.json` | triples | 2,267 | 14,036 |
| | entities | 2,057 | 14,078 |
| | `DESCENDS_FROM` | 1,683 | 13,452 |
| `verbalization-manifest.json` | examples | 9,098 | 28,157 |
| `kgqa-manifest.json` | examples | 2,626 | 16,000 (train 13,599 / eval 2,401) |
| `training-queries-manifest.json` | queries | 865 | 6,780 (1,356 + / 5,424 −) |
| `scallop-export-manifest.json` | facts | 2,267 | 14,036 |
| `kgqa-eval-baseline.json` | held-out records | 394 | 2,401 |
| | graph-retrieval exact | 0.9848 | 0.5985 (grounded 1.0000) |

The growth is the Glottolog CLDF genealogy 113 US-1 landed: `DESCENDS_FROM` is now
96% of the triple store, which is what a substrate-scale language tree looks like
from the training side.

**The KGQA baseline FELL, and that is the honest reading, not a regression to
bury.** The held-out set grew 394 → 2,401 records off a genealogy that is now
27,177 languoids deep rather than a curated 1,099-row spine, so the multi-hop
questions it samples got genuinely harder: graph retrieval still grounds every
answer it gives (`grounded 1.0000`) but answers 59.85% of them exactly, against
98.48% on the small curated tree. No-retrieval scores 0.0012 — the retrieval
signal is intact and *larger*; what moved is the difficulty of the questions.
Re-baselining the model side against it is lugh's work, not this run's.

**lugh's suite against the grown corpus: 2,642 passed, 1 skipped, 2 failed.** The
six manifest tests are green and no longer `skipif`-skipping — a corpus was
present, so they actually ran. The two failures are `test_vendored.py`'s
upstream-checkout drift tier and are **pre-existing and unrelated**: lugh mirrors
`contracts/canonical-schema.json` at v1.3.0 while pinakes main is at v1.4.0
(`learnedInference`), and its `rules_registry.tsv` mirror has moved too. That is a
pending *adoption* in lugh, not something this run caused.

## Licence selection

AC2/AC3 of 113 US-3: **no share-alike or non-commercial row may reach lugh's
permissive-core training corpus.** Measured on the exported corpus handed to the
cascade — 19,055 node rows and 17,605 edge rows — the composition is:

| Tier | Nodes | Edges |
|---|---:|---:|
| core (CC0 / CC-BY) | 16,512 | 12,717 |
| share-alike | 0 | 0 |
| non-commercial | 0 | 0 |
| unknown (unverified) | 2,543 | 4,888 |

so nothing outside the core reached the training datasets. **lugh's own manifests
say the same thing from the far side** — they publish a `licenseCounts` block per
dataset, and after the cascade it reads:

| Dataset | CC-BY-4.0 | CC0-1.0 | unknown | share-alike / non-commercial |
|---|---:|---:|---:|---:|
| verbalizations | 21,236 | 2,674 | 4,247 | **0** |
| KGQA | 8,837 | 69 | 7,094 | **0** |

Two things now keep it that way rather than leaving it to luck:

- **`orchestrate/package._assert_permissive_core_only`** refuses to package or
  publish a corpus holding a share-alike or non-commercial row — the artifact
  `lugh-pull-corpus` downloads is core-only *by construction*, symmetric to the
  existing contained-tier gate. `allow_restricted_licenses=True` is the explicit
  opt-in for publishing the overlay itself.
- **The `unknown` ratchet** on `docs/reference/corpus-tier-report.json`: an
  unverified-licence row is not refused at packaging (that would block every
  publication until the curation backlog clears) but it cannot *grow*.

**Honest residual:** the 2,543 node / 4,888 edge `unknown`-licence rows **do** reach
the corpus tarball. The grounding packs already exclude them by licence class
(`export-entity-grounding` / `export-insimul-pack` filter to `CC0+CC-BY`; the
insimul pack reports `excluded=2543`), but the raw corpus artifact does not. That
is the licence curation backlog, not a leak of a *known* restrictive licence.

## Where the run lives

lugh commits happen in lugh. The regenerated manifests are committed there on the
branch **`pinakes-113-phase-b-corpus`**, deliberately **not** on lugh's `main`:
`lugh-pull-corpus` resolves a **published** `corpus-<version>` release
(`docs/reference/corpus-handoff.md`), and the Phase-B corpus is still on an
unmerged pinakes branch. Landing those manifests on lugh's main belongs to lugh's
own tasklist, after pinakes publishes the release they describe
(`uv run --all-packages python -m pinakes_engine publish-corpus`).
