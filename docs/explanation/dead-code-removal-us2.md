# Dead-code removal — 900-dead-code-paydown US-2

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

The companion to [`dead-code-inventory-us1.md`](dead-code-inventory-us1.md), which is the
candidate list. This file records what was **removed**, and — the part worth more later —
what **looked dead and survived**, with the reason. That record is what stops the next
sweep re-litigating the same files.

Nine reviewable commits, `991f83e7`..`d48dbfdf`. The full gate
(`CHIEF_BASE_BRANCH=main .chief/verify.sh`) was run after every step and reported **PASS**
each time. No test was deleted or weakened to keep a removal green.

## What was removed

| Step | Commit | What | Evidence |
|---|---|---|---|
| 1 | `991f83e7` | 5 `ComingSoon` stub components + the whole `web/tsconfig.json` `exclude` carve-out | the exclude list was the only file naming them; lifting it gives 0 tsc errors, and its 6th entry named a file already deleted |
| — | `d2a90a79` | *(fix, not a removal)* `scripts/compromised-credentials.test.ts` pinned at `tasks/chief/103-*.json`, which the retire commit moved to `completed/` | the suite was **already red on `main`** before this branch; the failure is a stale path |
| 2 | `40f854e5` | `scripts/reset-language-families.js`, `audit-report.json`, `playwright-report/index.html` | the script POSTs to a route the cutover deleted; the JSON is *orphaned* output (`audit-tsv.ts:273` writes to `data/source/`); the HTML sat tracked inside a `.gitignore`d dir, against `e2e/CLAUDE.md:95` |
| 3 | `7338a08e` | 12 uncollected `test/test-*.ts` scripts + the cross-tree `test/economy-trade-section.test.ts` | see below — each of the 16 was **run by hand** first |
| 4 | `3d306b03` | pre-unification `visualizations/{GeoDistributionMap,SankeyFlow}.tsx` | no consumers at all; their sibling tests import the utils module, not the component |
| 5 | `c3c90ce8` | 3 map layers + 2 temporal hooks + `temporal-utils.ts` | a closed cluster: nothing outside it names any member |
| 6 | `4f66cfe9` | 25 orphan visualization components | static routing, no name-keyed registry, no test imports any of them; `e2e/CLAUDE.md` had already recorded two of them as unmountable |
| 7 | `a7c38d1a` | 8 top-level components, 3 hooks, `ui/coming-soon.tsx` | checked by exported **symbol** as well as by path |
| 8 | `d48dbfdf` | 9 dependencies + 7 env flags | import-specifier resolution, not substring; env flags checked against the absence of any prefix-based settings class |

Net: **80 files changed, ~29,700 lines deleted.** The scanner went from 105 unreached files
to 43, of which 26 are the shadcn kit deliberately left alone (below).

### The 16 uncollected `test/test-*.ts` scripts were run, not assumed

`web/vitest.config.ts` collects `**/*.test.ts`, so a `test-*.ts` name is collected by nothing.
Rather than treat "uncollected" as "dead", each was executed (`npx tsx <file>`):

- **8 were RED** against the current tree — `test-literary-data` (17 failed), `test-empires-timeline`
  (22), `test-migration-routes` (20), `test-language-range-polygons` (1), `test-archaeological-sites`
  (4), `test-civilization-timeline` (3), `test-civilizations` (1), and `test-dark-mode-reduced-motion`,
  which **crashes** opening `tailwind.config.ts` at the repo root, where it has not lived since the
  restructure. They assert a TSV column set and a repo layout that both moved on. Removed.
- **4 passed but duplicated a collected suite** — `test-computation-worker` (→ `contracts/computation.test.ts`),
  `test-data-quality-scorer` (→ `scripts/lib/data-quality-scorer.test.ts`), `test-culture-profiles`
  (→ its own `.test.ts` twin), and `test-natural-language-search`, which **inlines a copy** of the
  parse functions; the real implementation is now `services/api/src/pinakes/search/natural.py`, tested
  by `services/api/tests/test_natural_search.py`. Removed.
- **4 passed AND cover something nothing else covers.** Kept — see below.

## What looked dead and SURVIVED

### S1. Four uncollected test scripts that still pass and still cover something

`test/test-embed-and-export.ts` (26 assertions, imports `export-utils`),
`test/test-mythology-data.ts` (42), `test/test-narratives.ts` (1,395),
`test/test-spline-interpolation.ts` (34).

They are "scripts nothing runs", which the tasklist calls dead — but deleting them removes the
only checks on live modules and on `narratives.tsv` / `myth-motifs.tsv` / `deities.tsv`.
Adopting them instead (renaming to `*.test.ts`) is **not** free: each is top-level script code
with its own `passed++` counter and a `process.exit(1)`, so vitest would collect a file with no
test cases and fail with "No test suite found". Converting them to `describe`/`it` is a rewrite,
which is a coverage change, not a removal. Left in place for that decision.

### S2. The vendored shadcn/ui kit — 26 files, unchanged from US-1's C7

Still amber, still a human call, and this sweep did not make it. The intended usage of a
shadcn kit is "copy the whole kit, import what you need", `web/components.json` is present, and
removal cascades into `cmdk`, `vaul`, `input-otp`, `embla-carousel-react` and `react-day-picker`.
`web/src/hooks/use-mobile.tsx` is kept for the same reason — `ui/sidebar.tsx` is its only
importer, so it lives or dies with the kit.

**One correction to US-1's C7 entry:** `ui/coming-soon.tsx` was listed with the kit but is *not*
shadcn — it is a bespoke placeholder panel, and all seven of its consumers were removed here, so
it went with them.

### S3. Two duplicated components whose copies have genuinely DRIFTED

| Pair | Old | `shared/` | Why the old one stays |
|---|---|---|---|
| `NetworkGraph.tsx` | 422 L | 292 L | `LanguageNetworkView.tsx` renders the old one. 130 lines of behaviour separate them; repointing is a feature change, not a removal. |
| `TreeVisualization.tsx` | 314 L | 318 L | `test/test-tree-visualization.test.ts` imports its types. The `shared/` copy's `TreeVisualizationConfig<T>` is **generic** and the old one is not, so repointing means editing the test to fit a different type — which is exactly the "adjust the test to keep the removal green" move US-2 forbids. |

Three of the original five pairs were resolved: `GeoDistributionMap` and `SankeyFlow` had no
consumers, and the old `HeatmapGrid` (435 L against `shared/`'s 135 L) fell out once its only
importer, `PhonemeComparisonView`, was removed.

### S4. `maplibre-gl` and `date-fns` — removed, caught, restored

Both appear in US-1's A6 list, both have **zero** direct imports, and both are load-bearing:

- `maplibre-gl` is a peer dependency of `react-map-gl`, and the live `TopographicMapView.tsx`
  imports `react-map-gl/maplibre`. The client build emits a 1 MB `maplibre-gl` chunk.
- `date-fns` is a peer dependency of `react-day-picker`, which `ui/calendar.tsx` imports.

**An import-graph scan cannot see a peer dependency.** Only reading every
`node_modules/*/package.json` for `peerDependencies` finds them. That check is now part of the
method and belongs in any future dependency sweep.

### S5. The `.high-contrast` / `.reduce-motion` CSS in `web/src/index.css`

The hooks that set those classes were removed (nothing imported them), so nothing can write
either class any more — the CSS is unreachable by the same standard. It stays because:

1. **CSS was never in US-1's scope.** The method walks `.ts/.tsx/.js/.jsx/.mjs` and `.py`.
   Removing a file class the inventory never measured is acting past the evidence.
2. `.high-contrast` is ~60 lines of WCAG 2.1 AA design tokens, and ROADMAP's wishlist still
   names a **WCAG audit** as open work. That is a theme someone would re-add.
3. The OS-level `@media (prefers-reduced-motion: reduce)` block at `index.css:293` is
   independent and still live, so reduced motion is still honoured. Only the (absent) manual
   toggle path is gone.

Carried to US-3 as an undecidable rather than deleted here.

### S6. `scripts/check-tasklist-categories.mjs` and `scripts/dead-code-scan.mjs`

Both are hand-run repo tooling with a `Usage:` line and no importer — the same shape as US-1's
C4 (`acquire-*`, `curate-*`, `dedupe-identity`), which survived because `scripts/CLAUDE.md`
documents them as entry points. These two are not yet documented there, which is the only
difference. Recorded, not removed; the docs sweep can either document them or retire them.

### S7. Everything US-1 already classified as C1–C9

Auto-discovered `routers/*.py`, the Worker-URL-reached `computation.worker.ts`,
`contracts/generated/*` (deleting them registers as drift and blocks the merge), the hand-run
`acquire-*`/`curate-*` corpus scripts, the one-shot `convert-*.js` provenance converters,
`tooling/README.md`, every `@types/*`, and `postcss`/`autoprefixer`. Unchanged, and re-verified
where this sweep's removals could have moved them: `@types/leaflet.markercluster` and
`@types/leaflet.heat` were the two US-1 flagged for re-check, and their runtime packages still
have importers (1 and 2 respectively).

## Two things this sweep found that US-1 did not

1. **A second `useReducedMotion`.** `web/src/hooks/use-reduced-motion.tsx` (stateful,
   localStorage-backed) and `web/src/lib/audio/use-speech-controller.ts` (a read-only media-query
   check) both export `useReducedMotion`. Only the second has importers. A Class B duplicate the
   inventory missed because the two files share an exported symbol, not a filename.
2. **`PINAKES_ENGINE_API_URL` is not merely unread — it is forbidden.**
   `services/api/tests/test_engine_inprocess.py::test_no_sidecar_or_subprocess_seam` fails if any
   module under `src/pinakes` so much as names that URL or its port. `.env.example` was
   advertising a kill switch the suite guarantees is inert.

## One incidental change worth naming

`package-lock.json` was regenerated (`npm install --package-lock-only`) after the dependency
removal, and the diff is large because the committed lockfile was **stale**: it still declared
the project as `rest-express` under an MIT licence and pinned Express-era packages
(`@neondatabase/serverless`, `@duckdb/node-api`, `@google/generative-ai`,
`@modelcontextprotocol/sdk`, `@a2a-js/sdk`, `@types/node-fetch`) that `package.json` has not
declared for a long time. It is now in sync with `package.json`. `bun.lock` was refreshed the
same way (`bun install`).

## Files whose NAME now points at something deleted

Ten tests keep a component's name while testing the utils module beside it —
`ArtifactViewer.test.ts`, `GeneticLinguisticParallelView.test.ts`, `GeoDistributionMap.test.ts`,
`LinguisticTypologyHeatmap.test.ts`, `PhonemeComparisonView.test.ts`, `SankeyFlow.test.ts`,
`SceneGenerator.test.ts`, `TradeNetworkVisualization.test.ts`, `WritingSystemEvolutionView.test.ts`,
`musical-tradition-explorer.test.ts`. Every one of them is green and exercises live code, so none
was touched. Renaming them is cosmetic and belongs with the docs sweep, not here.
