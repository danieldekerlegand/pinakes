# `services/api/` — the unified Python backend (FastAPI)

The **`pinakes`** package: routing, auth, request/response shaping, and serving
the built React client. It replaced `server/` (TS/Express), which no longer exists
([`docs/archive/UNIFIED-PROJECT-PLAN.md` §4/§5](../../docs/archive/UNIFIED-PROJECT-PLAN.md)).
Distinct from `pinakes_engine` in [`engine/`](../../engine/) and from the ML/training
workspace, which now lives in the private `lugh` repo (see
[`docs/explanation/LUGH-EXTRACTION-PLAN.md`](../../docs/explanation/LUGH-EXTRACTION-PLAN.md)).

**Status: the cutover is done — 306/306 baseline routes are served here** and
the 501 catalog is empty (pinakes:80 US-1). This process serves the built React
client at `/` and the whole `/api` surface, with no Node and no sidecar. `server/` was
deleted by pinakes:80 US-2; nothing here is transitional any more.

```
services/api/
├── src/pinakes/
│   ├── app.py              # create_app() — the four wiring steps, in order
│   ├── routers/            # drop a module in here and it is mounted
│   ├── parity.py           # the Express baseline, read as data
│   ├── not_implemented.py  # the 501 catalog (= baseline minus routers/)
│   ├── client.py           # the built SPA at /, with fallback
│   ├── paths.py            # repo root · dist/public · the parity spec
│   └── __main__.py         # `python -m pinakes`
├── tests/
└── pyproject.toml
```

## Running it

```bash
uv sync --all-packages                        # once, from the repo root
npx vite build --config web/vite.config.ts    # the client, into dist/public
uv run --all-packages python -m pinakes       # http://localhost:3050
```

`$PORT` (default 3050) — the port `server/index.ts` used, so the client's same-origin
`/api/...` fetches carried over unchanged. `PINAKES_RELOAD=1` turns on auto-reload.
Without a client build the API still serves; `/` explains what to run.

## Testing it

```bash
uv run --all-packages pytest services/api/tests -q
uv run --all-packages ruff check services/api
uv run --directory services/api --all-packages mypy
```

The suite drives the app in-process through `TestClient`. What that cannot check
is that the *process* starts, binds and serves — so there is one end-to-end
smoke over real HTTP, and it is what US-1's third acceptance criterion is:

```bash
npx vite build --config web/vite.config.ts    # the client half
uv run --all-packages python scripts/smoke-cutover.py
```

It starts `python -m pinakes` on a free port, loads the client, reads the corpus,
checks the graph surface's *contract* (a checkout with no Neo4j must degrade, not
fail), and drives a write flow end to end into a temp runtime tree. It is not in
the merge gate — it needs a client build — so run it after a change to `app.py`,
`client.py` or `paths.py`.

`--all-packages` matters: this member and `engine/` share one root `.venv`, and
`--project services/api` alone does not install the engine's test toolchain — so
the repo-root `pytest` default (both suites, see `/pytest.ini`) would die during
collection on a cold checkout.

## Adding a route group (what every port tasklist does)

1. Pick a port unit from `/api/_parity/coverage` or from `tags` in
   [`contracts/parity/openapi.json`](../../contracts/parity/openapi.json).
2. Add **one file**: `src/pinakes/routers/<unit>.py`, exposing
   `router = APIRouter()` and registering the baseline's paths **verbatim**.
3. Grade it with that unit's recorded fixtures
   ([`contracts/parity/`](../../contracts/parity/README.md)).

There is nothing else to edit — no router list, no `include_router` call, no
status field. The 501 stub for a route disappears exactly when a router claims
it, because the catalog is computed as *baseline minus routing table*. See
[`src/pinakes/routers/__init__.py`](src/pinakes/routers/__init__.py) for the
full drop-in contract and [`CLAUDE.md`](CLAUDE.md) for the traps.

## Endpoints the shell adds

| route | what |
| --- | --- |
| `GET /api/health` | liveness, discovered routers, whether the client is built |
| `GET /api/_parity/coverage` | every baseline route, split ported/unported, per port unit |

Neither is a parity route — the Express backend has no `/api/health`, and no
baseline path contains `_`.

## The uv workspace

A member of the root virtual workspace ([`/pyproject.toml`](../../pyproject.toml))
alongside `engine/`: one root `uv.lock`, one root `.venv`. It depends on
`pinakes-engine` **as a workspace member** (`[tool.uv.sources]`), which is what
makes "the engine is imported in-process" a resolution fact rather than an
intention.

## What moved in, and what did not

*Corrected 2026-09-03: this section was headed "Moves in later" and described work that has
since happened.*

| Was | Outcome |
|---|---|
| `server/` (TS) | **Done.** Rewritten in Python and deleted (pinakes:80 US-1/US-2). The `server/services/` legacy TS scraper stack was culled, not ported. |
