# Security & Hardening

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

Tracks the `ralph/security-hardening` work (US-001…US-008), cross-linked from the roadmap's [Phase-15 status → Hardening](./roadmap/prd-pinakes-deep-history-roadmap.md#phase-15-status-so-far) bullet.

## API keys are server-side only

**Principle:** third-party API keys are read only by the server (`process.env.*` on Express, `os.environ` on the Python service — both proxies below are Python's since pinakes:64 US-1); they are never exposed to the browser bundle. Vite inlines any `import.meta.env.VITE_*` value into client JavaScript at build time, so a `VITE_`-prefixed secret is a shipped secret. The client therefore never holds a provider key — it calls a **proxy endpoint**, and the server makes the authenticated upstream call. Which *backend* answers the proxy is an implementation detail the guards below deliberately do not depend on.

### Gemini (US-001)

All Gemini usage lives under `services/api/src/pinakes/` — `ingest/text_extractor.py`, `narrative/llm.py`, `media/{images,map_image}.py` and `routers/media.py` — and reads the server-side **`GEMINI_API_KEY`** (model id from `GEMINI_MODEL`). The client triggers model work exclusively through service routes; the key stays on the server.

> **Corrected 2026-09-03.** This paragraph said Gemini usage lives under `server/services/*` and is reached through *Express* routes. The 80-cutover deleted `server/`; every call is now a Python REST call from the paths above, and the `@google/generative-ai` SDK is **no longer a dependency of this repo at all** (900-dead-code-paydown US-2 removed it). One consequence for the guard below: the "an import of the `@google/generative-ai` SDK from `web/` is not detected" caveat recorded on 2026-08-25 is now moot — there is no such package installed to import. The `VITE_`-prefix and direct-endpoint halves of the guard are unaffected and still run.

Representative client-facing proxy endpoints (the client posts content, the server calls Gemini):

- `POST /api/extract/text` — paste-a-paragraph → structured entity drafts (Gemini). **Served by the Python service** (`services/api/src/pinakes/routers/extract.py` over `pinakes.ingest.text_extractor`; the Express handler answers 501). The model is called over REST with the key in an `x-goog-api-key` **header** — never a query parameter, which every hop in between would log. The boundary is injectable (`TextExtractorDeps`) so it is tested against recorded fixtures with **no live model call and no key** — see `services/api/tests/test_text_extractor.py`.
- `POST /api/map/analyze-image` — `pinakes.media.map_image` builds its Gemini call from `GEMINI_API_KEY`. (The two Gemini corpus generators, `POST /api/scraping/{families,mythology}`, were deleted: they replaced corpus tables with model output. Both paths now answer 501 `retired`.)

**Config:** `.env.example` declares `GEMINI_API_KEY` (server) and deliberately **does not** declare `VITE_GEMINI_API_KEY`. Never reintroduce a `VITE_`-prefixed Gemini var. The value that was exposed is on the permanently-compromised register (`gemini-api-key-2026-08`) and is never reused or re-pointed — see [Permanently compromised credentials](#permanently-compromised-credentials).

**Regression guard:** `scripts/no-client-side-keys.test.ts` asserts (1) `.env.example` declares no `VITE_`-prefixed provider key — and still declares the server-side `GEMINI_API_KEY`, so the guard cannot be satisfied by deleting the feature — (2) no `web/` source references a `VITE_`-prefixed provider key, and (3) no `web/` source calls a provider endpoint directly (`generativelanguage.googleapis.com` among them). It sweeps Gemini, Translate and Merriam-Webster together, and fails if the sweep finds no files to check, so an empty pass cannot read as a clean one. That the *Python* proxy serves a keyless client request and returns no key is `services/api/tests/test_ingest_routes.py`.

> **Corrected 2026-08-25, the same defect as the Translate section below.** This paragraph cited `server/security/gemini-proxy.test.ts`. That file does not exist and neither does `server/security/` — the fix in `17950e75` was applied to the Translate section and not to this one, which is exactly the failure that commit describes: *a documented guard that is absent is worse than an undocumented gap, because a reader stops looking.* Two claims the old paragraph made are **not** carried by the guard now cited, and are recorded here as posture rather than enforcement: an import of the `@google/generative-ai` SDK from `web/` is not detected (the sweep matches key names and endpoints, not package imports), and nothing asserts on the retired `/api/extract/text` handler, which no longer exists in `server/`. Both were verified true by inspection on 2026-08-25; neither is guarded.

### Google Translate (US-002)

Translation is proxied server-side. The client calls **`POST /api/translate`** with `{ text, to, from? }`; the server (`services/api/src/pinakes/routers/translate.py` over `pinakes.ingest.translate` since pinakes:64 US-1; the graded spec it was ported from, `server/services/translate.ts`, was deleted with the rest of `server/` in the 80-cutover) makes the upstream Google Translation v2 call using the server-side **`GOOGLE_TRANSLATE_API_KEY`**. The key never reaches the browser.

- **Client:** `web/src/lib/scraping.ts`'s `GoogleTranslateAPI` posts to `/api/translate` and no longer reads any `process.env` / `VITE_` key. A `503` (no key configured) or `502` (upstream failure) degrades gracefully to the next translation source.
- **Server contract:** `200 { translation, source, from, to }`; `400` invalid body (missing `text`/`to`); `502` upstream failure; `503` when no server-side key is configured (translation is optional — the app runs without it, mirroring `GEONAMES_USERNAME`).
- **Injectable boundary:** the network call is behind `TranslateDeps` and the key is a parameter, so `services/api/tests/{test_translate,test_ingest_routes}.py` exercise the proxy with a fake upstream and **no real key** (asserting the server-side key is used and never echoed back). The live call is a POST through the engine's rate-limited client, and is **not cached** — a cached response carries the URL it was fetched from.

**Config:** `.env.example` declares `GOOGLE_TRANSLATE_API_KEY` (server) and the old `VITE_GOOGLE_TRANSLATE_API_KEY` was **removed**. Never reintroduce a `VITE_`-prefixed translate var.

**Regression guard:** `scripts/no-client-side-keys.test.ts` asserts (1) `.env.example` declares no `VITE_`-prefixed provider key, (2) no `web/` source references one, and (3) no `web/` source calls a provider endpoint directly. It covers **Gemini, Translate and Merriam-Webster**, not translate alone.

> **Corrected 2026-08-25.** This section previously cited `server/security/translate-proxy.test.ts`. That file did not exist — there is no `server/security/` directory in this repository, and no test anywhere asserted on `VITE_` prefixes. The posture it described was real and had been applied; nothing enforced it. A documented guard that is absent is worse than an undocumented gap, because a reader stops looking. The guard now exists, runs under `npm test`, and has been shown to fail: planting `import.meta.env.VITE_GEMINI_API_KEY` under `web/src/` turns it red and names the file.

## Permanently compromised credentials

**Standing rule, not a pending question.** The `GEMINI_API_KEY` exposed by this
repository is **PERMANENTLY COMPROMISED**. It is never reused, never re-pointed,
and any replacement is issued on an account this project owns. This is a policy,
not a status line waiting on news: the key belongs to a third party, so this
repository cannot revoke it, cannot compel an answer about whether anyone else
did, and must not assume it was revoked. A credential handled as live forever
needs no confirmation from anyone to be handled safely.

### The register

| id | Variable | Provider | Status | Fingerprint |
| --- | --- | --- | --- | --- |
| `gemini-api-key-2026-08` | `GEMINI_API_KEY` | Google Gemini | PERMANENTLY COMPROMISED | *(none recorded — see below)* |

The register lives in [`scripts/compromised-credentials.test.ts`](../../scripts/compromised-credentials.test.ts).
Entries are **added, never removed** — a credential does not stop being burned
because time passed, and a revocation this project does not control is not
something it can verify.

**How it was exposed:** committed in four `.env` commits, *and* inlined into the
client bundle through `VITE_`-prefixed use (Vite inlines any `import.meta.env.VITE_*`
value at build time, so that key shipped to every browser that loaded the app).
The prefix was removed and the four commits purged with `git filter-repo` on
2026-08-25 — see [`tasks/chief/completed/103-rotate-keys-purge-env-history.json`](../../tasks/chief/completed/103-rotate-keys-purge-env-history.json).

### The guard

[`scripts/compromised-credentials.test.ts`](../../scripts/compromised-credentials.test.ts)
enforces the rule under `npm test`, which `.chief/verify.sh` selects on any
TypeScript change — so it is a merge gate, not only a CI/pre-commit one. Two
rules of deliberately different strength:

1. **Shape** — no token of a registered credential's issued shape (`AIza…` + 35
   characters, for Google) may appear anywhere in the **tracked tree**. This is
   the rule that bites, and it is broader than the register on purpose: it also
   catches a *replacement* key committed in the burned one's place, which is the
   realistic way this posture decays.
2. **Identity** — when the register carries a SHA-256 fingerprint, a shape hit
   whose digest matches is named as that specific credential.

Unlike [`scripts/secret-scan.ts`](../../scripts/secret-scan.ts), this guard has
**no path allowlist and no inline `secret-scan:allow` escape hatch**. That
trade-off is right for a generic scanner — one nobody can silence is one everyone
bypasses with `--no-verify` — and wrong for a credential already known to be
burned. The sweep includes the guard file itself, so its own "no literal keys
here" claim (shapes and fixtures are assembled from fragments at runtime) is
enforced rather than asserted, and it fails if the sweep finds no files, so an
empty pass cannot read as a clean one.

### Why the fingerprint is empty

The raw value is **not recoverable from this repository**, which is the purge
working rather than a gap: the four `.env`-bearing commits no longer exist,
`git log --all -S` finds the value in zero commits, and no `.env` is present in
the tree. Rule 1 covers the credential regardless — a register entry with a null
fingerprint is still swept by shape, and the guard proves that on the real entry
rather than only on a synthetic one.

A SHA-256 of a ~208-bit key is not reversible, so a fingerprint is **not itself a
secret** and is safe to commit. An operator holding the value can record one
without ever pasting it into a file:

```sh
printf '%s' "$THE_COMPROMISED_KEY" | shasum -a 256   # paste only the digest
```

…then set `sha256` on the register entry. Findings are masked (`AIza…7x`), so a
report is safe to paste into a ticket.

### Outreach record

The attempt is ours; the reply is not. This log records what this project **did**,
with dates. It is append-only, and a confirmation — if one ever arrives — is
appended as an update rather than being the thing everything waits for. Nothing
here gates anything: the standing rule above already assumes the key is live
forever, so news of a revocation would be good news, not a prerequisite.

| Date | Action | Outcome |
| --- | --- | --- |
| 2026-08-25 | Exposure identified — `GEMINI_API_KEY` committed in four `.env` commits *and* inlined into the client bundle through a `VITE_` prefix. | Scope established: `.env` only; the rest of the tree verified clean. |
| 2026-08-25 | Every in-repo dependence removed — `VITE_` prefix deleted, Gemini calls made server-side only, `.env` purged from all 1107 commits with `git filter-repo` and force-pushed. | All remote and local refs report 0 `.env`-bearing commits. |
| 2026-09-03 | Key placed on the register above; the guard landed (`scripts/compromised-credentials.test.ts`). | Rule enforced under `npm test`, so `.chief/verify.sh` selects it. |
| 2026-09-03 | **Public notice published** — [`.github/SECURITY.md`](../../.github/SECURITY.md) states the exposure, names the register id `gemini-api-key-2026-08`, asks whoever owns the issuing account to revoke, and opens a private reply channel (GitHub Security Advisories). No key value appears in it. | Published in the tree, so the attempt is evidenced by the file and its commit rather than asserted. **Broadcast, not a direct notice; no reply received.** |
| *(not sent)* | **Direct out-of-band notice to the owning account — NOT SENT.** No contact address for that account is recorded anywhere in this repository, and the purge means the key itself can no longer be read from here to identify the project it belongs to. | **No confirmation received as of 2026-09-03.** Template below; an operator with an address sends it and appends a row. |

**The published notice is a real attempt; the last row is still empty, and says
so.** Publication is the one outreach channel this project controls, and its
result is checkable: the file exists, the commit dates it, and a guard fails if it
is ever cited from here without existing. What it is *not* is a direct notice — it
reaches the owning account only if someone there reads this repository. Recording
a direct attempt that cannot be evidenced would be worse than recording nothing;
it is the same failure this document names twice above — *a documented guard that
is absent is worse than an undocumented gap, because a reader stops looking* — and
an outreach nobody can show happened reads as coverage and is not.

**To fill the last row in**, an operator who has an address for the owning account
sends the notice below and appends a row: the date, the channel, what was sent,
and that no reply has been received. Never include the key value — cite the
register id `gemini-api-key-2026-08` instead. If a confirmation later arrives,
append a further line recording who confirmed and when, and leave the earlier rows
standing. The register entry itself does **not** change: a credential does not
leave the register because someone reports it was revoked, and this project could
not verify such a report anyway.

#### Ready-to-send notice

Copy verbatim; it carries no secret, so it is safe to send over any channel.

> **Subject:** Leaked Google API key found in a public repository — please revoke
>
> A Google API key issued on your account was committed to the public repository
> `pinakes` (in a `.env` file, and separately inlined into a browser bundle). We
> do not own the key and cannot revoke it, so we are notifying you.
>
> We have removed every dependence on it, purged the `.env` commits from our git
> history (`git filter-repo`, 2026-08-25), and placed the key on a permanently-
> compromised register enforced by a build guard, so it can never reappear in our
> tree. Please treat the key as leaked and revoke or delete it: clones and forks
> taken before the purge still contain it, and unreferenced objects may remain
> retrievable by SHA for a period.
>
> We are deliberately not including the key value in this message. It is tracked
> as `gemini-api-key-2026-08`; reply through the private advisory form on the
> repository if you need to correlate it.

This is why [`tasks/chief/completed/103-rotate-keys-purge-env-history.json`](../../tasks/chief/completed/103-rotate-keys-purge-env-history.json)
no longer requires that confirmation to close. Its obligation is the part this
project controls — depend on the key nowhere, guard its return, record the
attempt — and each of those three is checkable here.

### What this does NOT claim

It does not close the exposure. The key may still be live on an account this
project does not control; clones and forks retain the purged blob; and GitHub may
serve unreferenced objects by SHA for a period. This section closes *this
project's* obligation — to depend on the key nowhere, to guard its return, and to
say plainly what remains outside its reach — which is a different and smaller
thing than the exposure being over.

## Git history rewrite — the `.env` purge

A third party's credential must not stay published here. The four commits that
carried `.env` were removed from history on **2026-08-25** with `git filter-repo`
and the rewrite was force-pushed. This section is the record: what ran, what was
verified afterwards, and — the part that matters most — what a purge does **not**
achieve. The register and [outreach record](#outreach-record) above are the other
half; neither one ends the exposure.

### What ran, and the scope

```sh
git filter-repo --path .env --invert-paths --force
```

**Scope is exactly `.env` — nothing else.** The working tree was swept on
2026-08-25 for a second exposure (key, service account, OAuth client id, project
id) and came back clean, so a broader rewrite would have re-written every sha for
no gain. A rewrite is not free: it invalidates every clone, breaks every commit
link anyone has recorded, and each additional path widens the blast radius
without narrowing the leak. The narrow rewrite was the right instrument, and the
sweep is what licensed it.

`.env.example` was untouched and remains the template, with empty placeholders
for both provider keys.

**Reversibility.** A full bundle of all refs was taken and verified *before* the
rewrite, so the operation was reversible right up to the force-push. It is held
out-of-band, deliberately not in this repository: it is the one artefact that
still contains the key, and committing it here would undo the purge in the same
breath. Now that the force-push is confirmed good, that bundle is the last
in-house copy of the exposed value rather than a rollback path anyone expects to
use — see [why the fingerprint is empty](#why-the-fingerprint-is-empty).

### What was verified afterwards

Re-verified on **2026-09-03**, against the state as it stands rather than against
the numbers recorded on the day:

| Check | Observed |
| --- | --- |
| Commits touching `.env`, all refs (`git log --all -- .env`) | **0** |
| Commits touching `.env` on the pushed `main` | **0** |
| Refs the remote serves | **2** — `refs/heads/main`, `refs/tags/corpus-42989db982ad` |
| History preserved | 1131 commits across all local refs; 1112 reachable from `main` (1107 at rewrite time, plus the work done since) |
| `.env` in the working tree | absent; `.env.example` intact with empty key placeholders |
| Tokens of a registered credential's shape, whole tracked tree | **0** ([the guard](#the-guard)) |
| `.gitignore` | ignores `.env`, `.env.local`, `.env.*.local` |
| [`.github/workflows/secret-scan.yml`](../../.github/workflows/secret-scan.yml) | present; runs `npm run secret-scan` on every push and PR |

**One tag needed re-pointing, and it is the reason a purge is checked ref by ref
rather than branch by branch.** `refs/tags/corpus-42989db982ad` pointed into
orphaned pre-rewrite history: `filter-repo` rewrote those commits, but nothing
force-pushed the tag, so it went on serving the old objects — and a tag is a ref,
so the key stayed reachable from a fully "clean" `main`. It was re-pointed to
`f462f6cb`, its identical-tree twin in the rewritten history. A purge verified
only against branches would have reported success with the key still served.

### What the purge does NOT achieve

Four things, all of them still true:

- **Clones and forks retain the blob.** Anyone who cloned before 2026-08-25 has
  the key on disk, and a fork is a clone GitHub keeps for them. Nothing this
  repository does reaches those copies.
- **Unreferenced objects survive by SHA.** GitHub may serve unreferenced objects
  by SHA for a period after a rewrite; GitHub Support can be asked to purge them.
  This is not only a GitHub property — **it is true of this checkout too.** The
  four pre-rewrite commits are unreachable from every ref here, yet the objects
  remain in the local object database until it is garbage-collected, and
  `git cat-file` still resolves them by SHA. "Unreachable" is not "gone", and the
  distinction is what makes revocation the thing that ends this, not the rewrite.
- **The key may still be live.** It was issued on an account this project does not
  control. The purge removed our *publication* of it; only its owner can revoke
  it, and no confirmation has been received — see the [outreach
  record](#outreach-record).
- **It does not stop the next one.** What does that is the `.gitignore` coverage,
  the [secret scan](#secret-scanning-us-003), and the register guard above, all of
  which run on every push. The rewrite is a one-time cleanup of the record.

So: this closes the repository's *record*. The exposure ends when the owning
account revokes the key, which is exactly why the credential sits on a
permanently-compromised register and is treated as live forever in the meantime.

## Local development credentials — decided, not rotated

The open key-custody item asked whether the localhost database passwords are
reused anywhere else, and the answer is recorded here rather than left in a
tasklist note. **Reviewed 2026-08-25 and closed by the operator: they are not
reused anywhere else — no rotation is owed.**

What exists, and where:

| Value | Where | What it authenticates |
| --- | --- | --- |
| `NEO4J_PASSWORD` / `NEO4J_AUTH` = `neo4j/pinakes` | `.env.example`, [`infra/docker-compose.yml`](../../infra/docker-compose.yml) | The Neo4j container on `bolt://localhost:7687`, started from this repo's own compose file. |
| `MARIADB_PASSWORD` / `MARIADB_ROOT_PASSWORD` | [`infra/wikibase-compose.yml`](../../infra/wikibase-compose.yml) | The MariaDB behind the **local** Wikibase stack, same compose-file-and-localhost story. |
| Postgres | — | **Does not exist here.** There is no SQL application database in this repository (see [`CLAUDE.md`](../../CLAUDE.md): Wikibase is canonical; Neo4j and DuckDB are derived read-indexes). Nothing to rotate. |

Why these are not rotated, deliberately:

- they authenticate only against containers a developer runs on `localhost`;
- the values are published placeholders in template and compose files, so they are
  not secrets that leaked — they are defaults that were never secret;
- no shared, staging, or production system accepts them, so rotating would change
  nothing an attacker could reach.

Rotating reflexively would be worse than leaving them: it would put a second,
real-looking secret into a template file and teach the next reader that the value
matters. What *does* matter is the deployment rule — a non-local Neo4j or MariaDB
is given a real password through the environment or a secret store, never through
a committed file, and the same [secret scanning](#secret-scanning-us-003) that
blocks a committed `.env` blocks it landing in the tree.

This is a decision record, not an exemption: if either value is ever pointed at a
host that is not `localhost`, it becomes a real credential and is rotated and
moved out of the template.

## Secret scanning (US-003)

A guard blocks committing `.env` files or key-like / high-entropy secrets — so a
credential can never re-enter the tree the way the original `.env` did. It is a
self-contained TypeScript scanner (no external binary to install), run two ways:

- **Pre-commit hook** — `.githooks/pre-commit` runs `npm run secret-scan:staged`,
  which scans only the **staged** content (the exact blobs about to be committed).
  A hit aborts the commit.
- **CI** — `.github/workflows/secret-scan.yml` runs `npm run secret-scan` on every
  push / pull request, scanning the **entire tracked tree** and failing the build
  on any finding.

### Setup

Installing the hook is a one-liner, and the `prepare` npm script runs it
automatically after `npm install`:

```sh
git config core.hooksPath .githooks     # done for you by `npm install` (prepare script)
```

### Running it locally

```sh
npm run secret-scan          # scan the whole tracked tree (what CI runs)
npm run secret-scan:staged   # scan only staged changes (what the hook runs)
```

Exit `0` = clean, `1` = secrets found (each finding is printed with the file,
line, rule, and a **masked** excerpt so the report itself never re-leaks the
secret).

### What it detects

- Any real `.env` file by path (`.env`, `.env.production`, …) — templates
  (`.env.example`, `*.sample`, `*.template`) are intentionally allowed.
- Provider-prefixed keys: AWS access-key ids (`AKIA…`), Google API keys
  (`AIza…`), OpenAI/Anthropic `sk-…`, GitHub `ghp_…`, Slack `xox…`, Google OAuth
  `GOCSPX-…`.
- `-----BEGIN … PRIVATE KEY-----` blocks.
- A secret-named variable (`api_key`, `secret`, `token`, `password`, …) assigned a
  **high-entropy** value (≥ 3.5 bits/char, ≥ 20 chars, mixed character classes).
  Placeholders (`process.env.*`, `${…}`, `changeme`, `your-key-here`, empty
  strings) and low-entropy dictionary words are deliberately not flagged, which is
  what keeps the whole current tree passing.

### False positives

Two escape hatches (mirroring gitleaks): append an inline `secret-scan:allow`
comment to a known-safe sample line, or add the path to the allowlist in
`scripts/secret-scan.ts`. In a genuine emergency a commit can bypass the hook with
`git commit --no-verify` (CI still scans the full tree).

The pure core `scanForSecrets(files)` is filesystem/network-free and covered by
`scripts/secret-scan.test.ts` — including a **planted-secret** case that proves the
scanner trips on a real leak while passing on ordinary source.

## End-to-end verification (US-006)

Automated browser coverage guards the core UI flows against regressions (the kind
that unit tests miss because they never mount the real page). The smoke lives in
[`e2e/smoke.spec.ts`](../../e2e/smoke.spec.ts) and runs under Playwright.

### What it covers

Four core flows in headless Chromium against a real production build:

1. **Dashboard shell** — the app boots and the primary navigation mounts (proves
   the React tree renders without a fatal error).
2. **Map** — switching to the "Map" view mounts the Leaflet canvas
   (`.leaflet-container`); tiles are not required, so it passes with no network.
3. **UnifiedExplorer** — the "Explore" section loads a dataset over the real
   client → FastAPI → TSV path and renders its item count.
4. **Graph feature** — `/advanced-tools` (the graph research console) opens, and
   the graph-dependent "Run" trigger is present either live or as the
   `GraphFeatureGate` disabled-with-tooltip affordance. **The shared graph (Neo4j
   + pinakes-engine sidecar) is optional**: the smoke asserts graceful degradation
   rather than requiring a live graph, so it runs the same locally and in CI.

### Running it

The service runs under [uv](https://docs.astral.sh/uv/), so install that first.

```bash
uv sync --all-packages            # once — installs the Python service
npm install                       # once — installs @playwright/test
npx playwright install chromium   # once — downloads the browser
npm run test:e2e                  # builds the client, starts the service, runs the suite
```

Add `--headed` or `--ui` to watch it locally. Config is
[`playwright.config.ts`](../../web/playwright.config.ts): it runs
`npm run build && npm start` (the Python service, serving the built client) on
`E2E_PORT` (default `3055`, separate from the usual `3050` so it won't collide
with a running dev server), reuses an already-running server locally, and spins up
its own in CI.

### In CI

[`.github/workflows/e2e.yml`](../../.github/workflows/e2e.yml) runs on every push/PR:
`npm ci` → install uv → `uv sync --frozen --all-packages` →
`npx playwright install --with-deps chromium` → `npm run test:e2e`
(headless, with retries; the HTML report is uploaded as an artifact on failure).
No external services are provisioned — the graph stays down and the smoke asserts
the degraded affordance.

### Regression found & fixed

Writing the smoke surfaced a pre-existing infinite render loop in
`global-search-dialog.tsx`: an effect listed `typeFilters` in its dependency array
and reset it to a fresh `[]` on the empty-query path, so the new array reference
re-triggered the effect on every run. It fired on mount (the query starts empty),
pegging the main thread and starving the lazy map view's Suspense commit so the
map never rendered. Fixed by bailing out via the functional updater when the value
is already empty (stable reference). This is exactly the class of bug e2e coverage
exists to catch.

## Graph-UI browser verification (US-007)

Four graph-dependent UI features were merged gated only on unit tests. US-007
confirms them in a real browser via [`e2e/graph-ui.spec.ts`](../../e2e/graph-ui.spec.ts),
which exercises each feature in **both** graph-up and graph-down states so the
degraded affordances are proven, not assumed. As with the smoke, **no live Neo4j
or sidecar is required**: the graph-up path is produced by intercepting
`/api/graph/*` and `/api/search` at the Playwright network boundary, and the
graph-down path just lets the real server return its unavailable responses.

### What it verifies

1. **Graph neighborhood view** — the force-directed graph renders
   (`data-testid="network-graph-svg"` on [`shared/NetworkGraph.tsx`](../../web/src/components/visualizations/shared/NetworkGraph.tsx)),
   with the Depth 1/2/3 controls and the provenance (`SOURCED`) badge.
2. **Explorer graph adapter** — the "Shared Culture Graph" dataset loads its item
   count when the graph is up, and shows a prompt "Failed to load" when it is down
   (rather than hanging).
3. **Federated search** — a purple **Graph** source badge + pinakes-engine
   provenance appears when up; local-only hits when down.
4. **`GraphFeatureGate`** — the "Show in graph" button and the research-console
   trigger render **disabled with an offline/unavailable tooltip** when the graph
   is down (the affordance called out in the acceptance criteria).

Result: **11/11 passing** (7 graph-ui + 4 smoke), screenshots under
`test-results/graph-ui/`.

### Fixes surfaced by the verification

- **`/api/graph/overview` slow-fail (~15s):** graph reads waited out the Neo4j
  driver's retry window when the graph was down, so the explorer adapter hung past
  the test timeout. Fixed by fast-failing in the graph read path via a cached
  `isAvailable()` probe (now <1ms). Any graph-backed UI now degrades promptly. The fix
  landed in `server/services/graph-store.ts` `runRead`; that file was deleted in the
  80-cutover and the behaviour lives on in `services/api/src/pinakes/engine/graph.py`.
- **Invisible explorer error on cold deep-link:** on a `?panel=explore&ds=…` mount
  the flex content pane resolved to 0 height, hiding the loading/error states.
  Fixed with a `min-h` floor in
  [`UnifiedExplorer.tsx`](../../web/src/components/explorer/UnifiedExplorer.tsx).

### Running it

```bash
npx playwright test e2e/graph-ui.spec.ts   # both graph-up and graph-down states
```

## Typecheck as a verification gate (US-004 / US-005)

The global `tsc` check is part of the hardening posture: a green typecheck is what
makes "types pass" a literal, enforceable gate rather than a baseline of noise.
US-004 cleared the largest offender (`server/tsv-storage.ts`) and US-005 cleared
the remainder, so **`npm run check` now reports 0 errors** (down from ~145
pre-existing). Treat it as **strict** going forward — a new type error is a
regression to fix, not a baseline to grow. The `verify` gate can rely on it
literally.

> **Corrected 2026-09-03.** A branch note here said these fixes lived on
> `ralph/security-hardening` and that `main` still carried ~145 errors "until this branch
> merges". That branch merged (`2821ffb8`) and the note outlived it, so it read as a live
> warning about `main` long after `main` was green. `bun run check` reports 0 errors on
> `main` today, and `.chief/verify.sh` runs it as a hard gate.

## Story → posture map

Where each hardening story lands against the roadmap's
[Phase-15 → Hardening](./roadmap/prd-pinakes-deep-history-roadmap.md#phase-15-status-so-far) bullet:

| Story | Hardening outcome | Addresses |
| --- | --- | --- |
| US-001 | Gemini key server-side only (proxy) | key exposure / rotation |
| US-002 | Google Translate key server-side only (proxy) | key exposure / rotation |
| US-003 | Secret scanning (pre-commit + CI) blocks re-committing secrets | key exposure |
| US-004 / US-005 | `npm run check` green — strict typecheck gate | clear the 145 `tsc` errors |
| US-006 | Playwright e2e smoke for core flows | browser/e2e verification |
| US-007 | Graph-UI browser verification (up + down states) | browser/e2e verification |
| US-008 | This document | — |

**Out of scope / human-only:** rotating the previously-exposed `.env` secrets and
purging the file from git history are manual operations (the untrack + `.gitignore`
are already done). The purge ran on 2026-08-25; the key itself is a third party's
and is now handled by policy rather than by waiting — see
[Permanently compromised credentials](#permanently-compromised-credentials). Sourcing real fallback assets (audio clips, glTF models) and
building/loading the full pinakes-engine corpus are roadmap §15 (data population)
and §16 (production-verification) work, not security hardening.
