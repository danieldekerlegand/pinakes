# Pinakes on the Koine capability bus (KCB)

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

> **Corrected 2026-09-03.** This document still described the pinakes:65 cutover window, in
> which the bus was served by *both* Express and the Python service. `server/` is gone, so
> every "both implementations" claim, every `server/services/*.ts` pointer and the
> `@modelcontextprotocol/sdk` / `@a2a-js/sdk` attributions have been corrected to the code
> that runs. **Three claims were not merely mis-pathed but are no longer true anywhere in this
> repo**, and are now stated as gaps rather than repointed: the FT-K *preference* ranking
> (`finetune-routing.ts`) was not ported, its fixture-manifest stub for agora's trainer went
> with it, and the registry publish moved from process startup to the first `/api/kcb`
> request. Verified by inspection on 2026-09-03.

`koine/specs/capability-bus.md` §6 names Pinakes **"the authority provider"** on the Koine
control plane: *"Expose `resolve`/`reconcile`/`query` and KGP snapshot/delta as capabilities."*
This document describes the manifest that does it.

**This layer is packaging, not implementation.** Every capability below is a pointer to code
that is already built and merged — the Wikidata OpenRefine reconciler, the csid resolver, the
graph query routes, the canonical-TSV and entity-grounding exporters. Nothing in the
capability-bus surface resolves, reconciles, or queries anything itself; it exists so a peer
project can *discover* those surfaces in KCB terms and dial them directly.

> **Which process serves this (pinakes:65 US-1).** The bus is served by the Python service
> (`services/api/src/pinakes/kcb/`, routed by `routers/{capability_bus,a2a,mcp}.py`) —
> **only** by it. This paragraph used to describe a dual-serving cutover window in which
> three surfaces answered from both backends; the 80-cutover deleted `server/`, so there is
> no second implementation to agree with and no Express 501 to retire to.
> Pinakes's KFT pair now resolves `lugh:agent:finetune` through the KCB registry and
> peer-dials lugh's published MCP endpoint; the registry is discovery-only and no local
> subprocess is spawned. The served document is byte-identical to
> `contracts/capability-manifest.json` with no configured origin and no signing key, which is
> what keeps the self-description honest (`services/api/tests/test_capability_bus.py`). The
> MCP `resolve`/`reconcile`/`query` tools reach the engine **in process**: no sidecar hop for
> the Datalog console, no `pinakes_engine.cli` child process for the acquisition.

## The manifest

| | |
|---|---|
| Source of truth | `contracts/capability-manifest.json` (typed accessors: `contracts/capability-manifest.ts`) |
| Identity | `pinakes:agent:resolver` → `https://id.koine.example/agent/pinakes/resolver` |
| KCB version | 0.2.0 (manifest revision `x_pinakes.manifestVersion` — `0.2.0` when the MCP/A2A fronts + signing landed, `0.3.0` when the specialized KFT `finetune` capability joined, `0.4.0` when the manifest stopped deciding its own dialect/egress and started pointing at `contracts/egress-policy.json`, `0.5.0` when `auth.grants_required` stopped being shape-only and started being enforced, `0.5.1` when the grant's `budget_units` ceiling became a hard admission gate on `finetune`) |
| Served at | `GET /.well-known/kcb-manifest.json`, `GET /api/kcb/manifest` |
| Invocation fronts | `endpoints.mcp` = `/mcp` (MCP tools), `endpoints.a2a` = `/.well-known/agent-card.json` (A2A agent-card), `endpoints.http` = `/api/kcb` (plain HTTP) |

A capability provider is itself a fabric entity (KCB §2), so `pinakes:agent:resolver` is a KINP
agent id and can be grounded and reasoned about like any other node.

### Ports

`produces` — two **knowledge** ports, both `dialect: grounding-only` and scoped to the world
`pinakes:world:consensus-reality` (KINP §5's default world for real-world knowledge). The
dialect is not decided here: `x_pinakes.egressPolicy` points at
[`contracts/egress-policy.json`](../../contracts/egress-policy.json), and
`assertValidCapabilityManifest` reads the tier out of *that* document, so a port cannot be
widened without changing the policy first (see [the participant declaration](#pinakes-as-a-self-describing-participant)):

| Shape | Emitted by |
|---|---|
| `canonical-tsv` | `scripts/export-for-engine.ts` — the typed, csid-keyed node/edge TSV bundle |
| `grounding-pack` | `scripts/export-entity-grounding.ts` — the entity-grounding pack in the KGP §2 envelope ([`docs/explanation/grounding-pack.md`](../explanation/grounding-pack.md)) |

…plus one **entity** port: the canonical csid namespace. Its `types` list is *total* over
`contracts/canonical-schema.json` `nodeTypes` — `assertValidCapabilityManifest` fails if a
canonical node type is added without being published here, because an entity that is not on
the port is an entity nobody on the bus can discover.

`consumes` — grounding-only knowledge from peer producers (media-analysis extraction deltas,
Insimul world facts downshifted for export) and entity references to resolve. Inbound knowledge lands
in the contribution review queue, never as a live write — the KCB §5 merge-review linkage.

### Capabilities

| Capability | Grant | Primary surface | Implemented by (already merged) |
|---|---|---|---|
| `resolve` | `invoke:resolve` | `GET /api/graph/resolve` | `services/api/src/pinakes/search/graph_resolver.py` |
| `reconcile` | `invoke:reconcile` | `POST /api/scraping/engine` | `engine/src/pinakes_engine/schema/reconcile.py` |
| `query` | `invoke:query` | `POST /api/graph/datalog` | `services/api/src/pinakes/routers/graph.py`, `services/api/src/pinakes/engine/graph.py` |
| `fetch` | `invoke:fetch` | `GET /api/kcb/fetch` | `services/api/src/pinakes/kcb/fetch.py` — bounded pages over the published KGP snapshot |
| `subscribe` | `invoke:subscribe` | `GET /api/kcb/subscribe` or MCP `subscribe` (`POST /mcp`) | `services/api/src/pinakes/kcb/fetch.py` — bounded KGP §6 deltas keyed by basis pack id |
| `finetune` | `invoke:finetune` | MCP tools `finetune` / `finetune_subscribe` (`POST /mcp`) | `lugh:agent:finetune` — resolved through the KCB registry and peer-dialed from `services/api/src/pinakes/kcb/mcp.py` |

Each capability carries an `x_surfaces` array — every built route behind it, first entry
primary. `GET /api/kcb/capabilities` returns that directory in invocation-ready form.

### `finetune` — the specialized, local-only KFT provider

`koine/specs/fine-tuning.md` (KFT) is deliberately **multi-provider** (§9, FT-K): agora hosts
the *general* trainer and lugh publishes the narrow local-only provider. Pinakes keeps a
thin MCP forwarding surface for callers already connected to its bus: it resolves
`lugh:agent:finetune` through the KCB registry and peer-dials lugh's published endpoint.
The provider manifest is authoritative for admission and training; this manifest keeps the
routing signal and exposes graded refusal reports. Both accept `text-generation`, so the
manifest carries the tiebreak signal explicitly, in `x_specialization`:

| Field | Value | Why |
|---|---|---|
| `provider_class` | `specialized` | KCB §3 prefers the more specialized matching provider (FT-K). |
| `modality` / `methods` | `text-generation` / `sft`, `lora`, `qlora` | Exactly what `lugh:agent:finetune` admits — advertising wider would route jobs here that admission then refuses. |
| `egress` | `local-only` | The SLM corpora are `synthetic`/`proprietary`/`personal` tier, so the §4.2 gate resolves local-only and a cross-boundary `compute.class` is **refused with a report** before any compute. |
| `domains` | `slm-rule-authoring`, `neurosymbolic` | What the provider is specialized *for* — the routing signal. |
| `general_provider` | `agora:agent:trainer` | Where a non-matching job belongs. |

Ports span three planes (KFT §2): a KINP `model` entity in (`base-model`) plus a
`grounding-only` knowledge training-set port; a KINP `model` entity out
(`finetuned-model`) plus the **only media port Pinakes publishes** — the KMI weight/export
assets (`application/vnd.koine.model+safetensors`, `…+gguf`, KFT §5.3). `cost` is metered in
`gpu-seconds` so a caller can gate spend *before* invoking (KFT §7).

`model` is a KINP entity type from koine's `registry/entity-types.tsv`, **not** a canonical
csid node type, so it is allowlisted in `KINP_ENTITY_TYPES` rather than resolved through
`canonical-schema.json`. `assertValidCapabilityManifest` enforces every row of that table plus
the port shape — the advertisement cannot drift from the ports lugh implements without failing
the gate. (What it can no longer prove in-repo is the *runner's* side: lugh is a separate repo,
so the argv/exit-code contract is gated in lugh's suite and, here, only where a checkout exists.)

**The surface is a wrapper, like every other one here.** `services/api/src/pinakes/kcb/mcp.py`
looks up `lugh:agent:finetune`, takes the absolute `endpoints.mcp` address from that
published manifest, and sends a stateless MCP `tools/call` directly to lugh. It never sends
messages through the registry and contains no training logic. A refusal from lugh, or an
explicit job outside the local-only envelope, remains a machine-readable KFT report and
names `agora:agent:trainer` for the general-provider route.

`finetune` and `finetune_subscribe` are KFT §6's async pair: `invoke` returns a run handle
immediately, `subscribe` streams the telemetry to the terminal event (which carries the minted
model entity id and its weight asset ids). Events are addressed by
`eventId` = `<job>#<kind>:<step>` and are idempotent under redelivery, so a reconnecting
consumer may replay from any index.

| Env var | Default | Meaning |
|---|---|---|
| `KCB_REGISTRY_URL` | unset | Discovery registry used to resolve `lugh:agent:finetune`; unset means the peer cannot be resolved. |
| `KCB_REGISTRY_TIMEOUT_MS` | `5000` | Timeout for registry lookup and publication. |

An absent or unreachable registry is a discovery failure, not a message-proxy fallback. The
MCP result is an actionable unavailable error, while a reachable lugh provider's admission
refusal is returned as a graded KFT report.

### Multi-provider routing (KFT §8/§9, FT-K)

Fine-tuning is deliberately **not single-home**. FT-K states the tiebreak the discovery
registry applies when more than one provider matches a job: prefer the more **specialized**
matching provider, then lower `cost` (KCB §3); a job MAY name a target provider explicitly;
an unbroken tie is **surfaced to the caller**, not resolved silently.

That registry is agora's, not ours. The **provider side** of the contract was
`server/services/finetune-routing.ts`, which kept two things apart that are easy to conflate.
The cutover carried **one of the two** across:

- **Admissibility — ported.** Would this provider refuse the job at the door?
  `_job_envelope` in `services/api/src/pinakes/kcb/mcp.py` rejects only explicit values
  outside lugh's published specialization, with codes `unsupported-modality`,
  `unsupported-method`, `unsupported-dataset-kind` and `cross-boundary-compute`, so a refusal
  at routing reads the same as a refusal at admission. Graded in
  `services/api/tests/test_mcp.py`.
- **Preference — NOT ported, and not enforced anywhere today.** Of the providers that *would*
  accept, which should the registry pick? A narrow provider with no matching signal should
  rank `fallback`: it would run the job, but the general trainer should get it. That ranking
  had a pure, executable reading on the Express side and has none here — the manifest still
  carries `x_specialization.general_provider`, and a refusal still names
  `agora:agent:trainer`, but nothing in this repo proves the advertisement carries enough
  signal to be routed to correctly, nor goes red if the manifest widens past lugh's gate.

**Where the signal comes from.** `finetune-job.schema.json` (KFT 0.3.0) is
`additionalProperties: false` and has no `domain` or `provider` field, so a job states its
specialization through its *data*: the dataset's `header.datasetKind` (koine's
`dataset-jsonl-header` — `rule-sft`, `lore-qa`, …), which `DATASET_KIND_DOMAINS` maps onto the
`x_specialization.domains` vocabulary (`FINETUNE_DATASET_DOMAINS` in `kcb/mcp.py`; the
Express name was `DATASET_KIND_DOMAINS`). FT-K's explicit target likewise has no home in the
schema, so it rides **out of band** on the invoke envelope rather than being smuggled in as an
unknown key (which admission would reject). Both are worth proposing upstream as KFT §3
additions.

#### The sibling providers — recorded here, built elsewhere

Per the koine program map (`koine/tasks/chief/README.md`, Tranche D), ratifying KFT handed
three runtime tasklists to three repos. **Only the Pinakes one is built here**; the other two
are named so a reader of this document knows what is deliberately missing rather than lost:

| Tasklist | Repo | Role | Status here |
|---|---|---|---|
| `90-finetune-trainer` | **agora** | The **general** `finetune` provider — engine ladder LLaMA-Factory / Unsloth / Axolotl / diffusers, SkyPilot placement under the §4.2 egress gate, **cloud-capable**. | Not built here. Named on our manifest as `x_specialization.general_provider` and in every refusal report. (The Express fixture manifest that stood in for it, `server/services/finetune-routing.test.ts`, went with the cutover and was not ported.) |
| `90-finetune-provider` | **pinakes** | This provider — the TRL+PEFT SLM path, **local-only** by data tier. | Fronted by this repo; the trainer itself lives in **lugh** (private) and is destined to become `lugh:agent:finetune`. |
| `90-finetune-client` | **orchestrator** | The KCB **client** that replaces `Runner::Stub` — discover → invoke → **subscribe** to the real §6 telemetry (deleting its fabricated loss curve), un-404 export (§5.3) and the registry (§8), and issue `invoke:finetune` grants (§7). | Not built here. It is the caller of the surface described above; Pinakes serves it, does not implement it. |

The two legs are **complements, not competitors**: agora's trainer can burst to rented GPU,
Pinakes's cannot and refuses to try (§4.2). A job over `synthetic`/`proprietary`/`personal`
data routes here and never leaves the tier; a generic or multimodal job routes there.

### Invocation fronts — MCP and A2A

KCB §4 names two ways to *invoke* a capability beyond plain HTTP, and Pinakes stands up both
as thin wrappers over the same `x_surfaces`:

| Front | Endpoint | Built by | What it exposes |
|---|---|---|---|
| **MCP** | `endpoints.mcp` = `/mcp` | `services/api/src/pinakes/routers/mcp.py` over `pinakes/kcb/mcp.py` — hand-rolled JSON-RPC, **no MCP SDK**: the transport is stateless streamable HTTP with JSON responses, which is a small enough surface that a dependency bought nothing | Every capability as an MCP tool (`resolve`/`reconcile`/`query`, plus `finetune`/`finetune_subscribe`); `list_tools` = KCB describe, `CallTool` forwards to the built surface, a down backend degrades to an MCP tool error. |
| **A2A** | `endpoints.a2a` = `/.well-known/agent-card.json` | `services/api/src/pinakes/routers/a2a.py` over `pinakes/kcb/agent_card.py` — likewise no SDK; the card is a built dict | An A2A AgentCard advertising every capability as a skill (tags carry the `x_specialization` signal, so an FT-K tiebreak is readable from the card alone); the whole KCB §2 manifest rides as a `https://w3id.org/koine/kcb/manifest/0.3` AgentCard extension, so a crawler pulling only the card recovers the manifest and the MCP tools url. |

Both are authored as **server-relative paths** (validated: a non-null `endpoints.mcp`/`.a2a`
must lead with `/`) and are absolutized against the serving/publishing origin exactly like
`http`/`manifest`, so a registry entry lists dialable URLs for every front. Either may be
`null` until stood up.

## Signing (KCB §5)

The served and published manifest is **signed** so a consumer can attribute its provenance
(KCB §5 / KINP §7 `prov.agent`). Ed25519 lives in `services/api/src/pinakes/kcb/signing.py`;
the `signature` field slot + the canonical serializer stay in `contracts/`, mirroring
`contracts/kgp.ts`'s hasher injection. (The Express home was `server/services/manifest-signing.ts`,
kept out of client-safe `contracts/` because it needed `node:crypto` — the same separation now
falls out of the service being Python at all.)

- The signature is Ed25519 over the canonical serialization of the manifest **with the
  `signature` field excluded** (`{key_id, alg}` only), so the signed bytes bind the key id and
  algorithm yet the signature never signs its own value. `verifyManifestSignature(manifest,
  publicKey)` re-derives the same bytes and returns `false` (never throws) on any tamper.
- **Optional-env degrade** (same shape as `GEONAMES_USERNAME` / `KCB_REGISTRY_URL`): with no
  key configured the manifest is served unsigned (`signing.key_id: null`) and nothing throws —
  KCB §5 signing is a SHOULD, not a MUST. `GET /api/kcb/status` reports `signed: true` once a
  key is configured.

| Env var | Default | Meaning |
|---|---|---|
| `PINAKES_SIGNING_PRIVATE_KEY` | unset | PEM (or base64-DER PKCS8) Ed25519 private key. Unset ⇒ served unsigned. |
| `PINAKES_SIGNING_KEY_ID` | derived | `signing.key_id` to publish. Unset ⇒ derived from the public-key fingerprint (`ed25519:<hash>`) so a configured key always has a stable, non-empty id. |

## Grant enforcement (KCB §5)

`auth.grants_required` used to fix the grant **shape** and stop there. It is now **enforced**:
`services/api/src/pinakes/kcb/grants.py` is Pinakes's relying-party half of §5, beside agora's
`apr_grant.erl` (its provider router) and `agora_trainer.grant` (its trainer).

**Issuance is emphatically not ours.** The issuer is agora's `grants/` service — the reference
runtime for what §5 leaves to *"the control-plane host's infra"* — and the split it states is the
one implemented here: *"nothing here enforces anything, and nothing there mints anything."* Nothing
in this repo mints, rotates or attenuates a grant.

| | |
|---|---|
| Presented on | `X-Koine-Grant` (a `<verb>:<scope>` token, or the whole issued grant as JSON) |
| …or, on MCP | the per-call `_meta["koine/grant"]` — KCB §4.1: *"a capability grant (§5) … travel[s] per call, which is exactly what per-request `_meta` is for"* |
| Gated surfaces | the **invocation** verbs: `GET /api/kcb/{fetch,subscribe}` and every `tools/call` on `/mcp` |
| Open surfaces | the **describe** verbs: the manifest (both fronts), `/api/kcb/capabilities`, `/api/kcb/status` — §3 discovery is a crawl of unauthenticated reads, and a manifest a peer must already hold a grant to read is one nobody can discover |
| Required scope | the invoked capability's own `x_grant`, read off the manifest (never restated), which `assertValidCapabilityManifest` already pins to `auth.grants_required` |

The four questions asked of every presented grant are the ones the issuer's `verify.ts` fixes —
is this a grant at all, was it signed by a key this issuer published, does the signature cover
*these* claims, is it still inside its lifetime — and the refusal is **graded the issuer's way**, so
an operator reading two services' logs reads one vocabulary:

| Refusal | Status |
|---|---|
| no grant presented | `403` |
| not a grant: unknown verb, malformed ceiling, no signature, unreadable `expires_at` | `422` |
| signed by a key that is not published, or one whose overlap ended | `403` |
| signature does not cover these claims | `403` |
| past `expires_at` | `403` |
| a grant that does not cover this capability | `403` |

**Rotation is honoured by polling, not by coordination.** A grant is a bearer credential already in
somebody else's hands when the key under it changes, so the issuer publishes the outgoing key with
the instant it stops verifying (`not_after`) for a declared overlap window. Pinakes polls
`GET <issuer>/keys`, holds the answer for a short TTL, and verifies **locally** — asymmetric signing
exists precisely so nothing dials the issuer per invocation. A poll that fails keeps verifying
against the last published set rather than refusing every in-flight grant over a transient outage;
each key still ages out on its own `not_after`.

**Optional-env degrade, then fail closed.** Enforcement is active exactly when an issuer key source
is configured; with neither variable set the bus serves as it did before, and `GET /api/kcb/status`
reports which state the process is in under `grants` (`enforced`, `issuer`, `keyIds`). Once
configured, every refusal is a refusal — including an unreachable issuer.

| Env var | Default | Meaning |
|---|---|---|
| `KCB_GRANT_ISSUER_URL` | unset | The grant issuer's base URL; its key set is polled from `<base>/keys`. |
| `KCB_GRANT_ISSUER_KEYS` | unset | That key set inline — exactly the JSON `GET /keys` serves. For an air-gapped deployment, and the seam the suite mints against. |
| `KCB_GRANT_ISSUER_TIMEOUT_MS` | `5000` | Key-poll timeout. |
| `KCB_GRANT_ISSUER_KEYS_TTL_MS` | `60000` | How long a polled key set is held before re-polling. Keep it well inside the issuer's rotation overlap. |

### The `budget_units` ceiling (KFT §7)

A verified grant carries a **spend ceiling**, and `services/api/src/pinakes/kcb/budget.py` is what
spends it: `finetune` admission checks the job's projected cost against `budget_units` **before the
`lugh:agent:finetune` peer is dialed** — KFT §7's *"a run whose projected `cost` exceeds the ceiling
is rejected before it starts"*, where "before it starts" means before the job leaves this process.
`cost.meter`/`est_units` no longer merely publish the figure a caller gates on.

| | |
|---|---|
| Estimate | `ceil(rows × epochs × 0.5)` `gpu-seconds` — `rows` summed off the inline `dataset.header[].recordCount` (FT-P), `epochs` from `hyperparams.epochs` (absent ⇒ one pass) |
| Why not `cost.est_units` | §7 (FT-E): the manifest's static figure *"cannot gate a variable-size job whose data is `fetch`ed lazily"*, so the estimate is resolved per job |
| Unresolvable cardinality | A KGP-pack job declares no rows — a pack id is a reference, and inventing a count is the fabrication FT-P replaces. The published `cost.est_units` gates instead, marked `basis: published-est-units`; never *unbounded* |
| Unreadable `recordCount` | Refused `malformed-job`, never defaulted to zero — an estimate nobody can enforce reads exactly like one that fits |
| No ceiling on the grant | Unbounded, and only an absent ceiling is |
| Refusal | The §8.1 graded `over-budget` report, carrying the ceiling and the `{units, rows, epochs, rate, basis}` the estimate was built from, so a caller can repair rather than re-guess |
| `route_to[]` | **Absent.** A ceiling belongs to the grant, not to the provider: the repair is a grant that covers the run, or a smaller run. §8.1 — *"an empty route is a truthful answer and a wrong one is worse than none"*, and a cloud trainer would breach the §4.2 `local-only` gate this provider exists to hold |

The `0.5` rate is a **declared planning constant, not a measurement**, and it is the same one
lugh's own admission publishes — the run is finally settled against lugh's estimate, which
re-checks `recordCount` when it fetches the file (§7, FT-P). Two relying parties reading one rate
is what keeps a job admitted here from being refused there for arithmetic rather than for policy.
`finetune_subscribe` is not gated on the ceiling: watching a run spends no `gpu-seconds`.

## The registry is a cache, never a dependency

KCB §3 makes the discovery registry an index over the providers' own surfaces
(*"a provider's manifest is authoritative; the registry just makes it findable"*), and
ADR-0001 makes it route-by-lookup rather than proxy — peers connect **directly** to Pinakes
once they hold its address. Pinakes implements that literally:

- `services/api/src/pinakes/kcb/registry.py` pushes the manifest to `KCB_REGISTRY_URL` once,
  **best-effort**. It never throws; an absent, unreachable, or rejecting registry resolves to
  `registered: false` with the reason. **The *when* changed in the port and the old text was
  wrong about it**: Express fired the publish at route-registration time, but an `APIRouter`
  has no startup hook, so `ensure_published()` fires it on the **first `/api/kcb` request**
  instead. A process that is never asked for its capabilities never announces them.
- Registration never gates serving. The manifest and the capability directory answer whether
  or not the push succeeded, and the capabilities are invoked at their own endpoints either
  way. `GET /api/kcb/status` reports the registration outcome alongside
  `servingDirectly: true`.

So the failure mode of a registry outage is "discovery falls back from *ask the registry* to
*read the provider*", not "Pinakes is off the bus".

### Configuration

| Env var | Default | Meaning |
|---|---|---|
| `KCB_REGISTRY_URL` | unset | Discovery registry base. Unset ⇒ no push at all (serving is unaffected). |
| `KCB_REGISTRY_TIMEOUT_MS` | `5000` | Publish timeout. |
| `PINAKES_PUBLIC_ORIGIN` | unset | Origin peers dial back on. Unset ⇒ the manifest is absolutized against the requesting origin. |

Endpoints and surfaces are absolutized against that origin when the manifest is served or
published, so a registry entry is directly dialable; a same-origin client asking for the
as-authored document gets server-relative paths.

## Pinakes as a self-describing participant

Koine has no central config store: a participant publishes everything a peer needs in order to
trust and dial it **from its own repository and its own endpoints**
(`koine/docs/reference/self-describing-participant.md`, ADR-0007). The manifest above is one of the four
facets that convention names — capability. The other three (identity, egress, translation), the
source document that ties them together, and the proof that Pinakes needs only koine + agora to
participate are in **[`docs/reference/self-describing-participant.md`](self-describing-participant.md)**;
the facet table lives there rather than being restated here.

What the manifest owes that document: `contracts/participant.json` is a **source** document —
pointers and references only, never a manifest payload — and it exists so the served surface can
be *derived from and checked against* a declared intent instead of hand-maintained. That is what
`assertParticipantManifestAgreement` does: the participant id, the namespace and its kinds, the
manifest and egress-policy pointers, the served MCP/A2A endpoints and every published port's
dialect must agree with the manifest and the policy, or the suite goes red.

## Not yet built

Nothing on this surface is outstanding as of 2026-09-11.

> **Corrected 2026-09-11.** This section listed the **KGP `subscribe` verb** as unbuilt —
> "knowledge ports expose `subscribe` alongside `fetch`; the grounding-pack subscriber reads the
> published KGP §6 delta artifact and validates its basis pack id". It shipped in
> `110-kgp-subscribe-fetch-verbs` (merged `1a354ebd`; US-1 `fetch`, US-2 `subscribe`) and is served
> today at `GET /api/kcb/subscribe` and as the MCP `subscribe` tool, over `subscribe_delta` in
> `services/api/src/pinakes/kcb/fetch.py`. The capability table above has recorded exactly that
> since the same tasklist landed, so this document asserted both things at once; the table was
> right. `subscribe` remains distinct from `finetune_subscribe`, which streams KFT §6 telemetry.
