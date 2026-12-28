# What the sweep could not decide — 900-dead-code-paydown US-3

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

The third of three. [`dead-code-inventory-us1.md`](dead-code-inventory-us1.md) is the candidate
list, [`dead-code-removal-us2.md`](dead-code-removal-us2.md) is what was removed and what
survived, and this file is the residue: **the candidates a static search over this tree cannot
resolve.** Every one of them is left in place. An honest "undecidable" is the result here, not a
failure to finish — the alternative is deleting on a guess, which is the exact failure mode this
tasklist was written to avoid.

Nothing was removed by this story.

## How to re-derive every number below

```sh
node scripts/dead-code-scan.mjs     # US-1's instrument: module reachability
node scripts/undecidable-scan.mjs   # this story's: the four questions reachability leaves open
node scripts/undecidable-scan.mjs routes --list   # or one section at a time, with members
```

`undecidable-scan.mjs` is committed for the same reason US-1's scanner was: every count in this
report is one command away from being checked. It decides nothing; it prints candidates.

```
# routes registered by services/api/src/pinakes/routers/: 262
#   no LITERAL occurrence in web/ e2e/ scripts/ test/: 123
#   still unmatched once runtime URL assembly is modelled: 98  (a LOWER bound)
# modules with at least one importer: 384
#   importers are ALL test files: 37
#   of those, under web/: 17
# exported TS symbols: 2173
#   never named in any OTHER .ts/.tsx file: 507
#     type-level (type|interface): 374
#     value-level (const|function|class|let): 133
# public module-level defs under */src/**.py: 1961
#   never named by another module or any test: 413
#     route handler (framework-invoked): 174
#     other decorator: 67
#     re-exported via __all__: 57
#     plain, no decorator, not in __all__: 115
```

---

## U1. 98 API routes with no caller inside this repo

`services/api/src/pinakes/routers/` registers **262** distinct paths. **123** of them do not occur
as a literal string anywhere in `web/`, `e2e/`, `scripts/` or `test/`.

That number is not the finding, because **this client does not write its URLs down**.
`web/src/lib/queryClient.ts`'s default query function joins the string parts of a react-query
`queryKey` with `/`:

```ts
const url = pathParts.join("/") + (params.toString() ? `?${params.toString()}` : '');
```

So `queryKey: ['/api/languages', languageId, 'word-list']`
(`web/src/components/record/LanguageExtras.tsx:15`) issues `GET /api/languages/<id>/word-list`,
and a grep for `/api/languages/{id}/word-list` finds nothing. Modelling that assembly — treating
every `queryKey` array as a path shape with `*` for its non-literal parts — resolves 25 of the
123 and leaves **98**.

**98 is a lower bound, and the over-match is demonstrable.** `/api/graph/retrieve` is *not* in the
98, yet `grep -rn "graph/retrieve" web e2e scripts test` returns nothing: it was matched by the
Playwright route-mock glob `'/api/graph/*'` in `e2e/graph-ui.spec.ts`. A test double that
intercepts a URL pattern reads exactly like a caller.

**Why these are undecidable, not dead:**

- Every one of the 98 is exercised by `services/api/tests` — the suite is the reason the removal
  bar ("code a test exercises is not dead") is not even reached.
- They are a **published surface**. `contracts/parity/openapi.json` catalogs them, and
  `contracts/capability-manifest.json` advertises a subset by path as the KCB `x_surfaces`
  peers are handed addresses for (`/api/kcb/fetch:203`, `/api/kcb/subscribe:234`).
- At least one has a **real consumer in another repo**: `/api/graph/retrieve` is named by
  `lugh`'s `src/lugh/kgqa_eval.py:388` and `docs/reference/kgqa-dataset.md:149` as the retrieval
  leg of its KGQA baseline. Deleting it because the atlas client does not call it would break a
  repo that is not in this tree.

**Left in place, all 98.** What would decide them is not a better grep: it is an access log from
a running deployment, or a consumer-declared contract test per route.

## U2. 37 modules whose only importers are tests — 14 of them newly so

A module imported solely by its own `*.test.ts` is alive by this tasklist's rule and shipped to
nobody. There are **37**, of which **17 are under `web/`**.

The split matters, because two of the three groups are decidable and one is not:

| Group | Count | Verdict |
|---|---|---|
| `scripts/*.ts` (`audit-tsv`, `convergence-qa`, `wikibase-store`, `secret-scan`, …) | 17 | **Alive by design.** These are hand-run CLI entry points invoked as `npx tsx <file>` and documented in `scripts/CLAUDE.md`; a test being the only *importer* is the expected shape, exactly as US-1's C4 recorded. |
| `contracts/{koine-schema,participant}.ts`, `e2e/support/graph-state.ts` | 3 | **Alive by contract.** `contracts/` is mirrored into koine and consumed outside this tree (U5); `e2e/support/` is Playwright fixture code. |
| `web/src/**` library modules | 17 | **Undecidable — see below.** |

Running the same analysis over `main` (`git show main:<file>` into the same resolver) gives
**23** test-only modules, of which **3** are under `web/`. So US-2's removals moved **14 web
library modules from product-consumed to test-only**:

```
web/src/components/visualizations/artifact-viewer-utils.ts
web/src/components/visualizations/geo-distribution-utils.ts
web/src/components/visualizations/scene-generator-utils.ts
web/src/components/visualizations/shared/GeoDistributionMap.tsx
web/src/components/visualizations/shared/VisualizationContainer.tsx
web/src/components/visualizations/shared/chord-diagram-utils.ts
web/src/components/visualizations/shared/heatmap-utils.ts
web/src/lib/visualization/culture-relationship-web.ts
web/src/lib/visualization/deity-network-transformer.ts
web/src/lib/visualization/extrusion-utils.ts
web/src/lib/visualization/migration-flow-data.ts
web/src/lib/visualization/parallel-coordinates.ts
web/src/lib/visualization/temporal-boundary-morphing.ts
web/src/lib/visualization/trade-network-transforms.ts
```

Each was imported on `main` by a component US-2 deleted — `parallel-coordinates.ts` by
`ParallelCoordinatesVisualization.tsx`, `deity-network-transformer.ts` by `DeityPantheonGraph.tsx`,
`temporal-boundary-morphing.ts` by the three temporal map layers, and so on.

The remaining 3 (`TreeVisualization.tsx`, `lib/pwa/cache-strategy.ts`,
`lib/visualization/map-gestures.ts`) were **already test-only on `main`** — pre-existing, not
caused by this branch.

**This is the honest cost of US-2, and it is stated rather than hidden.** These modules are
tested, correct and unreferenced by anything the user can reach. Whether each is a library
awaiting the visualization that will use it, or weight with a test attached, is a product
decision about the atlas roadmap — not something a scanner can settle. **All 37 left in place.**

> **Decided 2026-12-28 by the operator:** the 109 routes nobody here calls stay, since this is an
> API that others read. The modules under `web/` that only a test imported are deleted with their
> tests. One stays: `lib/pwa/cache-strategy.ts`, whose test holds `public/sw.js` to it. The other 22
> are the scripts run by hand and the contract and e2e files above, which are alive. The counts in
> this file are of 2026-09-03; the scanner gives those of today.

## U3. 507 exported TS symbols no other file names — 374 of them type-level

US-1's limit #1 was that the method is module-level: a file counts as reached if *anything*
imports it, so dead exports inside live modules are invisible. Measured, that gap is **507 of
2,173 exported symbols (23%)**, and the shape of it is the reason it stays undecided:

- **374 are `type` or `interface` declarations, and a type is used structurally.**
  `contracts/wikibase-mapping.ts` is the clearest case: 27 of its 47 exports are unnamed
  elsewhere, and **all 27 are types** (`WikibaseHardSliceCase`, `WikibaseRankModel`,
  `WikibaseProvenanceModel`, …). A consumer writing `mapping.hardSlice.cases[0].queries` is
  typed by every one of them without ever spelling one. They are the typed shape of a contract
  document that `contracts/CLAUDE.md` requires be complete. Deleting an "unused" type export
  there is deleting part of a published contract.
- **133 are value-level** (`const`/`function`/`class`), concentrated in
  `web/src/lib/visualization/geospatial-transformers.ts` (17), `d3-helpers.ts` (11) and
  `contracts/computation.ts` (7). These are the real symbol-level candidates — and note that the
  first two sit in exactly the library layer U2 just stranded, so the two findings are the same
  wound seen from two angles.

A regex cannot separate "unused" from "used through a re-export, a spread, or an index
signature", and this repo's own history says the difference is not theoretical. **Left in place.
What would decide it is a type-aware tool** (`ts-prune`/`knip`), which is not in this workspace,
and adding one is a tooling change, not a removal.

## U4. 115 Python public defs that are neither dispatched nor exported

US-1 measured Python at **module** level and got a clean negative — zero unreferenced modules.
It explicitly deferred the symbol level to this story rather than papering over it. Measured now:
**413 of 1,961** public module-level defs are named by no other module and no test. The
decomposition is the whole point:

| How it is reached | Count | Decidable? |
|---|---|---|
| `@router.get/post/...` route handler | 174 | **Yes — alive.** Invoked by Starlette's router, never by name. A caller-count tool would delete the API. |
| Some other decorator | 67 | **No.** Each is a per-decorator question (fixtures, validators, registrations). |
| Re-exported through `__all__` | 57 | **Yes — alive by declared surface.** `__all__` is the module's stated public API. |
| Plain def, no decorator, not in `__all__` | **115** | **No — this is the residue.** |

Samples of the 115: `engine/.../schema/mapper.py:map_preserving_record`,
`engine/.../orchestrate/publish.py:sha256_line`,
`services/api/.../analytics/anomaly.py:trait_features`. Each *looks* like a helper whose caller
went away, and each could equally be a deliberately-public seam. **`vulture` is still not in this
workspace**, and a symbol-level Python claim without a tool behind it is a guess — which is what
US-1 said, and re-running the guess at higher volume would not change that. **Left in place.**

## U5. Cross-repo consumers — checked for the first time, and still not closed

US-1 listed "no cross-repo consumers" as limit #3 and this portfolio has been bitten by it
before, so this story actually looked instead of only asserting. Read-only greps over the sibling
checkouts, at the revisions they were at on 2026-09-03:

| Repo | HEAD | What it names from pinakes |
|---|---|---|
| `lugh` | `92d40a5` | `/api/graph/retrieve` (`src/lugh/kgqa_eval.py:388`, `docs/reference/kgqa-dataset.md:149`); `pinakes:agent:finetune`; `pinakes_engine` |
| `insimul` | `db49f46` | `contracts/predicate-mapping.json` as the registry its grounding corpus conforms against (`babylon/packages/core/docs/predicate-mapping-registry.md:7,136,160`) |
| `agora` | `0c4c0a3` | vendored fixture copies of `canonical-schema.json` and `predicate-mapping.json` |
| `koine` | `513e721` | the spec side of the mirror (`registryVersion`, KCB manifest extension URI) |
| `argos`, `cuneiform` | `8d1d2ba`, `4c73d4f6d` | prose references only in the files scanned |

**What this check does NOT establish**, and why nothing under `contracts/` was removed on its
authority:

1. It sees **six repos that happen to be checked out on this machine**, at whatever revision
   they were at. A consumer nobody has cloned here is invisible, and so is one on a branch.
2. Consumption is often **by copy**. agora holds fixture *copies* of two contract documents;
   insimul conforms against a corpus at `$INSIMUL_ROOT`. A copied artifact keeps working after
   the source is deleted and fails later, at re-vendor time, in someone else's repo.
3. Consumption is **cross-language**. `contracts/*.json` becomes both `contracts/generated/*.ts`
   and `contracts/python/`; a TS-only symbol scan cannot see a Python consumer, and neither sees
   the Rust one in agora's translation crate.

## U6. Reflective dispatch — three cases, and all three were resolved by reading the table

Not everything reflective is undecidable. Recorded here because the *method* is the finding: each
of these has a lookup table, and a table can be read exhaustively.

- **`services/api/src/pinakes/routers/*.py`** — `discover_routers()` imports by `pkgutil`
  (`routers/__init__.py:27-70`). US-1's C1; alive, 49 modules.
- **`services/api/src/pinakes/kcb/mcp.py`** — `handler = getattr(handlers or LIVE_HANDLERS, attribute)`
  at `:694`, where `attribute` comes from the `_DISPATCH` table at `:634`. **Seven entries, seven
  methods on the `ToolHandlers` Protocol (`:509-515`) — 1:1, nothing orphaned on either side.**
- **`engine/src/pinakes_engine/datalog/materialize.py:78`** — `_COMPARATORS: dict[str, Callable]`
  maps ten operator spellings to `operator.lt`/`ge`/… Every target is a stdlib builtin, so no
  local function hides behind the table.
- **`engine/src/pinakes_engine/ontology/`** — six linkers self-register at import time
  (`DEFAULT_REGISTRY.register(StructuralLinker())` and five siblings), and
  `ontology/__init__.py` imports all six, so all six registrations fire. This one is only
  *half* decidable: the registry proves each linker is reachable, but not that any still
  produces links. That is a coverage question, not a reachability question.

**The residual risk is the shape, not these instances:** a table-driven dispatch added later,
with an entry pointing at nothing, is invisible to every tool used in this tasklist.

## U7. What the client assembles at runtime, beyond URLs

- **`React.lazy(() => import("@/components/explorer/visualizations/GenericTree"))`** —
  `web/src/lib/visualization/adapters/registry.ts` selects visualizations by descriptor at
  runtime. The scanner follows these edges *only because the specifier is a string literal*. A
  single `import(variable)` anywhere would silently orphan a whole directory. There is currently
  no such call in `web/`, `scripts/` or `contracts/` — verified, not assumed.
- **`web/src/lib/i18n/translate.ts:32`** — `dict[key] ?? FALLBACK_RESOURCES[key] ?? key`.
  Translation keys are resolved by string. No computed `t(\`…\`)` call exists today, so the key
  set is decidable *at present*; the moment one appears, unused-key analysis becomes guesswork.
- **`web/src/index.css`** — 14 of 31 bespoke class selectors (`.language-status-living`,
  `.tree-connector`, `.text-warning`, `.reduce-motion`, …) are named by no `.ts`/`.tsx`/`.html`
  file. A grep for template construction (`` `language-status-${…}` ``) finds none, so this is
  **not** a dynamic-dispatch case — it is a **scope** case: CSS was never in US-1's measured file
  set, which is why US-2's S5 left `.high-contrast`/`.reduce-motion` alone. A CSS sweep is its own
  pass with its own instrument; deciding it from a TS-shaped inventory is acting past the
  evidence.

## U8. Generated and vendored code — dead by import, live by gate

Unchanged from US-1's C3 and re-stated because it is the class most likely to be re-litigated:
`contracts/generated/{index,capability-manifest,lexicon-mapping,predicate-mapping}.ts` is
unreached by the module graph and **deleting it registers as drift in `bun run check:contracts`
and blocks the merge**. The vendored koine mirrors are immutable here by `CLAUDE.md` invariant.
Generated code is not evidence about its own liveness — the generator and the gate are.

---

## The limits of the method, stated plainly

What a static search over this tree **cannot** see. The first six carry over from US-1; the rest
this story added, and four of them were learned the hard way rather than reasoned about.

1. **Module-level, not symbol-level** — quantified in U3 (507 TS exports) and U4 (115 Python defs).
2. **Regex, not a type-aware graph** — `export * from` keeps a whole directory reachable.
3. **No cross-repo consumers** — U5 narrows this but does not close it: six local checkouts, at
   one revision, some consuming by copy.
4. **Runtime-assembled identifiers are invisible** — U1's `queryKey` join is the live proof; US-1's
   `new Worker(new URL(…))` false positive was the first.
5. **Data files are out of scope** — TSV columns, fixtures, JSON, images. And CSS (U7).
6. **"Documented in a CLAUDE.md" is treated as reached** — deliberate (it keeps U2's 17 hand-run
   scripts alive) but a stale doc entry therefore reads as a live consumer.
7. **A dependency graph cannot see a peer dependency.** US-2's S4: `maplibre-gl` and `date-fns`
   have zero direct imports and are both load-bearing. Only reading every
   `node_modules/*/package.json` for `peerDependencies` finds them.
8. **Substring matching lies about scoped packages** — `grep -F deck.gl` matches `@deck.gl/core`.
   Resolve specifiers to package names.
9. **A test double looks exactly like a caller.** `e2e/graph-ui.spec.ts`'s `'/api/graph/*'` route
   mock is why U1's 98 is a lower bound rather than a count.
10. **A report is a root.** US-2 found that citing a path in a committed `.md` makes the scanner
    treat it as reached — including this file. Move `docs/explanation/dead-code-*.md` aside before
    re-scanning, or the sweep's own paperwork will keep its subjects alive.
11. **A "computed import" may be a string in generated output.** The scanner reports
    `scripts/gen-contract-bindings.ts -> ./${module}`; that line (`:648`) emits
    `export * from "./x"` into a *generated file* and is not an import at all. Fifteen specifiers
    are unresolved in total; the other fourteen are `.json` imports, which are out of scope.
12. **"It has a test" is not "it is alive", and "no product consumer" is not "it is dead."** U2 is
    the whole argument: 37 modules sit on the wrong side of that gap, and no amount of static
    analysis moves them off it.

## What would actually decide these

Per class, so the next sweep does not re-run this one's searches:

| Class | The evidence that would settle it |
|---|---|
| U1 — 98 uncalled routes | an access log from a running deployment, or a consumer-declared contract test per route |
| U2 — 37 test-only modules | a product decision about the atlas roadmap; nothing technical resolves it |
| U3 — 507 TS exports | a type-aware tool (`ts-prune`, `knip`) — adopting one is its own tasklist |
| U4 — 115 Python defs | `vulture` in the workspace, or runtime coverage over the service suite |
| U5 — cross-repo | a declared downstream-consumer contract (`contracts/wikibase-mapping.json`'s `downstreamContract` is the model) rather than a grep over whatever is checked out |
| U7 — CSS, i18n keys | a CSS-scoped instrument; the TS inventory should not be stretched over them |
