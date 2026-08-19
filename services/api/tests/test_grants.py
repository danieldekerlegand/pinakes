"""Capability-grant enforcement at the bus surface (pinakes:111 US-1).

The suite mints grants **the way the issuer mints them** — agora's `grants/`
service, the KCB §5 issuance runtime — rather than the way this module happens to
read them. `_mint` below is a transliteration of `issuer.ts` + `verify.ts`'s
`canonicalGrantBytes`: an ed25519 signature over the canonically serialized
claims plus the `{key_id, alg}` naming the key. That is what makes these tests
evidence of interoperation and not of self-consistency, and
:func:`test_the_canonical_grant_bytes_are_the_issuers_own_serialization` pins the
byte string itself so a drift in either direction is visible here rather than at
somebody else's door.

No live issuer is dialed: `$KCB_GRANT_ISSUER_KEYS` carries exactly the JSON body
`GET /keys` serves, which is the seam an air-gapped deployment uses too.
"""

from __future__ import annotations

import base64
import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi.testclient import TestClient

from pinakes.kcb import budget, grants, registry
from pinakes.kcb.manifest import capability_manifest

GRANTEE = "example:agent:principal"


def _iso(at: datetime) -> str:
    return at.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _published(
    key: Ed25519PrivateKey, key_id: str, not_after: str | None = None
) -> dict[str, Any]:
    """One entry of the issuer's `/keys` body: SPKI DER, base64url."""
    material: dict[str, Any] = {
        "key_id": key_id,
        "alg": grants.GRANT_SIGNING_ALG,
        "public_key": _b64url(
            key.public_key().public_bytes(
                encoding=serialization.Encoding.DER,
                format=serialization.PublicFormat.SubjectPublicKeyInfo,
            )
        ),
    }
    if not_after is not None:
        material["not_after"] = not_after
    return material


Mint = Callable[..., dict[str, Any]]


def _mint(
    key: Ed25519PrivateKey,
    key_id: str,
    *,
    scope: str,
    budget_units: float | None = None,
    grantee: str = GRANTEE,
    expires_at: str | None = None,
) -> dict[str, Any]:
    """A signed grant, in the issuer's own wire shape."""
    verb, _, bare = scope.partition(":")
    claims: dict[str, Any] = {
        "verb": verb,
        "scope": bare,
        "grantee": grantee,
        "expires_at": expires_at
        or _iso(datetime.now(tz=UTC) + timedelta(hours=1)),
    }
    if budget_units is not None:
        claims["budget_units"] = budget_units
    payload = {
        "alg": grants.GRANT_SIGNING_ALG,
        "expires_at": claims["expires_at"],
        "grantee": grantee,
        "key_id": key_id,
        "scope": bare,
        "verb": verb,
    }
    if budget_units is not None:
        payload["budget_units"] = budget_units
    signed = key.sign(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    )
    claims["signature"] = {
        "key_id": key_id,
        "alg": grants.GRANT_SIGNING_ALG,
        "value": _b64url(signed),
    }
    return claims


@pytest.fixture
def issuer(monkeypatch: pytest.MonkeyPatch) -> Mint:
    """An issuer whose key set is configured — i.e. enforcement, turned on.

    A fixed seed rather than a fresh keypair, for the same reason the manifest
    signing fixture uses one: a deterministic key makes a recorded byte string
    assertable.
    """
    key = Ed25519PrivateKey.from_private_bytes(bytes(range(32)))
    monkeypatch.setenv(
        grants.ISSUER_KEYS_ENV, json.dumps({"keys": [_published(key, "issuer-1")]})
    )

    def mint(**kwargs: Any) -> dict[str, Any]:
        return _mint(key, kwargs.pop("key_id", "issuer-1"), **kwargs)

    return mint


def _header(grant: Any) -> dict[str, str]:
    return {
        grants.GRANT_HEADER: grant if isinstance(grant, str) else json.dumps(grant)
    }


# ── The shape half (`auth.grants_required`) ──────────────────────────────────


def test_the_required_scope_is_read_off_the_manifests_own_grant() -> None:
    """Every gated capability requires exactly what the manifest advertises."""
    manifest = capability_manifest()

    required = [
        grants.required_scope(entry["name"]) for entry in manifest["capabilities"]
    ]

    assert required == manifest["auth"]["grants_required"]


def test_a_capability_the_manifest_does_not_declare_has_no_enforceable_scope() -> None:
    with pytest.raises(KeyError):
        grants.required_scope("compose")


@pytest.mark.parametrize(
    ("granted", "wanted", "covered"),
    [
        ("*", "fetch", True),
        ("world/*", "world/consensus-reality", True),
        ("world/*", "worlds-elsewhere", False),
        ("fetch", "fetch", True),
        ("fetch", "query", False),
    ],
)
def test_scope_coverage_reads_the_wildcard_spellings_the_issuer_mints(
    granted: str, wanted: str, covered: bool
) -> None:
    assert grants.scope_covers(granted, wanted) is covered


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(None, None), (250, 250.0), ("250", 250.0), (-5, 0.0)],
)
def test_a_ceiling_is_absent_or_a_clamped_number(raw: Any, expected: Any) -> None:
    assert grants.parse_ceiling(raw) == expected


@pytest.mark.parametrize("raw", [True, "soon", {}, float("nan")])
def test_a_malformed_ceiling_is_a_refusal_never_no_ceiling(raw: Any) -> None:
    """An input the caller failed to state can never widen what it may do."""
    with pytest.raises(grants.GrantError) as refusal:
        grants.parse_ceiling(raw)

    assert refusal.value.status == 422


# ── The trust half (the issuer's signature) ──────────────────────────────────


def test_the_canonical_grant_bytes_are_the_issuers_own_serialization() -> None:
    """Pinned against `verify.ts`'s `canonicalGrantBytes` — sorted, no spaces.

    An integral ceiling is `250` and not `250.0`: the issuer signs what
    `JSON.stringify` emits, and a Python float would be different bytes and
    therefore an unverifiable signature.
    """
    grant = grants.Grant(
        verb="invoke",
        scope="finetune",
        budget_units=250.0,
        grantee=GRANTEE,
        expires_at="2026-08-18T13:00:00.000Z",
        signature={"key_id": "issuer-1", "alg": "ed25519", "value": "x"},
    )

    assert grants.canonical_grant_bytes(grant) == (
        b'{"alg":"ed25519","budget_units":250,'
        b'"expires_at":"2026-08-18T13:00:00.000Z",'
        b'"grantee":"example:agent:principal","key_id":"issuer-1",'
        b'"scope":"finetune","verb":"invoke"}'
    )


def test_a_grant_the_issuer_signed_verifies(issuer: Mint) -> None:
    grant = grants.verify_grant(issuer(scope="invoke:fetch", budget_units=250))

    assert grant.token == "invoke:fetch"
    assert grant.budget_units == 250
    assert grant.grantee == GRANTEE


def test_claims_edited_after_issuance_do_not_verify(issuer: Mint) -> None:
    minted = issuer(scope="invoke:finetune", budget_units=250)
    minted["budget_units"] = 250_000

    with pytest.raises(grants.GrantError) as refusal:
        grants.verify_grant(minted)

    assert refusal.value.status == 403
    assert "does not cover these claims" in str(refusal.value)


def test_a_grant_signed_by_an_unpublished_key_is_refused(issuer: Mint) -> None:
    with pytest.raises(grants.GrantError) as refusal:
        grants.verify_grant(issuer(scope="invoke:fetch", key_id="issuer-elsewhere"))

    assert refusal.value.status == 403
    assert "no published key" in str(refusal.value)


def test_an_expired_grant_is_a_refusal_not_an_error(issuer: Mint) -> None:
    stale = _iso(datetime.now(tz=UTC) - timedelta(minutes=1))

    with pytest.raises(grants.GrantError) as refusal:
        grants.verify_grant(issuer(scope="invoke:fetch", expires_at=stale))

    assert refusal.value.status == 403
    assert f"expired at {stale}" in str(refusal.value)


def test_a_bare_token_cannot_be_verified_against_the_issuer(issuer: Mint) -> None:
    """It parses — agora's router accepts one — but it proves nothing."""
    assert grants.parse_grant("invoke:fetch").token == "invoke:fetch"

    with pytest.raises(grants.GrantError) as refusal:
        grants.verify_grant("invoke:fetch")

    assert refusal.value.status == 422


# ── Rotation (KCB §5: the key set is what a relying party holds) ─────────────


def test_a_rotated_out_key_keeps_verifying_inside_its_overlap(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    outgoing = Ed25519PrivateKey.from_private_bytes(bytes(range(32)))
    successor = Ed25519PrivateKey.from_private_bytes(bytes(range(1, 33)))
    overlap = _iso(datetime.now(tz=UTC) + timedelta(hours=12))
    monkeypatch.setenv(
        grants.ISSUER_KEYS_ENV,
        json.dumps(
            {
                "keys": [
                    _published(successor, "issuer-2"),
                    _published(outgoing, "issuer-1", not_after=overlap),
                ]
            }
        ),
    )

    # A grant minted before the rotation is still in somebody's hands.
    grant = grants.verify_grant(_mint(outgoing, "issuer-1", scope="invoke:fetch"))

    assert grant.token == "invoke:fetch"


def test_a_grant_under_a_retired_key_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    retired = Ed25519PrivateKey.from_private_bytes(bytes(range(32)))
    ended = _iso(datetime.now(tz=UTC) - timedelta(minutes=1))
    monkeypatch.setenv(
        grants.ISSUER_KEYS_ENV,
        json.dumps({"keys": [_published(retired, "issuer-1", not_after=ended)]}),
    )

    with pytest.raises(grants.GrantError) as refusal:
        grants.verify_grant(_mint(retired, "issuer-1", scope="invoke:fetch"))

    assert refusal.value.status == 403
    assert f"retired at {ended}" in str(refusal.value)


# ── The HTTP surface ─────────────────────────────────────────────────────────


def test_with_no_issuer_configured_an_invocation_needs_no_grant(
    unbuilt_client: TestClient,
) -> None:
    """The optional-env degrade: a checkout has no issuer and still serves."""
    response = unbuilt_client.get("/api/kcb/fetch")

    assert response.status_code != 403
    assert grants.enforcement_configured() is False


def test_an_invocation_without_a_grant_is_refused(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    response = unbuilt_client.get("/api/kcb/fetch")

    assert response.status_code == 403
    body = response.json()
    assert body["grant_required"] == "invoke:fetch"
    assert "capability-bus.md §5" in body["detail"]


def test_a_verified_grant_admits_the_invocation(
    unbuilt_client: TestClient,
    issuer: Mint,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    from pinakes.kcb import fetch as kcb_fetch

    pack = {
        "kgp_version": "0.4.0",
        "pack_id": "sha256-test-pack",
        "producer": "pinakes",
        "worlds": ["pinakes:world:consensus-reality"],
        "kind": "snapshot",
        "basis": None,
        "dialect": "grounding-only",
        "entities": [{"csid": "cs:language:a", "entityType": "language"}],
        "assertions": [],
        "links": [],
        "manifest": {"counts": {"entities": 1, "assertions": 0, "links": 0}},
    }
    path = tmp_path / "snapshot.json"
    path.write_text(json.dumps(pack), encoding="utf-8")
    monkeypatch.setenv(kcb_fetch.GROUNDING_PACK_ENV, str(path))

    response = unbuilt_client.get(
        "/api/kcb/fetch", headers=_header(issuer(scope="invoke:fetch"))
    )

    assert response.status_code == 200
    assert response.json()["pack_id"] == "sha256-test-pack"


def test_a_grant_for_another_capability_does_not_reach_this_one(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    response = unbuilt_client.get(
        "/api/kcb/subscribe", headers=_header(issuer(scope="invoke:query"))
    )

    assert response.status_code == 403
    assert "does not cover invoke:subscribe" in response.json()["detail"]


@pytest.mark.parametrize(
    "presented", ["not-a-token", "compose:everything", "{not json"]
)
def test_something_that_is_not_a_grant_is_a_422_not_a_403(
    unbuilt_client: TestClient, issuer: Mint, presented: str
) -> None:
    """The two refusals are different failures and a caller acts on each."""
    response = unbuilt_client.get(
        "/api/kcb/fetch", headers={grants.GRANT_HEADER: presented}
    )

    assert response.status_code == 422
    assert response.json()["error"] == "unreadable capability grant"


def test_the_describe_surfaces_stay_open_while_invocation_is_gated(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    """A manifest a peer must hold a grant to read is undiscoverable (KCB §3)."""
    for path in (
        "/.well-known/kcb-manifest.json",
        "/api/kcb/manifest",
        "/api/kcb/capabilities",
        "/api/kcb/status",
    ):
        assert unbuilt_client.get(path).status_code == 200, path


def test_status_reports_whether_the_gate_is_on_and_whose_issuer(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    body = unbuilt_client.get("/api/kcb/status").json()["grants"]

    assert body["enforced"] is True
    assert body["keyIds"] == ["issuer-1"]


def test_status_says_so_when_no_issuer_is_configured(
    unbuilt_client: TestClient,
) -> None:
    body = unbuilt_client.get("/api/kcb/status").json()["grants"]

    assert body["enforced"] is False
    assert body["issuer"] is None


# ── The MCP invocation front (KCB §4.1: the grant travels per call) ──────────


def _tools_call(name: str, arguments: dict[str, Any], **extra: Any) -> dict[str, Any]:
    params: dict[str, Any] = {"name": name, "arguments": arguments, **extra}
    return {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": params}


def _tool_payload(response: Any) -> dict[str, Any]:
    decoded: dict[str, Any] = json.loads(
        response.json()["result"]["content"][0]["text"]
    )
    return decoded


def test_an_mcp_tool_call_without_a_grant_is_refused(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    response = unbuilt_client.post(
        "/mcp", json=_tools_call("query", {"query": "language(X)."})
    )

    result = response.json()["result"]
    assert result["isError"] is True
    payload = _tool_payload(response)
    assert payload["status"] == 403
    assert payload["grant_required"] == "invoke:query"


def test_an_mcp_tool_call_presents_its_grant_in_per_call_meta(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    """KCB §4.1 puts a per-call grant in `_meta` on the pinned stateless wire."""
    response = unbuilt_client.post(
        "/mcp",
        json=_tools_call(
            "resolve",
            {"type": "language", "id": "nonexistent"},
            _meta={grants.GRANT_META_KEY: issuer(scope="invoke:resolve")},
        ),
    )

    assert response.json()["result"].get("isError") is not True


def test_an_mcp_tool_call_may_present_its_grant_on_the_transport_header(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    response = unbuilt_client.post(
        "/mcp",
        json=_tools_call("resolve", {"type": "language", "id": "nonexistent"}),
        headers=_header(issuer(scope="invoke:resolve")),
    )

    assert response.json()["result"].get("isError") is not True


def test_the_finetune_stream_verb_is_covered_by_the_run_it_watches(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    """KFT §6's async pair is one authorization, not two."""
    response = unbuilt_client.post(
        "/mcp",
        json=_tools_call("finetune_subscribe", {"job": "job-1"}),
        headers=_header(issuer(scope="invoke:finetune")),
    )

    payload = _tool_payload(response)
    # No registry is configured, so the peer cannot be resolved — which is the
    # *next* failure after the gate, and therefore proof the gate let it past.
    assert payload.get("status") != 403
    assert "unavailable" in payload["error"]


def test_an_unreadable_grant_header_never_reaches_a_tool(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    response = unbuilt_client.post(
        "/mcp",
        json=_tools_call("query", {"query": "language(X)."}),
        headers={grants.GRANT_HEADER: "{not json"},
    )

    assert response.status_code == 422
    assert response.json()["error"]["message"].startswith("the presented grant")


# ── The ceiling half (KFT §7: what a verified grant's budget_units buys) ─────


def _finetune(
    client: TestClient, job: dict[str, Any], grant: Any
) -> dict[str, Any]:
    """One `tools/call` of `finetune`, presenting *grant* per KCB §4.1."""
    response = client.post(
        "/mcp",
        json=_tools_call(
            "finetune",
            {"job": job, "stub": True},
            _meta={grants.GRANT_META_KEY: grant},
        ),
    )
    return _tool_payload(response)


def _records_job(record_count: int, **extra: Any) -> dict[str, Any]:
    """A job whose cardinality is resolvable — the FT-P inline header."""
    return {
        "modality": "text-generation",
        "method": "qlora",
        "dataset": {
            "records": ["kmi:asset:rows"],
            "header": {"datasetKind": "rule-sft", "recordCount": record_count},
        },
        **extra,
    }


def test_an_over_ceiling_finetune_job_is_refused_before_the_peer_is_dialed(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    """KFT §7: a run whose estimate exceeds the ceiling is rejected before it starts.

    Before it *starts* is before the job leaves this process — so the provider is
    never resolved, let alone dialed, and an over-budget run costs nobody a
    round trip.
    """
    monkeypatch.setattr(
        registry,
        "resolve_provider",
        lambda identity: pytest.fail("an over-ceiling job must not be dialed"),
    )

    payload = _finetune(
        unbuilt_client,
        # 4000 rows × 2 epochs × 0.5 = 4000 gpu-seconds, against a 500 ceiling.
        _records_job(4000, hyperparams={"epochs": 2}),
        issuer(scope="invoke:finetune", budget_units=500),
    )

    assert payload["error"] == "finetune refused the job"
    report = payload["report"]
    assert report["code"] == budget.OVER_BUDGET
    assert report["rejected"] is True
    assert report[grants.CEILING_KEY] == 500
    assert report["cost"]["units"] == 4000
    assert report["cost"]["rows"] == 4000
    assert report["cost"]["basis"] == budget.BASIS_DECLARED
    assert report["grant"] == "invoke:finetune"


def test_an_under_ceiling_finetune_job_is_admitted(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The same job under a ceiling that covers it reaches the provider.

    "Admitted" is proved by the *next* failure: with no registry configured the
    peer cannot be resolved, and a lookup this test watches happen is a gate this
    test watched let the job past.
    """
    dialed: list[str] = []

    def resolve(identity: str) -> dict[str, Any]:
        dialed.append(identity)
        raise registry.ProviderLookupError(f"no registry to resolve {identity}")

    monkeypatch.setattr(registry, "resolve_provider", resolve)

    payload = _finetune(
        unbuilt_client,
        _records_job(4000, hyperparams={"epochs": 2}),
        issuer(scope="invoke:finetune", budget_units=4000),
    )

    assert dialed == [registry.LUGH_FINETUNE_IDENTITY]
    assert payload["error"] == "finetune is unavailable"


def test_the_ceiling_is_the_grants_own_and_an_absent_one_is_unbounded(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A grant with no `budget_units` states no ceiling, so nothing is refused."""
    dialed: list[str] = []

    def resolve(identity: str) -> dict[str, Any]:
        dialed.append(identity)
        raise registry.ProviderLookupError("no registry")

    monkeypatch.setattr(registry, "resolve_provider", resolve)

    payload = _finetune(
        unbuilt_client,
        _records_job(10_000_000),
        issuer(scope="invoke:finetune"),
    )

    assert dialed == [registry.LUGH_FINETUNE_IDENTITY]
    assert payload.get("report", {}).get("code") != budget.OVER_BUDGET


def test_an_unresolvable_cardinality_is_gated_on_the_published_figure(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A KGP-pack job declares no rows, so the manifest's own est_units gates it.

    FT-P's reason for existing: a pack id is a reference, and inventing a row
    count is the fabrication it replaces. The published figure is never
    *unbounded*, so the ceiling stays a gate.
    """
    monkeypatch.setattr(
        registry,
        "resolve_provider",
        lambda identity: pytest.fail("an over-ceiling job must not be dialed"),
    )
    published = budget.published_est_units()

    payload = _finetune(
        unbuilt_client,
        {"modality": "text-generation", "dataset": {"knowledge": ["kgp:pack:lore"]}},
        issuer(scope="invoke:finetune", budget_units=published - 1),
    )

    report = payload["report"]
    assert report["code"] == budget.OVER_BUDGET
    assert report["cost"]["basis"] == budget.BASIS_PUBLISHED
    assert report["cost"]["units"] == published
    assert report["cost"]["rows"] is None


def test_a_ceiling_that_covers_the_published_figure_admits_a_pack_job(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    dialed: list[str] = []

    def resolve(identity: str) -> dict[str, Any]:
        dialed.append(identity)
        raise registry.ProviderLookupError("no registry")

    monkeypatch.setattr(registry, "resolve_provider", resolve)

    payload = _finetune(
        unbuilt_client,
        {"modality": "text-generation", "dataset": {"knowledge": ["kgp:pack:lore"]}},
        issuer(scope="invoke:finetune", budget_units=budget.published_est_units()),
    )

    assert dialed == [registry.LUGH_FINETUNE_IDENTITY]
    assert payload["error"] == "finetune is unavailable"


def test_an_unreadable_record_count_is_refused_not_defaulted(
    unbuilt_client: TestClient, issuer: Mint, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An estimate nobody can enforce reads exactly like one that fits."""
    monkeypatch.setattr(
        registry,
        "resolve_provider",
        lambda identity: pytest.fail("an unreadable job must not be dialed"),
    )

    payload = _finetune(
        unbuilt_client,
        _records_job("lots"),  # type: ignore[arg-type]
        issuer(scope="invoke:finetune", budget_units=1_000_000),
    )

    assert payload["report"]["code"] == budget.MALFORMED_JOB
    assert budget.CEILING_COUNT_KEY in payload["report"]["message"]


def test_watching_a_run_spends_nothing_so_the_stream_verb_is_not_gated(
    unbuilt_client: TestClient, issuer: Mint
) -> None:
    """KFT §6's stream verb costs no gpu-seconds; a ceiling never refuses it."""
    response = unbuilt_client.post(
        "/mcp",
        json=_tools_call(
            "finetune_subscribe",
            {"runId": "run-1"},
            _meta={
                grants.GRANT_META_KEY: issuer(
                    scope="invoke:finetune", budget_units=0
                )
            },
        ),
    )

    payload = _tool_payload(response)
    assert payload.get("report", {}).get("code") != budget.OVER_BUDGET
    assert "unavailable" in payload["error"]


def test_the_gate_is_inert_on_an_unenforced_bus(
    unbuilt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """No issuer ⇒ no verified grant ⇒ no ceiling: the bus serves as it did."""
    dialed: list[str] = []

    def resolve(identity: str) -> dict[str, Any]:
        dialed.append(identity)
        raise registry.ProviderLookupError("no registry")

    monkeypatch.setattr(registry, "resolve_provider", resolve)

    payload = _finetune(unbuilt_client, _records_job(10_000_000), None)

    assert dialed == [registry.LUGH_FINETUNE_IDENTITY]
    assert payload["error"] == "finetune is unavailable"


# ── The estimate itself (KFT §7 FT-E/FT-P, in step with lugh's) ──────────────


def test_the_estimate_is_rows_times_epochs_times_the_declared_rate() -> None:
    estimate = budget.estimate_job_cost(_records_job(1000, hyperparams={"epochs": 3}))

    assert estimate.rows == 1000
    assert estimate.epochs == 3.0
    assert estimate.rate == budget.GPU_SECONDS_PER_ROW_EPOCH
    assert estimate.units == 1500
    assert estimate.meter == budget.COST_METER
    assert estimate.basis == budget.BASIS_DECLARED


def test_a_positional_header_array_sums_its_record_counts() -> None:
    """FT-O: one header per `dataset.records[]` entry; the run trains on all of them."""
    job = {
        "dataset": {
            "records": ["kmi:asset:a", "kmi:asset:b"],
            "header": [{"recordCount": 400}, {"recordCount": 600}],
        }
    }

    assert budget.estimate_job_cost(job).rows == 1000


def test_an_absent_epoch_count_estimates_one_pass() -> None:
    estimate = budget.estimate_job_cost(_records_job(10))

    assert estimate.epochs == budget.DEFAULT_EPOCHS
    assert estimate.units == 5


def test_a_fractional_estimate_rounds_up_never_down() -> None:
    """Half a gpu-second of spend is spend; the ceiling is not rounded away."""
    assert budget.estimate_job_cost(_records_job(1)).units == 1


def test_an_unreadable_record_count_raises_rather_than_resolving_to_zero() -> None:
    for count in (True, -1, 12.5, "10"):
        with pytest.raises(budget.UnreadableCardinality):
            budget.estimate_job_cost(_records_job(count))  # type: ignore[arg-type]


def test_the_published_figure_is_the_manifests_own_finetune_cost() -> None:
    """Read off the manifest, never restated — the caller gates on that figure."""
    manifest = capability_manifest()
    entry = next(
        item for item in manifest["capabilities"] if item["name"] == "finetune"
    )

    assert budget.published_est_units() == entry["cost"]["est_units"]
    assert entry["cost"]["meter"] == budget.COST_METER
