# DBpedia influence coverage (113 US-2)

Point-in-time record of the **acquire → normalize → stitch → reconcile** run of the 108
DBpedia `dbo:influencedBy` / `dbo:inspiredBy` pull against the **live** endpoint, and
of what it found when reconciled against the curated corpus. Reproduce with:

```bash
uv run pinakes_engine run inputs/jobs/dbpedia-influenced-by.yml   # from engine/
npx tsx scripts/acquire-dbpedia-influence-additions.ts            # from the repo root
```

The result is an honest negative, and it is the point of running it: the pull works,
the licence tiering works, and **DBpedia's influence graph and pinakes's entity space
do not intersect**. That is a finding about the source, recorded here rather than
papered over by loosening the reconciliation until something matched.

## The two things the live endpoint does that a fixture replay does not

1. **Every result set is capped, and the cap looks exactly like a complete answer.**
   Virtuoso's `ResultSetMaxRows` (10,000 today) truncates with a 200 and no marker. The
   shipped one-row-per-binding query projects **26,870** rows — an entity with several
   English labels or several `owl:sameAs` Wikidata URIs yields the cross-product — and
   the endpoint returned **9,990** of them: a silent **63% loss** that nothing in the
   run record would have shown. Fixed on both sides:
   - the category query now aggregates with `SAMPLE` + `GROUP BY ?subject
     ?influencedBy`, so the projection is **one row per influence pair** (6,148) and
     the record count *is* the fact count;
   - `acquire/dbpedia.py` gained **`source.params.page_size`**, which walks the result
     set with `LIMIT`/`OFFSET` and stops on the first short page. The category carries
     an explicit `ORDER BY` and no solution modifiers of its own, which is what makes
     the walk stable (verified: 4 pages × 2,000, 6,148 rows, **0 duplicated, 0
     missed**).
2. **Ten of its rows have an empty object.** `dbp:influencedBy ""` — a literal, not a
   resource. The adapter refuses a row with no object, which is why the run records
   6,138 statements from 6,148 rows. Nothing was lost.

## Result

### Ingest (`inputs/jobs/dbpedia-influenced-by.yml`)

| metric | count |
| --- | --- |
| rows served by the endpoint | 6 148 |
| rows refused (empty object) | 10 |
| **influence statements acquired** | **6 138** |
| distinct subjects / objects | 1 974 / 2 196 |
| statements carrying both Wikidata QIDs | 5 505 |
| corpus nodes (one per subject) | 1 958 |
| nodes — licence `CC-BY-SA-3.0` | 1 958 (**100%**) |
| licence class at admission | **`share-alike`** — the overlay tier, not the core |

Every record carries `source=dbpedia`, its real DBpedia resource URL, `source_query`,
`retrieved_at`, `confidence=0.8` and `license=CC-BY-SA-3.0`. Confirmed against
`schema/license_class.py`: all 1,958 nodes classify `share-alike`, so 117's admission
gate keeps them in the overlay and the CC-BY/CC0 core does not acquire the duty.

### Zero `INFLUENCED_BY` edges — by design, not by failure

The built corpus holds 3,916 structural edges and **no** influence edges.
`ontology/genetic.py`'s linker **never creates a target node**: an influence reference
whose endpoint is not already in the node set is skipped and counted. A standalone
DBpedia run mints a node per *subject* and none for the objects, so every reference is
skipped. The influence exists as a (subject QID, object QID) pair on the record, and
the place it can become an edge is against a corpus that already holds both entities.

### Reconciliation against the curated corpus

`scripts/acquire-dbpedia-influence-additions.ts` resolves both endpoints of each pair,
by Wikidata QID, against every curated node lexicon.

| metric | count |
| --- | --- |
| statements (incoming) | 6 138 |
| with both QIDs | 5 505 |
| QID-bearing curated rows to match against | 2 028 |
| **subjects resolving to a curated row** | **0** |
| objects resolving to a curated row | 2 (`Q39427`, `Q39950`) |
| **pairs with both endpoints resolved** | **0** |
| emitted | **0** |

- **The graphs do not overlap.** DBpedia's `dbo:influencedBy` is, at this scale, a
  graph of **philosophers, economists and programming languages** — sampled pairs:
  *James Mill ← David Hartley*, *Lionel Robbins ← Ludwig von Mises*, *Nim ← Oberon*,
  *C++/CLI ← C++*. pinakes models cultures, languages, sites, deities, cuisines and
  traditions, and carries no person or software lexicon at all.
- **A name tier would not have helped, and was measured rather than assumed.** Folding
  both label sets through the write-back's own `normaliseName` and matching against all
  18,355 curated names: **0** subject hits, 7 object hits, **0** complete pairs.
- **The committed replay source is a header and no rows**
  (`scripts/data/cultural-lineages-additions.tsv`). That is the correct artifact: the
  run happened, the reconciliation happened, and it withheld everything. Re-running it
  after the corpus grows a person/work lexicon is a one-command re-check.

## What is not here

- **No new nodes.** Landing DBpedia's 1,974 subjects would have populated the corpus
  with philosophers and programming languages — a different corpus, not this one, and
  well outside a population run for a world-cultures atlas.
- **No loosened matching.** Blocking on a shared token or a fuzzy label to manufacture
  matches would have created edges between entities that are not the same thing. A
  missed match is a candidate for later; a wrong one corrupts a curated claim
  (Guiding Principle #8).
