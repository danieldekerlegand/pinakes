"""The MCP server behind ``/mcp`` — KCB §4's tool-call invocation front.

Ported off `server/routes/mcp.ts`. KCB §4 names an MCP tool call as one of the
two ways to invoke a capability (the other is the A2A message the agent-card
advertises), and this exposes the manifest's capabilities as tools.

**Every tool forwards to an already-built surface:**

* ``resolve``   → :mod:`pinakes.search.graph_resolver` (the lexicon alias table)
* ``reconcile`` → :mod:`pinakes.acquire` over :mod:`pinakes.engine.acquisition`
* ``query``     → :mod:`pinakes.engine.datalog`
* ``finetune``  → the published ``lugh:agent:finetune`` peer over MCP

The first three are in-process imports. Fine-tuning is deliberately different:
the registry resolves lugh's address, then this service dials lugh directly. The
registry is never a message proxy and this service never spawns a trainer.

**The transport is stateless**, as it was on Express (`sessionIdGenerator:
undefined`, `enableJsonResponse: true`): every POST is answered from scratch, so
there is no session state to leak between callers and GET/DELETE — the SSE stream
and its teardown — are a JSON-RPC "method not allowed".

**Graceful degradation mirrors `/api/graph/*`.** An unavailable backend becomes a
tool *error result* (``isError: true``), never a raise: the same shape the HTTP
503 gives, so a client that already tolerates a degraded graph tolerates this.

Two divergences from the Express tool set, both deliberate:

* **`reconcile` runs the acquisition rather than handing back a job id.** Express
  minted a `jobStore` job and streamed progress through `GET /api/scraping-jobs`,
  a surface this backend does not serve yet — see :mod:`pinakes.acquire.job`.
* **`finetune` / `finetune_subscribe` are peer-routed, not in-process.** The
  handler resolves `lugh:agent:finetune` through the KCB registry and sends a
  stateless MCP call to the absolute endpoint in lugh's published manifest.
  A job outside lugh's specialization is refused before dialing and carries the
  KFT report plus agora's general-trainer identity, and so is one whose §7
  admission-time estimate is over the presented grant's `budget_units` ceiling
  (:mod:`pinakes.kcb.budget`).
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from typing import Any, Protocol

from pinakes.acquire import ACQUISITION_CATALOG, resolve_acquisition_category
from pinakes.acquire import job as acquire_job
from pinakes.engine import datalog
from pinakes.engine.errors import EngineError, EngineFailure, EngineUnavailable
from pinakes.kcb import budget, grants, registry
from pinakes.kcb.fetch import fetch_slice, subscribe_delta
from pinakes.kcb.manifest import capability, capability_manifest
from pinakes.paths import lexicons_dir
from pinakes.search.graph_resolver import EntityRef, graph_resolver

logger = logging.getLogger("pinakes.kcb.mcp")

#: Where the MCP server is mounted (mirrors `endpoints.mcp` in the manifest).
MCP_ROUTE_PATH = "/mcp"

#: The protocol revision this server implements, and the ones it will echo back
#: to a client that asks for an older revision. Kept in step with the JS SDK's
#: `SUPPORTED_PROTOCOL_VERSIONS`, which is what the Express front negotiated.
LATEST_PROTOCOL_VERSION = "2025-11-25"
SUPPORTED_PROTOCOL_VERSIONS: tuple[str, ...] = (
    LATEST_PROTOCOL_VERSION,
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
    "2024-10-07",
)

#: JSON-RPC error codes this server emits.
METHOD_NOT_FOUND = -32601
INVALID_REQUEST = -32600
INTERNAL_ERROR = -32603
#: The code the Express front answered GET/DELETE with (an SDK "server error").
METHOD_NOT_ALLOWED = -32000


# ── Tool declarations ────────────────────────────────────────────────────────
#
# `inputSchema` is spelled the way the TypeScript's zod shapes compiled: draft-07,
# `additionalProperties: false`, an optional argument simply absent from
# `required`. Descriptions are the same strings, so the two fronts advertise the
# same tools during the cutover.

_STRING = "string"
_NUMBER = "number"


def _schema(
    properties: dict[str, dict[str, Any]], required: list[str]
) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": False,
        "$schema": "http://json-schema.org/draft-07/schema#",
    }


#: `(name, fallback description, input schema)` per tool. The description is read
#: off the manifest when the capability declares one, so the tools can never
#: drift from `contracts/capability-manifest.json`; the fallback covers a tool
#: with no capability entry (`finetune_subscribe` is the stream verb of one).
TOOL_SPECS: tuple[tuple[str, str, dict[str, Any]], ...] = (
    (
        "resolve",
        "Resolve an entity reference to its canonical csid.",
        _schema(
            {
                "type": {
                    "type": _STRING,
                    "description": 'Canonical node type, e.g. "language" or "culture".',
                },
                "id": {
                    "type": _STRING,
                    "description": "pinakes local id (the strong signal).",
                },
                "name": {
                    "type": _STRING,
                    "description": "Display name, for the fuzzy fallback.",
                },
                "region": {
                    "type": _STRING,
                    "description": "Region to disambiguate fuzzy candidates.",
                },
            },
            ["type"],
        ),
    ),
    (
        "reconcile",
        "Reconcile a name-anchored row against Wikidata and re-mint its csid.",
        _schema(
            {
                "domain": {
                    "type": _STRING,
                    "description": (
                        "Acquisition domain, e.g. one of the pinakes-engine "
                        "categories."
                    ),
                },
                "limit": {
                    "type": _NUMBER,
                    "description": "Max records to acquire.",
                },
            },
            ["domain"],
        ),
    ),
    (
        "query",
        "Query the canonical graph corpus via read-only Datalog.",
        _schema(
            {
                "goal": {
                    "type": _STRING,
                    "description": "An ad-hoc Datalog `main/0` goal.",
                },
                "example": {
                    "type": _STRING,
                    "description": "A shipped example slug to run.",
                },
            },
            [],
        ),
    ),
    (
        "fetch",
        "Fetch a bounded knowledge slice from the KGP grounding-pack port.",
        _schema(
            {
                "port": {
                    "type": _STRING,
                    "description": 'Knowledge port, currently "grounding-pack".',
                },
                "limit": {
                    "type": _NUMBER,
                    "description": "Maximum number of entities in the page (1–1000).",
                },
                "cursor": {
                    "type": _NUMBER,
                    "description": (
                        "Opaque numeric cursor returned by the previous page."
                    ),
                },
                "domains": {
                    "type": _STRING,
                    "description": "Optional comma-separated entity types to include.",
                },
                "licenseClasses": {
                    "type": _STRING,
                    "description": "Optional comma-separated SPDX license families.",
                },
            },
            ["port"],
        ),
    ),
    (
        "subscribe",
        "Subscribe to KGP §6 grounding-pack deltas from a knowledge port.",
        _schema(
            {
                "port": {
                    "type": _STRING,
                    "description": 'Knowledge port, currently "grounding-pack".',
                },
                "basis": {
                    "type": _STRING,
                    "description": "The pack_id the delta applies against.",
                },
                "limit": {
                    "type": _NUMBER,
                    "description": (
                        "Maximum number of changed entities in the page (1–1000)."
                    ),
                },
                "cursor": {
                    "type": _NUMBER,
                    "description": (
                        "Opaque numeric cursor returned by the previous page."
                    ),
                },
                "domains": {
                    "type": _STRING,
                    "description": "Optional comma-separated entity types to include.",
                },
                "licenseClasses": {
                    "type": _STRING,
                    "description": "Optional comma-separated SPDX license families.",
                },
            },
            ["port"],
        ),
    ),
    (
        "finetune",
        (
            "Fine-tune a small language model on Pinakes's neurosymbolic corpora "
            "(KFT specialized provider)."
        ),
        _schema(
            {
                "job": {
                    "type": "object",
                    "additionalProperties": True,
                    "description": (
                        "The KFT finetune-job manifest "
                        "(koine/schemas/finetune-job.schema.json). Admitted by "
                        "lugh:agent:finetune; a job outside this provider's "
                        "specialization, or one naming cross-boundary compute, is "
                        "refused with a report."
                    ),
                },
                "stub": {
                    "type": "boolean",
                    "description": (
                        "Run against the injectable stub model — the whole "
                        "pipeline, no training stack, no GPU. Scores from a stub "
                        "run describe wiring, not a model."
                    ),
                },
            },
            ["job"],
        ),
    ),
    (
        "finetune_subscribe",
        (
            "Stream one finetune run's KFT §6 training-telemetry (loss/adherence "
            "curve) to its terminal event, which carries the minted model entity "
            "id and its KMI weight asset ids."
        ),
        _schema(
            {
                "runId": {
                    "type": _STRING,
                    "description": "The handle `finetune` returned.",
                },
                "fromIndex": {
                    "type": _NUMBER,
                    "description": (
                        "Resume point in the stream; events are replayable "
                        "(dedup on `eventId`)."
                    ),
                },
                "wait": {
                    "type": "boolean",
                    "description": (
                        "Await the terminal event (default true); false returns "
                        "what is buffered now."
                    ),
                },
            },
            ["runId"],
        ),
    ),
)


def tool_definitions() -> list[dict[str, Any]]:
    """The ``tools/list`` payload, descriptions taken from the manifest."""
    manifest = capability_manifest()
    tools: list[dict[str, Any]] = []
    for name, fallback, schema in TOOL_SPECS:
        entry = capability(name, manifest)
        tools.append(
            {
                "name": name,
                "description": entry["description"] if entry else fallback,
                "inputSchema": schema,
            }
        )
    return tools


# ── Tool handlers ────────────────────────────────────────────────────────────


#: What an invoke of the KFT pair reports on this backend. Actionable, in the
#: shape the provider's own optional-env degrade uses: it names *where* the
#: capability runs rather than pretending it does not exist.
LUGH_PROVIDER = registry.LUGH_FINETUNE_IDENTITY
GENERAL_TRAINER = "agora:agent:trainer"
FINETUNE_METHODS = frozenset({"sft", "lora", "qlora"})
FINETUNE_DATASET_DOMAINS = {
    "rule-sft": "slm-rule-authoring",
    "lore-qa": "neurosymbolic",
}


class FinetuneRefused(EngineFailure):
    """A KFT admission refusal, preserved as a graded MCP error result."""

    def __init__(self, report: dict[str, Any]) -> None:
        self.report = report
        super().__init__(str(report.get("message", "finetune job refused")))


def _refusal(code: str, message: str) -> FinetuneRefused:
    return FinetuneRefused(
        {
            "rejected": True,
            "code": code,
            "message": f"{message} Route a general job to {GENERAL_TRAINER}.",
            "provider": LUGH_PROVIDER,
            "general_provider": GENERAL_TRAINER,
        }
    )


def _job_envelope(job: Any) -> None:
    """Reject only explicit values outside lugh's published specialization."""
    if not isinstance(job, dict):
        raise _refusal("malformed-job", "the KFT job must be an object")

    modality = job.get("modality")
    if modality is not None and modality != "text-generation":
        raise _refusal(
            "unsupported-modality",
            f"lugh admits text-generation, not {modality!r}",
        )

    method = job.get("method")
    if method is not None and method not in FINETUNE_METHODS:
        raise _refusal(
            "unsupported-method",
            f"lugh admits {sorted(FINETUNE_METHODS)}, not {method!r}",
        )

    dataset = job.get("dataset")
    if isinstance(dataset, dict):
        header = dataset.get("header")
        if isinstance(header, dict):
            dataset_kind = header.get("datasetKind")
            if (
                dataset_kind is not None
                and dataset_kind not in FINETUNE_DATASET_DOMAINS
            ):
                raise _refusal(
                    "unsupported-dataset-kind",
                    f"lugh does not specialize in dataset kind {dataset_kind!r}",
                )

    compute = job.get("compute")
    if isinstance(compute, dict):
        compute_class = compute.get("class")
        if isinstance(compute_class, str) and not compute_class.startswith("local-"):
            raise _refusal(
                "cross-boundary-compute",
                f"lugh is local-only and cannot run compute class {compute_class!r}",
            )


def _budget_envelope(job: Any, grant: grants.Grant | None) -> None:
    """KFT §7: refuse a run whose admission-time estimate is over the ceiling.

    The grant carries the ceiling (:mod:`pinakes.kcb.grants` verified it); the
    estimate is per job, resolved from the cardinality the job declares
    (:mod:`pinakes.kcb.budget`). Asked *before* lugh is dialed, because §7 says a
    run over the ceiling is "rejected before it starts". Inert when the bus is
    unenforced or the grant states no ceiling — an absent ceiling is unbounded.
    """
    report = budget.ceiling_refusal(job, grant)
    if report is not None:
        raise FinetuneRefused(report)


def _provider_result(payload: Any) -> Any:
    """Unwrap a peer's stateless MCP JSON-RPC response."""
    if not isinstance(payload, dict):
        raise EngineFailure("lugh:agent:finetune returned a non-object response")
    if isinstance(payload.get("error"), dict):
        error = payload["error"]
        raise EngineFailure(str(error.get("message", "peer JSON-RPC error")))

    result = payload.get("result", payload)
    if not isinstance(result, dict):
        raise EngineFailure("lugh:agent:finetune returned an invalid MCP result")
    content = result.get("content")
    if not isinstance(content, list):
        return result
    text = next(
        (
            item.get("text")
            for item in content
            if isinstance(item, dict) and item.get("type") == "text"
        ),
        None,
    )
    if not isinstance(text, str):
        return result
    try:
        decoded: Any = json.loads(text)
    except json.JSONDecodeError:
        decoded = {"text": text}
    if result.get("isError"):
        if isinstance(decoded, dict) and isinstance(decoded.get("report"), dict):
            report = decoded["report"]
            if report.get("rejected"):
                message = str(
                    report.get("message", decoded.get("detail", "finetune refused"))
                )
                if GENERAL_TRAINER not in message:
                    report = {
                        **report,
                        "message": (
                            f"{message} Route a general job to {GENERAL_TRAINER}."
                        ),
                    }
                raise FinetuneRefused(report)
        raise EngineFailure(
            str(decoded.get("detail", decoded))
            if isinstance(decoded, dict)
            else str(decoded)
        )
    return decoded


def _call_lugh(tool: str, arguments: dict[str, Any]) -> Any:
    """Resolve lugh through KCB, then dial its MCP endpoint directly."""
    try:
        manifest = registry.resolve_provider(LUGH_PROVIDER)
        endpoint = registry.dialable_endpoint(manifest)
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(
                {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {"name": tool, "arguments": arguments},
                }
            ).encode("utf-8"),
            headers={"accept": "application/json", "content-type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(  # noqa: S310 - endpoint is published by the peer
            request, timeout=registry.DEFAULT_REGISTRY_TIMEOUT_S
        ) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except registry.ProviderLookupError as exc:
        raise EngineUnavailable(str(exc)) from exc
    except (
        urllib.error.HTTPError,
        urllib.error.URLError,
        TimeoutError,
        OSError,
        ValueError,
    ) as exc:
        raise EngineUnavailable(f"{LUGH_PROVIDER} peer invoke failed: {exc}") from exc
    return _provider_result(payload)


class ToolHandlers(Protocol):
    """The capability handlers a tool call forwards to.

    A Protocol rather than a concrete class for the same reason the TypeScript
    took an options bag: the whole MCP path is then exercisable with fakes, with
    no corpus, no Neo4j and no network.
    """

    def resolve(self, args: dict[str, Any]) -> Any: ...
    def reconcile(self, args: dict[str, Any]) -> Any: ...
    def query(self, args: dict[str, Any]) -> Any: ...
    def fetch(self, args: dict[str, Any]) -> Any: ...
    def subscribe(self, args: dict[str, Any]) -> Any: ...
    def finetune(self, args: dict[str, Any]) -> Any: ...
    def finetune_subscribe(self, args: dict[str, Any]) -> Any: ...


def _text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _csv(value: Any) -> list[str] | None:
    if not isinstance(value, str) or not value.strip():
        return None
    return [part.strip() for part in value.split(",") if part.strip()]


class LiveToolHandlers:
    """The handlers used when the caller injects none — the built surfaces."""

    def resolve(self, args: dict[str, Any]) -> Any:
        """`resolve` → the lexicon-backed csid resolver (needs no Neo4j)."""
        ref = EntityRef(
            type=_text(args.get("type")),
            id=_text(args.get("id")) or None,
            name=_text(args.get("name")) or None,
            region=_text(args.get("region")) or None,
        )
        found = graph_resolver(lexicons_dir()).resolve(ref)
        return {
            "resolved": None
            if found is None
            else {
                "csid": found.csid,
                "confidence": found.confidence,
                "method": found.method,
            }
        }

    def reconcile(self, args: dict[str, Any]) -> Any:
        """`reconcile` → an in-process Wikidata acquisition into the review queue.

        A bad domain or limit is an :class:`EngineFailure`, not an unavailable
        backend: the request was wrong, and retrying it unchanged cannot help.
        That is the same classification the Express handler made by throwing
        `EngineError`.
        """
        domain = _text(args.get("domain"))
        category = resolve_acquisition_category(domain)
        if category is None:
            raise EngineFailure(
                f"Unknown pinakes-engine domain: {domain or '(none)'} — valid: "
                + ", ".join(ACQUISITION_CATALOG)
            )
        limit = args.get("limit")
        parsed: int | None = None
        if limit is not None:
            try:
                value = float(limit)
            except (TypeError, ValueError):
                raise EngineFailure("limit must be a positive number") from None
            if value <= 0:
                raise EngineFailure("limit must be a positive number")
            parsed = int(value)
        return acquire_job.run(category, limit=parsed).as_dict()

    def query(self, args: dict[str, Any]) -> Any:
        """`query` → the in-process Datalog console."""
        goal = _text(args.get("goal"))
        example = _text(args.get("example"))
        if not goal and not example:
            raise EngineFailure("a datalog goal or example is required")
        try:
            return datalog.run(goal=goal, example=example)
        except datalog.UnknownExample as exc:
            raise EngineFailure(str(exc)) from exc

    def fetch(self, args: dict[str, Any]) -> Any:
        """`fetch` → a bounded page from the KGP grounding-pack port."""
        return fetch_slice(
            port=_text(args.get("port")) or "grounding-pack",
            limit=args.get("limit"),
            cursor=args.get("cursor"),
            domains=_csv(args.get("domains")),
            license_classes=_csv(args.get("licenseClasses")),
        )

    def subscribe(self, args: dict[str, Any]) -> Any:
        """`subscribe` → a bounded KGP §6 delta from the grounding-pack port."""
        return subscribe_delta(
            port=_text(args.get("port")) or "grounding-pack",
            basis=args.get("basis"),
            limit=args.get("limit"),
            cursor=args.get("cursor"),
            domains=_csv(args.get("domains")),
            license_classes=_csv(args.get("licenseClasses")),
        )

    def finetune(self, args: dict[str, Any]) -> Any:
        _job_envelope(args.get("job"))
        return _call_lugh("finetune", args)

    def finetune_subscribe(self, args: dict[str, Any]) -> Any:
        return _call_lugh("finetune_subscribe", args)


LIVE_HANDLERS = LiveToolHandlers()


# ── Tool dispatch ────────────────────────────────────────────────────────────


def _ok(data: Any) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps(data)}]}


def _error(error: str, detail: str | None = None, **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"error": error, "detail": detail, **extra}
    return {"isError": True, "content": [{"type": "text", "text": json.dumps(payload)}]}


#: The `(tool name → handler attribute, error context)` table. The context is the
#: subject of the degraded message, exactly as the TypeScript spelled it.
_DISPATCH: dict[str, tuple[str, str]] = {
    "resolve": ("resolve", "graph entity resolution"),
    "reconcile": ("reconcile", "reconcile"),
    "query": ("query", "datalog query"),
    "fetch": ("fetch", "knowledge fetch"),
    "subscribe": ("subscribe", "knowledge subscribe"),
    "finetune": ("finetune", "finetune"),
    "finetune_subscribe": ("finetune_subscribe", "finetune subscribe"),
}

#: Which manifest capability a tool invokes, and therefore which `x_grant` scope
#: authorizes it (KCB §5). `finetune_subscribe` is the stream verb of the same
#: capability — KFT §6's async pair is one authorization, not two, and a caller
#: that could invoke a run must be able to watch the run it invoked.
_TOOL_CAPABILITY: dict[str, str] = {
    "resolve": "resolve",
    "reconcile": "reconcile",
    "query": "query",
    "fetch": "fetch",
    "subscribe": "subscribe",
    "finetune": "finetune",
    "finetune_subscribe": "finetune",
}


def call_tool(
    name: str,
    args: dict[str, Any],
    handlers: ToolHandlers | None = None,
    *,
    presented_grant: Any = None,
) -> dict[str, Any]:
    """Run one tool, mapping every failure onto a tool *result*.

    An "unavailable" backend degrades like the HTTP 503 path, an unusable
    upstream response like the 502 path, and any other raise is contained too — a
    tool call never crashes the server.

    *presented_grant* is the KCB §5 capability grant the caller offered — off the
    per-call ``_meta`` (§4.1) or the request header. It is authorized **before**
    the handler runs, so an unauthorized invocation costs nothing; with no issuer
    configured the check is a no-op and the tool behaves exactly as it did. The
    verified grant then carries the KFT §7 ``budget_units`` ceiling `finetune`
    admission is gated on, which is why the grant is kept rather than discarded.
    """
    entry = _DISPATCH.get(name)
    if entry is None:
        return _error(f"Unknown tool: {name}")
    attribute, context = entry
    try:
        grant = grants.enforce(presented_grant, _TOOL_CAPABILITY[name])
    except grants.GrantError as exc:
        return _error(
            f"{context} requires a capability grant"
            if exc.unauthorized
            else f"{context} was presented an unreadable grant",
            str(exc),
            status=exc.status,
            grant_required=f"invoke:{_TOOL_CAPABILITY[name]}",
        )
    handler = getattr(handlers if handlers is not None else LIVE_HANDLERS, attribute)
    try:
        if name == "finetune":
            _budget_envelope(args.get("job"), grant)
        return _ok(handler(args))
    except EngineUnavailable as exc:
        return _error(f"{context} is unavailable", str(exc))
    except FinetuneRefused as exc:
        return _error(f"{context} refused the job", str(exc), report=exc.report)
    except EngineError as exc:
        return _error(f"{context} returned an unusable response", str(exc))
    except Exception as exc:  # noqa: BLE001 - a tool call never crashes the server
        logger.exception("[mcp] tool %s failed", name)
        return _error(f"{context} failed", str(exc))


# ── JSON-RPC ─────────────────────────────────────────────────────────────────


def _negotiate(requested: Any) -> str:
    """Echo the client's protocol revision when we speak it, else ours."""
    if isinstance(requested, str) and requested in SUPPORTED_PROTOCOL_VERSIONS:
        return requested
    return LATEST_PROTOCOL_VERSION


def _server_info() -> dict[str, str]:
    manifest = capability_manifest()
    return {
        "name": manifest["identity"],
        "version": manifest["x_pinakes"]["manifestVersion"],
    }


def _grant_from_meta(params: dict[str, Any], fallback: Any) -> Any:
    """The grant this call presented: per-call ``_meta`` first, then the header.

    KCB §4.1 makes the per-request ``_meta`` the home of a capability grant on
    the pinned (stateless) MCP wire — *"a capability grant (§5) and the invoked
    capability's version travel per call, which is exactly what per-request
    `_meta` is for"*. The transport header is the fallback so a plain HTTP client
    presents its grant the same way it does at ``/api/kcb/fetch``.
    """
    meta = params.get("_meta")
    if isinstance(meta, dict):
        presented = meta.get(grants.GRANT_META_KEY, meta.get("grant"))
        if presented is not None and presented != "":
            return presented
    return fallback


def handle_message(
    message: Any,
    handlers: ToolHandlers | None = None,
    *,
    presented_grant: Any = None,
) -> dict[str, Any] | None:
    """One JSON-RPC message in, its response out — or ``None`` for a notification.

    A notification (no ``id``) is acknowledged by the transport with a 202 and no
    body, which is what ``None`` means here.
    """
    if not isinstance(message, dict):
        return _rpc_error(None, INVALID_REQUEST, "Invalid Request")
    method = message.get("method")
    message_id = message.get("id")
    raw_params = message.get("params")
    params: dict[str, Any] = raw_params if isinstance(raw_params, dict) else {}

    if message_id is None:
        # Notifications (`notifications/initialized`, cancellations) are accepted
        # and answered with nothing; a stateless server has no state to update.
        return None

    if method == "initialize":
        return _rpc_result(
            message_id,
            {
                "protocolVersion": _negotiate(params.get("protocolVersion")),
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": _server_info(),
            },
        )
    if method == "ping":
        return _rpc_result(message_id, {})
    if method == "tools/list":
        return _rpc_result(message_id, {"tools": tool_definitions()})
    if method == "tools/call":
        name = params.get("name")
        if not isinstance(name, str):
            return _rpc_error(message_id, INVALID_REQUEST, "tools/call requires a name")
        arguments = params.get("arguments")
        return _rpc_result(
            message_id,
            call_tool(
                name,
                arguments if isinstance(arguments, dict) else {},
                handlers,
                presented_grant=_grant_from_meta(params, presented_grant),
            ),
        )
    return _rpc_error(message_id, METHOD_NOT_FOUND, f"Method not found: {method}")


def _rpc_result(message_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": message_id, "result": result}


def _rpc_error(message_id: Any, code: int, message: str) -> dict[str, Any]:
    return {
        "jsonrpc": "2.0",
        "id": message_id,
        "error": {"code": code, "message": message},
    }


def handle_payload(
    payload: Any,
    handlers: ToolHandlers | None = None,
    *,
    presented_grant: Any = None,
) -> list[dict[str, Any]]:
    """A whole POST body — one message or a batch — into its responses.

    An all-notification batch yields no responses, which the route answers with a
    202 and an empty body (the MCP streamable-HTTP rule).

    *presented_grant* is the transport-level grant (the ``X-Koine-Grant`` header)
    every message in the batch inherits unless it carries its own in ``_meta``.
    """
    messages = payload if isinstance(payload, list) else [payload]
    responses: list[dict[str, Any]] = []
    for message in messages:
        response = handle_message(message, handlers, presented_grant=presented_grant)
        if response is not None:
            responses.append(response)
    return responses
