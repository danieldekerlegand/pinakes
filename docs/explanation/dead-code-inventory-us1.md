# Dead-code inventory — 900-dead-code-paydown US-1

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

**Status: a candidate list awaiting human approval. Nothing here has been removed.**
US-2 does the removing, in reviewable steps; US-3 reports what this method could not decide.

Measured at `chief/900-dead-code-paydown`, base `main`. Every entry below names the search
that produced it, so a reviewer can re-run it rather than trust it.

## How to re-derive this

```sh
node scripts/dead-code-scan.mjs        # TS/JS module reachability — committed with this report
```

That script is the primary instrument. It builds the module graph over all 659 git-tracked
`.ts/.tsx/.js/.jsx/.mjs` files and walks it from the real entry points:

| Root class | Why it is a root |
|---|---|
| `web/src/main.tsx` | the entry `web/index.html` loads |
| every `*.test.ts` / `*.spec.ts` | **code a test exercises is not dead** |
| vite / vitest / playwright / tailwind / postcss configs | the build reads them |
| every `.ts`/`.mjs`/`.js` named in a `package.json` script | an invocable entry point |
| every repo path mentioned in a `.sh`/`.yml`/`.md`/`.py` file | a hand-run script documented in a `CLAUDE.md` is reached |

Edges followed: static `import`/`export … from`, dynamic `import()`, bare side-effect
`import`, `require()`, `vi.mock()`, and `new Worker(new URL('…', import.meta.url))`.

**Result: 554 of 659 files reachable, 105 unreached (21,981 lines).**

The Python half was scanned separately (AST import graph over all 310 `*/src/**.py` modules)
and came back clean — see [Python: a clean negative](#python-a-clean-negative).

---

## Class A — genuinely dead: unreferenced, nothing exercises them

### A1. "Coming soon" placeholder components, plus the stale `exclude` list guarding them

`web/tsconfig.json` carries an `exclude` list of six components. Five exist and are unreached;
the **only** file in the repo that mentions any of them is the exclusion list itself:

```sh
git grep -n -- advanced-search-filters -- ':!web/src/components/advanced-search-filters.tsx'
# -> web/tsconfig.json:8 only.  Same for the other four.
```

| File | Lines | What it is |
|---|---|---|
| `web/src/components/advanced-search-filters.tsx` | 21 | renders `<ComingSoon>` in a `Dialog` |
| `web/src/components/ai-translation-context.tsx` | 28 | same shape |
| `web/src/components/language-evolution-timeline.tsx` | 25 | same shape |
| `web/src/components/language-map.tsx` | 20 | same shape |
| `web/src/components/user-contribution-panel.tsx` | 25 | same shape |
| `web/src/components/database-normalizer.tsx` | — | **does not exist** |

Two things here, and neither is what the `exclude` list implies:

1. **The sixth entry points at a file that was already deleted.** `git ls-files | grep -i
   database-normalizer` returns nothing. The exclusion outlived its target.
2. **The exclusions are unnecessary — all five compile clean.** Lifting every
   `src/components/*` entry from `exclude` and running `bun run check` produced **zero tsc
   errors**. So this is not a set of files quarantined because they are broken; it is dead
   *configuration*, and it is actively harmful: it is a standing carve-out in the hard typecheck
   gate that no longer guards anything.

The five components are placeholder stubs, not stranded features — each is ~20 lines rendering a
`ComingSoon` panel. Removing them plus the whole `exclude` list turns `bun run check` into a
check with no carve-outs, which is worth more than the 119 lines it deletes.

**Cascade to check in US-2:** `web/src/components/ui/coming-soon.tsx` (in the A-class unreached
list) has exactly seven consumers — these five, plus `etymology-explorer.tsx` and
`language-family-scraper.tsx`, which are *also* unreached (A5). Remove all seven and
`coming-soon.tsx` goes too; remove only some and it must stay.

### A2. Standalone `test/*.ts` scripts that vitest does not collect

`web/vitest.config.ts` sets `include: ["**/*.test.ts"]`. Sixteen files under `test/` are named
`test-*.ts` — **no `.test.` segment** — so they are not collected and no CI step invokes them.
Each is a hand-run script with its own `passed++` counter and a `Run with: npx tsx …` header.

```sh
node scripts/dead-code-scan.mjs | grep '^  test/'   # 16 files, 3,317 lines
git grep -n "test/test-civilizations" -- .github .githooks package.json   # -> nothing
```

`test/test-culture-profiles.ts` is the clearest case: a `test/test-culture-profiles.test.ts`
sits beside it doing the same job in the collected form.

### A3. `scripts/reset-language-families.js` calls an endpoint that no longer exists

23 lines, zero references anywhere in the repo. It POSTs to
`http://localhost:3050/api/scrape-language-families`:

```sh
git grep -rn "scrape-language-families" -- services engine contracts   # -> nothing
```

Express-era residue; the route did not survive the cutover.

### A4. Unreached visualization components whose "sibling test" tests something else

Thirty files under `web/src/components/visualizations/` are unreached (8,836 lines). Ten of them
have a same-named `*.test.ts` beside them, which looks like "a test exercises it" — **it does
not**. Those tests import the pure utils/type module, never the component:

```
ArtifactViewer.test.ts          -> ./artifact-viewer-utils
musical-tradition-explorer.test.ts -> ./visualizations/shared/{NetworkGraph,GeoDistributionMap} (types only)
SankeyFlow.test.ts              -> @contracts/types
PhonemeComparisonView.test.ts   -> no module import at all
```

So the component can go while its test stays green against the live utils module. This is the
one place where the naive reading ("it has a test, it's alive") is wrong, and it is worth a
reviewer's attention: **verify per-file before deleting**, because the same shape hides both a
dead component and a live one.

### A5. Unreached hooks and top-level components

7 hooks/lib files (428 + 319 lines) and 13 top-level `web/src/components/*.tsx` (2,538 lines).
Note `use-computation-worker.ts` specifically: the two live consumers
(`correlation-explorer-panel.tsx`, `linguistic-distance-analyzer.tsx`) import
`@/lib/computation-worker` **directly**, bypassing the hook.

### A6. Dependencies nothing imports

```sh
node scripts/dead-code-scan.mjs    # for the module side
git grep -F -l "<pkg>" -- web scripts contracts test e2e engine services infra .github
```

Zero mentions in any source file, after excluding lockfiles:

| Dependency | Note |
|---|---|
| `deck.gl` | only the scoped `@deck.gl/{core,layers,geo-layers,mesh-layers,react}` are imported; the umbrella package is redundant |
| `@hookform/resolvers` | — |
| `date-fns` | — |
| `framer-motion` | — |
| `leaflet-polylinedecorator` | — |
| `maplibre-gl` | — |
| `next-themes` | — |
| `react-icons` | — |
| `tw-animate-css` | Tailwind v4-era; this repo is on Tailwind v3 via postcss |
| `@replit/vite-plugin-cartographer` (dev) | not in `web/vite.config.ts` (which *does* use `@replit/vite-plugin-runtime-error-modal`) |
| `@tailwindcss/vite` (dev) | the v4 Vite plugin; Tailwind is loaded through `web/postcss.config.js` instead |

### A7. Environment flags that can no longer be set

Declared in `.env.example` and documented in `docs/explanation/engine-integration.md`, but read
by **no code** — the engine is imported in-process now, so its sidecar knobs are inert:

```sh
git grep -F -l PINAKES_ENGINE_ENABLED
# -> .env.example, docs/… only; no services/, engine/, web/ or scripts/ hit
```

`PINAKES_ENGINE_ENABLED`, `PINAKES_ENGINE_TIMEOUT_MS`, `GRAPH_HEALTH_TTL_MS`,
`NEO4J_CONNECTION_TIMEOUT_MS`, `NEO4J_MAX_POOL_SIZE`, `NEO4J_QUERY_TIMEOUT_MS`.

`PINAKES_ENGINE_ENABLED` is the one to look at hardest: a flag that reads as a kill switch but
silently does nothing is worse than no flag. Removing it strands prose in
`docs/explanation/engine-integration.md` — that is the docs sweep's job, per this tasklist's
pairing note, and US-2 should fix only what its removal strands.

### A8. Committed files that are build output

- **`audit-report.json`** (72 KB, repo root) — the output of `scripts/audit-tsv.ts`, committed
  and *not* gitignored. Referenced only by the script that writes it and an archived progress log.
- **`playwright-report/index.html`** — tracked, while `.gitignore:42` ignores `playwright-report/`.
  A committed file inside an ignored directory: whatever it shows is frozen at commit time.

---

## Class B — duplicated implementations (first-class findings)

Two implementations of one behaviour is the finding that costs most later, because they drift.

### B1. The `visualizations/` → `visualizations/shared/` unification never finished

`docs/archive/ralphy/completed/ralphy-phase10-ui-unification.json` moved five components into
`shared/`. **The pre-unification copies survived, and consumers are split across both.**

```sh
git ls-files | grep -E '\.tsx?$' | xargs -n1 basename | sort | uniq -d
```

| Component | Old copy | `shared/` copy | Who still uses the old one |
|---|---|---|---|
| `GeoDistributionMap` | 195 L | 161 L | **nobody** — old copy is dead |
| `SankeyFlow` | 326 L | 221 L | **nobody** — old copy is dead |
| `HeatmapGrid` | 435 L | 135 L | `PhonemeComparisonView.tsx` |
| `NetworkGraph` | 422 L | 292 L | `DeityPantheonGraph.tsx`, `LanguageNetworkView.tsx` |
| `TreeVisualization` | 314 L | 318 L | `test/test-tree-visualization.test.ts` |

The line counts show the drift directly: the old `HeatmapGrid` is 3.2× the size of its
replacement. Two of the five old copies are already unreferenced and can go in US-2 with no
consumer change; the other three need their consumers repointed at `shared/` first, which is a
behaviour-affecting edit and should be its own reviewable step — *or* be left alone and recorded,
if the two implementations turn out not to be interchangeable.

Related unreached pairs in the same family: `ChordDiagramVisualization.tsx` /
`shared/ChordDiagram.tsx`, `ParallelCoordinatesVisualization.tsx` / `shared/ParallelCoordinates.tsx`
— here **both** sides are unreached, so the pair goes together.

### B2. A duplicated test file, already drifted

`test/economy-trade-section.test.ts` (188 L) and
`web/src/components/culture-profile/economy-trade-section.test.ts` (206 L) both test
`economy-trade-utils`. The first reaches across the tree with a relative
`../web/src/components/…` path; the colocated one additionally covers `ROUTE_TYPE_COLORS`. They
have already diverged (373 diff lines). The colocated copy is the superset and should survive.

### B3. `web/src/components/visualizations/HeatmapGrid.tsx` vs `shared/HeatmapGrid.tsx`

Covered in B1; called out separately because both are *also* in the unreached list, so it is the
only pair where the duplication and the deadness overlap completely.

---

## Class C — looks dead, is NOT. Do not remove.

This section is the point of the story. Each of these fails a naive search and survives scrutiny.

### C1. `services/api/src/pinakes/routers/*.py` — 49 modules, auto-discovered

An AST import scan says **no module imports any of them**. They are alive:

```sh
grep -n "discover_routers" services/api/src/pinakes/app.py
# app.py:30  from pinakes.routers import discover_routers
# app.py:96  discovered = discover_routers()
```

`CLAUDE.md` states the contract ("Adding a route group = adding one file … It is
auto-discovered"). A tool that ranks by import count would delete the entire API surface.

### C2. `web/src/workers/computation.worker.ts` — reached through a Worker URL

**This one was a false positive in the first version of this scan.** It is referenced only as
`new Worker(new URL('../workers/computation.worker.ts', import.meta.url))` in
`web/src/lib/computation-worker.ts`, which is live. The scanner was corrected to follow that
form; the corrected scanner is what is committed. Recorded here because it is the exact failure
mode this tasklist exists to avoid, and it was caught by reading the misses rather than trusting
the count.

### C3. `contracts/generated/{index,capability-manifest,lexicon-mapping,predicate-mapping}.ts`

Unreached (220 lines), and **must stay**. They are emitted by
`scripts/gen-contract-bindings.ts` and guarded by `bun run check:contracts`, which the merge gate
runs. Deleting them registers as drift and blocks the merge; `CLAUDE.md` forbids hand-editing
anything under `contracts/generated/`. Generated code is dead-by-import and live-by-contract.

### C4. `scripts/acquire-*.ts`, `scripts/curate-*.ts`, `scripts/dedupe-identity.ts`

Unreached by the module graph because nothing *imports* them — they are hand-run corpus tooling,
and every one is documented as an entry point in `scripts/CLAUDE.md`. `dedupe-identity` is
additionally named in `docs/reference/convergence-qa-baseline.json`. Not dead.

### C5. `scripts/convert-cuisines.js`, `scripts/convert-haplogroups.js`

One-shot corpus converters, referenced from `docs/archive/DATA-INVENTORY.md` and
`docs/archive/roadmap/COMPREHENSIVE_ROADMAP.md`. They document how committed TSVs were derived —
provenance, which this repo treats as a first-class invariant. Leave them.

### C6. `tooling/README.md` — deliberately empty, and says so

The file's own first line is "**Status: empty placeholder.**" It is scaffolding from
`docs/archive/UNIFIED-PROJECT-PLAN.md` §4 that was never filled because the scripts stayed in
`scripts/`. This is the "deliberately unexercised and says so" class: it is stale *documentation*,
not dead *code*, so it belongs to the docs sweep that runs after this tasklist, not to US-2.

### C7. `web/src/components/ui/*.tsx` — 26 unreached files, but it is a UI kit

3,363 lines across `accordion`, `alert-dialog`, `avatar`, `calendar`, `carousel`, `chart`,
`command`-adjacent, `drawer`, `form`, `menubar`, `sidebar`, `slider`, `toggle`, and others. Each
is genuinely unimported today. They are flagged **amber, not green**: this is a vendored shadcn/ui
component set, where the intended usage is "copy in the whole kit, import what you need," and
removals are cheap to re-add via the shadcn CLI (`web/components.json` is present).

Removing them would cascade into five more dependencies that only these files use — `cmdk`
(`ui/command.tsx`), `vaul` (`ui/drawer.tsx`), `input-otp`, `embla-carousel-react`
(`ui/carousel.tsx`), plus `react-day-picker` via `ui/calendar.tsx`. **This is a judgment call for
the human reviewing this inventory, not one the sweep should make on its own.** US-2 should treat
this class as approved-or-not per that decision and record the outcome either way.

### C8. `@types/*` packages

`@types/d3`, `@types/d3-sankey`, `@types/leaflet`, `@types/geojson`, `@types/react`,
`@types/react-dom`, `@types/node`, `@types/react-window` all show zero textual references — they
are consumed by module resolution, not by import. Each backs a package that *is* imported (d3: 25
files, leaflet: 25, geojson: 20, react: 262). Live.

`@types/leaflet.markercluster` and `@types/leaflet.heat` are the two to re-check in US-2: their
runtime packages are referenced from exactly one file each
(`visualizations/map-layers/MarkerClusterGroup.tsx`, and three files for `leaflet.heat`), so they
live or die with those.

### C9. `postcss`, `autoprefixer`

Named as plugin *keys* in `web/postcss.config.js`, never imported. A dependency scan keyed on
import statements reports both as unused. Both are load-bearing.

---

## Python: a clean negative

An AST-based import scan over all 310 modules under `engine/src/` and `services/api/src/`
found **zero unreferenced modules** once C1 (auto-discovered routers, 49 modules) and
`pinakes/__main__.py` (run as `python -m pinakes`) are accounted for.

The Python half of this repo has no module-level dead code. Function- and symbol-level dead code
in Python was **not** measured — `vulture` is not in the workspace, and a symbol-level claim
without a tool behind it is a guess. That gap is stated in US-3 rather than papered over.

## Commented-out code: none found

```sh
# ≥5 consecutive comment lines containing code punctuation, over every tracked .ts/.tsx and .py
```
Zero hits in both languages. The "kept just in case" class is empty in this tree.

---

## Limits of the method — what this search cannot see

Carried into US-3 in full; stated here because it qualifies every finding above.

1. **Module-level, not symbol-level.** A file counts as reached if *anything* imports it, even
   when most of its exports are unused. Dead exports inside live modules are invisible here.
2. **Regex, not a type-aware graph.** Re-exports (`export * from`) are followed as edges, so a
   barrel file keeps its whole directory "reachable" whether or not consumers use it.
3. **No cross-repo consumers.** `contracts/` is mirrored into koine and consumed by lugh and
   agora. A symbol unused *here* may be a published contract. Nothing under `contracts/` should be
   removed on this report's authority alone — and this portfolio has been bitten by exactly this
   before.
4. **Runtime-assembled paths are invisible.** C2 is the proof: the Worker URL was missed until
   the misses were read by hand. Any `import(variable)` or reflective lookup would still be missed.
5. **Data files are out of scope.** Only `.ts/.tsx/.js/.jsx/.mjs` and `.py` were walked. Unused
   TSV columns, fixtures, and JSON are not measured.
6. **"Documented in a CLAUDE.md" was treated as reached.** That is deliberate (it is how C4 stays
   alive) but it means a script whose doc entry is itself stale reads as live here.

## Suggested order for US-2

Cheapest and least contestable first, one reviewable commit each:

1. A1 — the six tsc-excluded components, plus dropping the now-empty `exclude` list.
2. A3, A8 — `reset-language-families.js`, `audit-report.json`, `playwright-report/index.html`.
3. A2 — the 16 uncollected `test/test-*.ts` scripts, and B2's cross-tree duplicate.
4. B1 — the two old copies with no consumers (`GeoDistributionMap`, `SankeyFlow`); leave the
   three with live consumers unless repointing is approved separately.
5. A4, A5 — unreached visualizations/hooks, **per file**, checking each sibling test first.
6. A6, A7 — dependencies and inert env flags, last, since they cascade from the steps above.

C7 (the UI kit) is deliberately absent from this order: it needs the human decision described above.
