# e2e/ — Playwright browser smoke (US-006) + graph-UI verification (US-007)

Headless-Chromium coverage of the core UI flows. Runner is `@playwright/test`
(separate from vitest): `npm run test:e2e`. Config: `../web/playwright.config.ts`
(it moved off the root with the other TS build configs — 20-repo-restructure US-2 —
so `testDir`, the server's `cwd` and the artifact dirs there are all `../`-relative).

`smoke.spec.ts` = the core-flow smoke (US-006). `graph-ui.spec.ts` = browser
verification of the four graph-dependent features (US-007): the neighborhood
view, the explorer graph adapter, federated search, and the provenance UI — each
exercised in **three** ways (pinakes:100 US-2): graph-**down** (real server, no
mocks → graceful degradation), graph-**up-mocked** (`/api/graph/*` + `/api/search`
intercepted at the network boundary, the same fixture approach the vitest suites
use), and against the **REAL populated graph** (Neo4j loaded from the canonical
export, no mocks, asserting on named corpus content).

`support/graph-state.ts` is not a spec — it holds the shared `/api/graph/status`
probe the graph-state-aware describes branch on. Helpers live under `support/`;
`testMatch` is `*.spec.ts`, so nothing there is collected as a test.

The specs below cover the atlas surfaces that had **zero**
browser coverage, each driven against the populated stack and each asserting on
real corpus content rather than "the route mounted":

| Spec | Surface | What proves it is real data |
|---|---|---|
| `immersive.spec.ts` | `/immersive` — flat-map ⇄ globe ⇄ museum toggle | the gallery's artifact tiles are `/api/material-culture`'s own items in the component's sort order; the fly-through overlay names a real migration route |
| `lineage.spec.ts` | `CulturalLineageExplorer` (`/?view=lineage`) + `/ancestry` | the drawn `<g>`/`<line>` counts equal the `/api/cultural-lineages` join; a synthesized R1b raw-DNA file infers in-browser and its `/api/ancestry/map` language families render |
| `flows.spec.ts` | the correlation Sankey (`/?panel=correlation`) | the `<rect>`/`<path>` join re-derived from `/api/cross-domain/correlate`, labelled with the real entity names |
| `explore.spec.ts` | `/explore` — every dataset in every view it offers | each view draws marks from the live endpoint; the etymology Sankey carries the corpus' own count; the treemap opens and returns |
| `etymology.spec.ts` | `/word-etymology` + `EtymologyTreeVisualization` | a word the corpus can actually trace, and its real related words drawn as `<text>` |
| `map-layers.spec.ts` | `/?view=map` — every layer it offers, and a panel for every feature type | each layer opens over the live corpus with no page error; each panel names a real record |
| `map-data-notice.spec.ts` | `/?view=map` when a layer fails or is empty | the notice names the layer, nothing is drawn in its place, and Try again loads it |
| `surfaces.spec.ts` | the timeline, network, panels and pages that no other spec opens | each page is compared with what its endpoint returned; `docs/explanation/browser-verification-coverage.md` says what is left out |
| `every-route.spec.ts` | every public route, on a phone in dark and a desktop in light | one main heading, nothing to scroll sideways, and no serious or critical axe finding; add a route here when you add one to the app |
| `home.spec.ts` | the address `/`: the atlas, its year and Play, the header's filters, and a search result's page | the year is read from its slider, the counts from the page |
| `theme.spec.ts` | light and dark on eight routes, and the family tree staying put | the ground's own brightness, read from the page |
| `route-elevation.spec.ts` | a migration route's popup | land and sea shares from the real coastline; the profile, or why there is none |
| `mesopotamia.spec.ts` | `/mesopotamia` | nine empires drawn, and a city card with the corpus' own date, name and features |
| `stories.spec.ts` | `/stories` + `/stories/:id` | every narrative `/api/narratives` serves, its step count, and step 1's verbatim text |
| `quiz.spec.ts` | `/quiz` + `/shared/quiz/:token` | the asked language and all four options are real corpus names; a played session's score round-trips through the share token |

`civilizations.spec.ts` = the data-population pilot verification (US-005): the
expanded civilizations corpus renders on the **map** (via the `layers=` URL
preset), in the **UnifiedExplorer** (the `ds=civilizations` adapter), and in the
**detail panel with provenance** (`provenance-list` + `provenance-source-link`).
All TSV-backed, so it needs no graph.

## Conventions & gotchas

- **Preset a map layer via the URL, don't drive the LayerPanel.** Map layers are
  off-by-default and toggling one means opening the panel + expanding a collapsed
  category. Instead `goto("/?view=map&layers=<layerId>")` — `useMapLayers` reads
  the `layers=` param and marks those visible on load, firing the layer's data
  query. `view=map` (a top-level `ViewMode`) opens the map, NOT `panel=map`.
- **Clicking a UnifiedExplorer Table row: use `dispatchEvent("click")`, not
  `.click()`.** The `GenericExplorer` rows live in a scroll container under a
  sticky filter toolbar; a coordinate click either lands on the toolbar overlay
  ("intercepts pointer events") or the row resolves "outside of the viewport".
  `page.getByRole("row", {name}).dispatchEvent("click")` fires the row's
  `onSelect` handler directly, bypassing actionability. (Deep-linking with `ds=`
  also leaves the dataset picker expanded over the content — fine for DOM
  assertions, but full-page screenshots capture the picker, not the detail aside.)

- **`*.spec.ts` here, `*.test.ts` everywhere else.** vitest's `include` is
  `**/*.test.ts` and Playwright's `testMatch` is `*.spec.ts`, so the two runners
  never pick up each other's files. Never name an e2e file `*.test.ts`.
- **Not type-checked by `npm run check`.** The project `web/tsconfig.json`
  `include` is only `web/src`/`contracts`/`server`, so `e2e/` is outside it.
  Playwright transpiles specs itself. (Keep them clean anyway.)
- **The server is booted by Playwright** via `webServer` (`npm run build &&
  npm start` on `E2E_PORT`; it needs uv, default `3055` — distinct from the usual `3050`).
  Locally it **reuses** an already-running server; in CI (`process.env.CI`) it
  starts its own. No external services required.
- **`npm install` does NOT install the browser.** Only the `@playwright/test`
  package is a dependency; a fresh checkout fails every spec with *"Executable
  doesn't exist … npx playwright install"*, which reads like 19 spec failures and
  is not one. `npm run test:e2e:graph` runs `npx playwright install chromium`
  (idempotent) for you; `npm run test:e2e` does not.
- **Service workers are BLOCKED** (`use.serviceWorkers: "block"`). The suite
  drives the PRODUCTION client, which registers `/sw.js`, and a service worker's
  fetches **bypass `page.route` entirely** — so before this was set, every
  `/api/*` interception a spec registered silently did nothing and the "graph up"
  mocks asserted against whatever the real server (or the SW cache) answered.
  If a `page.route` handler you are sure about never fires, check this first.
- **The shared graph is OPTIONAL, so a graph spec BRANCHES on its state** —
  it does not `.or()` the two outcomes together. `support/graph-state.ts`'s
  `graphIsUp(request)` probes `/api/graph/status` once per worker, and a describe
  calls `test.skip(...)` in a `beforeEach` for the state it does not apply to.
  Why not `.or()`: "the gate is dimmed" and "the live control rendered real data"
  are mutually exclusive claims about the same DOM, and an `.or()` of them passes
  whichever one regresses. The suite must be green **both** ways: four tests
  skip with the graph down, and four others with it up (the two
  runs skip *different* halves, so the equal totals do not prove the branch
  flipped — read which tests ran).
- **Run it against real data with `npm run test:e2e:graph`** (`scripts/e2e-graph.sh`):
  `graph-up.sh` → export the `graph-env.sh` variables → `playwright test`.
  `webServer.env` merges with `process.env`, which is how the service Playwright
  boots reaches the populated corpus. The script **refuses to run** when a server
  already listening on the port reports anything less than `neo4j` + `sidecar`
  true — a reused server keeps the environment it was started with, so without
  that guard the run would quietly verify the graph-down branch and call it a
  populated-graph pass. Runbook: `docs/runbooks/populated-graph-runbook.md`.
- **Artifacts are NOT committed.** `test-results/` and `playwright-report/` are
  gitignored, so the screenshots specs write (`test-results/<spec>/…png`) are
  local evidence, never repo content. Eight of them had been force-added anyway —
  including `test-failed-1.png` + `error-context.md` from a *red* run — which made
  every e2e run dirty the working tree; untracked in pinakes:100 US-2. If you
  want a screenshot to be durable evidence, assert the DOM instead: the assertion
  is the record, the image is a supporting snapshot.
- **Assert on data read from the API, not on hard-coded counts.** The
  populated-graph specs probe the endpoint first (`realNeighborhood()`), then
  assert the DOM matches *that* — so the check tracks the corpus instead of
  pinning a number a data change moves, and an empty graph fails the probe
  instead of passing a vacuous DOM assertion.
- **Selector priority:** `getByTestId` / accessible names (`getByRole`,
  `getByPlaceholder`) over CSS, so the smoke tracks behavior not styling. Scope
  sidebar clicks to `getByRole("navigation", { name: "Primary" })` and use
  `{ exact: true }` for `"Map"` (else it also matches `"3D Map"`).
  Only the first two groups are open at first; click a group's name to open another.
- **Heavy lazy views need a healthy main thread.** The Leaflet map
  (`EnhancedLanguageMapView`) is `React.lazy`; if any always-mounted component is
  stuck in a render loop, React never commits the Suspense resolution and the map
  hangs on its "Loading map…" fallback forever (not a timeout you can wait out).
  If a lazy view won't mount, check the browser console for "Maximum update depth
  exceeded" first — a runaway effect elsewhere is the usual culprit, not the view.
- **Effect-dep loop pattern to watch for** (the bug this smoke caught): an effect
  that both **depends on** a state value and **writes a fresh reference** to it
  (`setX([])`/`setX({})`) on some branch loops forever, because the new reference
  re-satisfies the dep. Fix with a functional updater that returns `prev`
  unchanged when there's nothing to do: `setX(prev => prev.length ? [] : prev)`.
- **The force graph's SVG has `data-testid="network-graph-svg"`** (both
  `visualizations/shared/NetworkGraph.tsx` — used by the graph neighborhood view —
  and the neighborhood also renders lucide icon `<svg>`s). Target the graph by
  that testid, never `locator("svg")`, or you hit a strict-mode multi-match.
- **Graph reads fast-fail (US-007 fix).** `graph-store.runRead` now pre-checks the
  cached `isAvailable()` probe, so a read against a down graph 503s in <1ms instead
  of waiting out the driver's ~15s retry window. That is what lets the explorer
  graph adapter show its "Failed to load" state promptly when the graph is down —
  before, it hung on "Loading…" past the test timeout.
- **Neo4j does not order a node's labels, and every exported node carries the
  umbrella `:Entity`.** `primaryLabel()` therefore skips `:Entity` when the node
  has a specific label (`web/src/lib/graph/neighborhood-graph.ts`). Taking
  `labels[0]` typed whole neighborhoods as "Entity" — one legend entry, one
  colour — nondeterministically, and only ever against the real graph: the
  fixtures list the specific label first, so no unit test could see it. This is
  the class of bug the populated-graph run exists to catch.
- **`UnifiedExplorer` status messages have a `min-h-[240px]` floor.** The
  loading/error/suspense divs use `h-full`; on a cold deep-link mount
  (`?panel=explore&ds=…`) the flex content pane can resolve to 0 height, hiding the
  message (Playwright `toBeVisible` → "hidden"). The floor keeps the graph-down
  error legible to users and the test.

> **The coverage record lives in
> [`docs/explanation/browser-verification-coverage.md`](../docs/explanation/browser-verification-coverage.md)**
> (pinakes:100 US-4) — every UI story mapped to the spec that proves it, the surfaces that are
> still unit-tested only, and the corpus/`/api/data-quality` numbers the verified run was
> measured against. The tables below stay here because they are spec-authoring guidance; that
> file is what to cite when asked "is this surface production-verified?".

## What is deliberately NOT browser-covered (pinakes:100 US-3)

A surface skipped for a reason belongs here, written down; a surface skipped
silently reads as covered.

- **WebXR / headset sessions** (`/immersive`, `/ar-history`). Entering an
  `immersive-vr` session needs real hardware or a WebXR emulator extension;
  headless Chromium exposes no `navigator.xr`, so `hasImmersiveVr` is always
  false and the "Headset ready" affordance is unreachable. The decision logic is
  unit-covered against an injected environment (`detectImmersiveSupport`), which
  is the right level. `immersive.spec.ts` verifies BOTH other branches instead,
  by reading the capability badge and branching on it.
- **`drag_sort` / `map_click` quiz answering.** `quiz.spec.ts` verifies both
  types RENDER (via a `mixed` draw) but answers only `multiple_choice`: HTML5
  drag-and-drop and a Leaflet coordinate click are interaction-shaped, not
  data-shaped, and the scoring they feed is unit-covered on both sides.

## More gotchas (pinakes:100 US-3)

- **A `<g>` wrapper has no fill, so `.click()` on a d3 node misses.** The
  lineage explorer puts its click handler on the wrapper `<g>` that holds a
  circle plus an offset label; a centre-of-bounding-box click lands in the gap
  between them and hits nothing — and the force simulation is still moving the
  target while Playwright aims. Use `dispatchEvent("click")`, the same escape
  hatch the explorer Table rows need.
- **A crashing React subtree looks like a flaky selector.** When
  `CulturalLineageExplorer` threw on selection, the "Clear selection" button
  appeared for one frame and then detached forever, and Playwright reported
  *"element was detached from the DOM, retrying"* until the timeout. If a
  locator resolves and then keeps detaching, read `page.on("console")` before
  touching the selector — the real message was
  `TypeError: v is not iterable`.
- **Envelope-vs-list is THE shape defect in this client, and only a browser
  finds it.** Three of the four real bugs this story caught were the same
  mistake: `/api/etymology-relations/trace/:word` answers `{tree, …}`,
  `/api/cultural-lineages/{ancestors,descendants}/:id` answer
  `{entityId, lineages, count}`, and `/api/languages` answers a **bare array**
  where two pages expected `{items, count}`. Fixtures in the unit suites are
  hand-written to the shape the component wants, so no vitest run can see any of
  them. When adding a spec for a surface, probe its endpoint with `request.get`
  first and read what actually comes back.
- **Radix `SelectTrigger`s need an `aria-label`.** The quiz's setup pickers are
  labelled by bare `<label>`s with no `htmlFor`, so the comboboxes had no
  accessible name at all — for a screen reader or for
  `getByRole("combobox", { name })`. Added rather than worked around.
