# pinakes

**The definitive open, interactive atlas of human language and culture across geography
and time.** Human cultural knowledge — languages, cuisines, religions, migrations,
archaeology, genetics — is scattered, siloed by domain, and rarely temporally or
geographically situated in one correlatable model. pinakes builds the open reference
where it is: a **Wikidata-anchored canonical graph** in which every entity is situated in
time and space and "Yamnaya → Persians" is a traversable path — explored through an
interactive atlas of 8,600+ languages and 15+ cultural domains (cuisine, music, religion,
writing systems, deities, myth, trade, genetics, …), each cross-linked through etymology
chains, the cultural-lineage DAG, and cross-domain correlation.

The same graph makes pinakes the ecosystem's **canonical knowledge authority**: the
citable, provenance-carrying corpus that fabric peers ground against and that **lugh**
trains on (shared `cs:` id-space), published as a koine **KCB provider** with MCP/A2A
fronts and KINP identity. Vision, current state, and the full milestones program are in
[`ROADMAP.md`](./ROADMAP.md).

**One Python service + one React client.** A FastAPI backend
([`services/api/`](./services/api/)) serves the whole `/api` surface *and* the built
React/Vite client ([`web/`](./web/)) from a single process, for exploring language,
culture, and deep history through interactive visualizations. Storage is **TSV-first** —
`data/source/lexicons/*.tsv` is the source of truth (loaded by
`pinakes.lexicons.storage`); there is no Postgres/Drizzle in the live path.

The TypeScript/Express backend this replaced was deleted in the final cutover
(`tasks/chief/completed/80-cutover.json`; docs/archive/UNIFIED-PROJECT-PLAN.md §7 Phase 4) after all 306
of its routes were ported — `contracts/parity/` is the frozen baseline the service is
still graded against. The TypeScript that remains is the client, the cross-cutting
contracts ([`contracts/`](./contracts/)) and the repo tooling ([`scripts/`](./scripts/)).

pinakes also consumes a **shared pinakes-engine graph** (Neo4j + Datalog) for
cross-domain correlation; the CPU-domain compute (linguistic distance, etymology) lives
in the service beside it. The engine is **imported in-process** — there is no sidecar HTTP
hop on the live path — and is **first-party pinakes code** at
[`engine/`](./engine/) — formerly vendored under `packages/culture-scrape/`, relocated into
pinakes proper and renamed to the `pinakes_engine` package. Canonical **format
rendering** — Neo4j/Prolog/Soufflé/ProbLog/TSV — is delegated to the embedded agora
translation engine (`agora:60-translation-engine-rust`) rather than hand-written here; see
[`docs/archive/REMOVED_FEATURES.md`](./docs/archive/REMOVED_FEATURES.md) for the retirement and what
remains in Python.

## Quickstart

```bash
npm install                   # the client + the repo tooling
uv sync --all-packages        # the Python service + the engine (one root .venv)
cp .env.example .env          # fill in API keys / graph config as needed

npm run build && npm start    # build the client, then serve everything from one
                              # process (`python -m pinakes`, $PORT default 3050)
npm run dev                   # client-only Vite dev server with HMR; proxies /api to
                              # a service started separately with `npm start`
npm run dev:full              # bring up Neo4j + load the canonical export into it,
                              # build the client, then `npm start` (needs Docker for
                              # the graph half; PINAKES_SKIP_GRAPH=1 skips it)

npm run check                 # typecheck the client + contracts (tsc -p web/tsconfig.json)
npm run check:scripts         # typecheck scripts/ (its own tsconfig)
npm test                      # the full vitest suite
npm test -- <path>            # tests, scoped to what you changed

uv run --all-packages pytest engine/tests        # the engine suite
uv run --all-packages pytest services/api/tests  # the service suite
```

`.chief/verify.sh` runs exactly the checks a given diff needs and is the merge gate;
`CHIEF_VERIFY_DRY_RUN=1 .chief/verify.sh` prints the plan without running it.

The app runs fully **without** the graph stack — graph-dependent UI simply disables with a
tooltip. See the runbook below to enable it.

**Engine-container status.** *(Corrected 2026-09-03 — this section used to describe the
`/api/graph/*` routes as sidecar-backed and therefore degraded. They are not: the engine is
imported **in-process**, so search / metrics / datalog / cypher answer from this process with
no second service running. The only thing the container's failure to build actually blocks is
running the engine's own standalone explorer under Docker.)*

The `pinakes_engine` **Docker image** does not build: the embedded agora translation engine is
vendored as a macOS/arm64-only wheel, so the linux image is blocked until `agora:60` ships a
portable artifact (full reasoning at the top of
[`infra/engine.Dockerfile`](./infra/engine.Dockerfile)). Nothing on the app path depends on it —
`npm run graph:up` / `dev:full` bring up **Neo4j only**, which is the whole graph dependency.
`npm run sidecar:up` still tries to build the image and therefore fails. The engine's standalone
explorer runs fine outside Docker: `cd engine && uv sync --all-extras && uv run pinakes_engine
serve <corpus> --port 8800`. Nothing in this repo dials that port.

## Documentation

- **Roadmap** — [`ROADMAP.md`](./ROADMAP.md): vision & scope, current state (corpus
  coverage, fabric caveats), and the single consolidated milestones list — shipped,
  in-progress, and the mined Phases A–C.
- **Graph integration & runbook** — [`docs/explanation/engine-integration.md`](./docs/explanation/engine-integration.md):
  architecture, the `/api/graph/*` route catalog and degradation contract (§10b), and the
  app-side **run / deploy / extend** runbook incl. env vars, `dev:full`, docker-compose, and
  production notes (§10c).
- **Canonical data contract** — [`docs/reference/canonical-schema.md`](./docs/reference/canonical-schema.md):
  node/edge schema, per-lexicon mapping, export/reconcile/write-back/QA tooling.
- **Autonomous iteration** — this repo drives on **Chief**: `.chief/config`,
  `.chief/verify.sh` (the merge gate), `.chief/agent-context.md`, and tasklists under
  `tasks/chief/` (finished ones in `tasks/chief/completed/`). Its predecessor, the Ralph loop,
  is recorded in [`docs/archive/ralph-workflow.md`](./docs/archive/ralph-workflow.md) —
  **superseded**: its PRD library `tasks/ralph/` no longer exists, though `scripts/ralph/` does.
- **Self-describing koine participant** —
  [`docs/reference/self-describing-participant.md`](./docs/reference/self-describing-participant.md): the four facets
  Pinakes owns in-repo — its namespace and minting authority, its capability manifest, its
  egress/dialect policy, and its public bridge mappings — where each lives, and why Pinakes
  needs only **koine** (the spec) and **agora** (the runtime) to join the fabric.
- **Capability bus (KCB) + the KFT `finetune` provider** —
  [`docs/reference/capability-bus.md`](./docs/reference/capability-bus.md): the manifest Pinakes publishes, its
  MCP/A2A fronts, and the **specialized, local-only** fine-tuning provider. Its trainer is
  **no longer in this repo**: the `ml/` workspace was extracted into the private **`lugh`**
  repo as `lugh:agent:finetune` ([`docs/explanation/LUGH-EXTRACTION-PLAN.md`](./docs/explanation/LUGH-EXTRACTION-PLAN.md)),
  and since the cutover deleted the app-side dispatch wrapper, a KFT job is run against
  lugh directly (`uv run --project $LUGH_ROOT pinakes-train-slm --kft-job <manifest>`);
  Pinakes still *advertises* and describes the capability on its MCP/A2A fronts.
  Fine-tuning is deliberately multi-provider (KFT §9/FT-K), and **two sibling
  legs are NOT built in this repo**: the *general*, cloud-capable trainer
  (`agora:90-finetune-trainer`) and the KCB client that calls both
  (`cuneiform:90-finetune-client`, replacing its `Runner::Stub`). Program map:
  `koine/tasks/chief/README.md`, Tranche D.
- **Data/correlation engine** — [`engine/README.md`](./engine/README.md)
  (Python ≥3.11; own `mypy`/`pytest`/`ruff` toolchain).

Nearby `CLAUDE.md` files (`services/api/`, `scripts/`, `contracts/`) hold
directory-specific conventions.
