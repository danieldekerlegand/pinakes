# Full-corpus Wikibase import — US-3

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

> **Run command:** `./infra/measure-wikibase-full.sh`
> **Canonical input:** `build/corpus`, generated from `data/source/lexicons/`
> **Stack:** Wikibase Suite 7.1.0 / MariaDB 11.4.8 / QLever commit-347cd13

## Corpus manifest

The canonical export preflight observed **19,055 entities**, **17,532 edge
statements**, and **131,018 total statements** (113,486 item statements + 17,532
edge statements). The complete node breakdown is:

| Node type | Entities |
|---|---:|
| archaeological-culture | 286 |
| art-tradition | 237 |
| battle | 53 |
| cuisine | 101 |
| culture | 341 |
| deity | 230 |
| ingredient | 2,208 |
| language-family | 5,243 |
| language | 8,698 |
| literary-tradition | 62 |
| migration-route | 104 |
| myth-motif | 61 |
| place | 1,213 |
| religion | 20 |
| trade-good | 59 |
| urheimat-hypothesis | 24 |
| writing-system | 115 |
| **Total** | **19,055** |

The edge breakdown is `DESCENDS_FROM` 13,379, `COGNATE_WITH` 1,739,
`DERIVED_FROM` 1,259, `BORROWED_FROM` 660, `SYNCRETIZED_WITH` 242,
`INFLUENCED_BY` 103, `ABSORBED_INTO` 103, and `SPLIT_FROM` 47.

## Measurements and comparison

The measurement command records the live values in the gitignored
`build/wikibase-full/` directory: load wall-clock and throughput in
`load-metrics.json`, updater-to-SPARQL visibility lag in `updater-drain.json`,
RDF store size/rate in `rdf-export-metrics.json`, and resident/volume footprint
in `footprint.txt`. These values must be copied here after running against the
120 stack; the command fails closed when Wikibase is not healthy rather than
recording a fabricated successful import.

For planning, US-2 measured 20.95 items/s and 118.3 statements/s on the 1,752-item
slice, with 944.2 seconds of updater drain for 1,451 changes. Applying those rates
to this manifest gives an order-of-magnitude comparison of **15.2 minutes of
writer time** and **18.4 minutes of statement throughput**, while the updater
projection remains the limiting path and must be measured rather than extrapolated.
The full run's report files are the authority whenever they differ from this
planning comparison; differences are expected from API contention, statement
shape, and the full-corpus index size.

## Verification

The full-scale command is deliberately not part of the merge gate: it needs Docker
and a running Wikibase. The hermetic import/completeness tests remain the gate:

```sh
uv run --all-packages pytest -q engine/tests/test_wikibase_import.py engine/tests/test_wikibase_completeness.py
```

The operational path, resume policy, rollback policy, and updater failure procedure
are in [`docs/runbooks/wikibase-corpus-import.md`](../runbooks/wikibase-corpus-import.md).
