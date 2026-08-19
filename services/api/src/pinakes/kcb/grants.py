"""Capability-grant enforcement — the relying-party half of KCB §5.

`koine/specs/capability-bus.md` §5: *"Invocation requires a capability token
naming the granted verb + scope — `invoke:compose`,
`subscribe:world/consensus-reality`, `fetch:asset`. Grants are issued by the
hosting org's governance … and are per-capability, per-world, and carry a spend
ceiling (`budget_units`)"*, and then leaves *"token issuance, rotation, identity
providers"* to the control-plane host's infra.

That infra exists: **agora's `grants/` service is the issuer** (its
`67-kcb-grant-issuer` tasklist), and it is deliberately split from enforcement —
"nothing here enforces anything, and nothing there mints anything". This module
is Pinakes's end of that sentence, the third relying party beside agora's own
`apr_grant.erl` (the provider router) and `agora_trainer.grant` (the trainer).

**Nothing is imported across the repo boundary** (koine ADR-0001: the fabric is
shared over the wire, never as cross-language source). What is shared is the
*wire*: the claims an issued grant carries, the canonical bytes its signature
covers, and the key set `GET /keys` publishes. Those three are re-derived here in
Python and pinned by `services/api/tests/test_grants.py`, which mints grants the
way the issuer mints them and verifies them the way agora's `verify.ts` does.

**What a refusal costs the caller is graded, not generic** — the vocabulary the
issuer's own README fixes, so an operator reading two services' logs reads one
vocabulary:

===========================================================  ========
Refusal                                                       Status
===========================================================  ========
no grant presented                                            403
not a grant: unknown verb, malformed ceiling, no signature    422
signed by an unpublished key, or one whose overlap ended      403
signature does not cover these claims                         403
past ``expires_at``                                           403
the grant does not cover this capability                      403
===========================================================  ========

Two rules are carried across verbatim, because they are the point of having a
ceiling at all (US-2 is what spends it):

* **A malformed ceiling is a refusal, never "no ceiling".** An authorization
  input the caller failed to state can never widen what the caller may do.
* **An absent ceiling is unbounded, and only an absent one.**

**Optional-env degrade, and it is the honest one.** Enforcement is active exactly
when an issuer key source is configured (``$KCB_GRANT_ISSUER_URL`` or an inline
``$KCB_GRANT_ISSUER_KEYS``); with neither, a deployment has no issuer to verify
against and the bus serves as it did before this module existed — the same shape
`GEONAMES_USERNAME`, `KCB_REGISTRY_URL` and the manifest signing key already use.
Once a key source *is* configured the gate **fails closed**: a missing grant, a
key that is not published, an unreachable issuer — every one of them is a
refusal, never a pass-through. ``GET /api/kcb/status`` reports which state the
process is in, so "are grants enforced here?" is answerable without reading env.

The `describe` surfaces (the manifest, the capability directory, this status
document) are **not** gated: KCB §3 makes discovery a crawl of unauthenticated
reads, and a manifest a peer must already hold a grant to read is a manifest
nobody can discover.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import load_der_public_key

from pinakes.kcb.manifest import canonical_json, capability, capability_manifest

logger = logging.getLogger("pinakes.kcb")

#: The header a caller presents its grant on — a `<verb>:<scope>` token, or the
#: whole issued grant as JSON. agora's router reads its own `x-agora-grant`; the
#: fabric-neutral spelling is used here because the credential is koine's shape
#: and not agora's, and a Pinakes caller may hold a grant from any host's issuer.
GRANT_HEADER = "x-koine-grant"

#: Where a grant rides on an MCP `tools/call` (KCB §4.1: *"a capability grant (§5)
#: … travel[s] per call, which is exactly what per-request `_meta` is for"*).
GRANT_META_KEY = "koine/grant"

#: The §4 verbs a grant may name. `discover`/`describe` are unauthenticated reads
#: nothing here checks, but they parse, so an over-broad token is refused as "does
#: not cover this scope" rather than as a syntax error the caller cannot act on.
GRANT_VERBS: frozenset[str] = frozenset(
    {"discover", "describe", "invoke", "subscribe", "fetch"}
)

#: The spend-ceiling key — spelled the same in the manifest, the issuer, agora's
#: router and its trainer.
CEILING_KEY = "budget_units"

#: The scope that covers everything, and the suffix that covers a subtree.
WILDCARD_SCOPE = "*"
SUBTREE_SUFFIX = "/*"

#: The signature algorithm the issuer mints under (`GRANT_SIGNING_ALG`).
GRANT_SIGNING_ALG = "ed25519"

#: Env var naming the grant issuer's base URL; keys are polled from ``<base>/keys``.
ISSUER_URL_ENV = "KCB_GRANT_ISSUER_URL"
#: Env var carrying the published key set inline — exactly the JSON ``GET /keys``
#: serves. For an air-gapped deployment (and for this suite), where polling an
#: issuer over the network is the wrong dependency to take on.
ISSUER_KEYS_ENV = "KCB_GRANT_ISSUER_KEYS"
#: Env var overriding the issuer poll timeout, in milliseconds.
ISSUER_TIMEOUT_ENV = "KCB_GRANT_ISSUER_TIMEOUT_MS"
#: Env var overriding how long a polled key set is held before re-polling, in
#: milliseconds. Short enough that a rotation is picked up well inside the
#: issuer's overlap window, which is what makes rotation invisible to a caller.
ISSUER_KEYS_TTL_ENV = "KCB_GRANT_ISSUER_KEYS_TTL_MS"

DEFAULT_ISSUER_TIMEOUT_S = 5.0
DEFAULT_KEYS_TTL_S = 60.0


class GrantError(Exception):
    """A graded refusal: ``403`` not authorized, ``422`` not readable as a grant."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status

    @property
    def unauthorized(self) -> bool:
        """The "you may not" half, as against the "this is not a grant" half."""
        return self.status == 403


@dataclass(frozen=True, slots=True)
class PublishedKey:
    """One entry of the issuer's ``GET /keys`` body.

    ``public_key`` is SPKI DER, base64url — self-describing, with no key format
    to negotiate. ``not_after`` is present only while the key is inside its
    rotation overlap window: it still verifies, it no longer mints, and the
    instant it stops counting travels with it so a poller that fetched
    mid-overlap need not dial back to ask.
    """

    key_id: str
    alg: str
    public_key: str
    not_after: str | None = None


@dataclass(frozen=True, slots=True)
class Grant:
    """A presented capability grant, in the shape a relying party reads.

    ``verb`` + ``scope`` are the two halves of the ``<verb>:<scope>`` token; a
    grant is equally valid presented either way. The remaining claims are the
    ones an *issued* grant carries — an unsigned bare token parses (agora's
    router accepts one) but never passes :func:`verify_grant`.
    """

    verb: str
    scope: str
    #: The spend ceiling in the capability's meter. ``None`` is unbounded.
    budget_units: float | None = None
    grantee: str | None = None
    expires_at: str | None = None
    derived_from: str | None = None
    signature: dict[str, str] | None = None

    @property
    def token(self) -> str:
        """The grant back in its token spelling — what a refusal quotes."""
        return f"{self.verb}:{self.scope}"

    def permits(self, verb: str, scope: str) -> bool:
        """Whether this grant covers *verb* on *scope* (`apr_grant:permits/3`)."""
        return self.verb == verb and scope_covers(self.scope, scope)

    def admits(self, estimate: float) -> bool:
        """Whether an admission-time *estimate* fits under the ceiling (KFT §7)."""
        return self.budget_units is None or estimate <= self.budget_units


# ── Parsing (the shape half — `apr_grant:parse/1`) ───────────────────────────


def parse_ceiling(raw: Any) -> float | None:
    """Read a spend ceiling: absent is unbounded, a typo is a refusal.

    A number or a numeric string, clamped at zero; anything else — a boolean, an
    object, a word — raises rather than resolving to "no ceiling", because
    reading an unreadable ceiling as unbounded is how a chain escapes the
    caller's authorized spend.
    """
    if raw is None:
        return None
    # `True` is an `int` in Python and would otherwise clamp to a ceiling of 1.
    if isinstance(raw, bool):
        raise _ceiling_error(raw)
    if isinstance(raw, (int, float)):
        value = float(raw)
    elif isinstance(raw, str):
        try:
            value = float(raw.strip())
        except ValueError:
            raise _ceiling_error(raw) from None
    else:
        raise _ceiling_error(raw)
    if value != value or value in (float("inf"), float("-inf")):  # NaN / ±inf
        raise _ceiling_error(raw)
    return max(value, 0.0)


def _ceiling_error(raw: Any) -> GrantError:
    return GrantError(
        422, f"{CEILING_KEY} must be a number of budget units, not {json.dumps(raw)}"
    )


def parse_grant_token(token: str) -> tuple[str, str]:
    """Split a ``<verb>:<scope>`` token on its FIRST colon.

    First colon, so a scope may carry colons of its own — an identity-shaped
    scope (``invoke:pinakes:agent:resolver``) still names ``invoke``.
    """
    verb, separator, scope = token.partition(":")
    if not separator or not scope:
        raise GrantError(
            422, f"a grant token is \"<verb>:<scope>\", not {json.dumps(token)}"
        )
    if verb not in GRANT_VERBS:
        raise GrantError(422, f"unknown grant verb {json.dumps(verb)}")
    return verb, scope


def scope_covers(granted: str, wanted: str) -> bool:
    """Whether a granted scope covers a wanted one.

    ``*`` covers everything, a trailing ``/*`` covers its subtree (the prefix
    keeps the separator, so ``world/*`` covers ``world/consensus-reality`` and
    not ``worlds-elsewhere``), anything else is exact.
    """
    if granted == WILDCARD_SCOPE:
        return True
    if granted.endswith(SUBTREE_SUFFIX):
        return wanted.startswith(granted[:-1])
    return granted == wanted


def parse_grant(presented: Any) -> Grant:
    """Read a presented grant — a token string, or the issued object.

    An absent grant is a ``403`` (you presented no authorization) and a
    malformed one a ``422`` (you presented something that is not a grant); the
    two are different failures and a caller acts on them differently.
    """
    if presented is None or presented == "":
        raise GrantError(403, "a capability grant is required (capability-bus.md §5)")
    if isinstance(presented, str):
        verb, scope = parse_grant_token(presented)
        return Grant(verb=verb, scope=scope)
    if not isinstance(presented, dict):
        raise GrantError(422, "a grant must be a capability token or an object")

    raw_scope = presented.get("scope")
    if not isinstance(raw_scope, str) or not raw_scope:
        raise GrantError(
            422, 'a grant must carry a "scope" like "subscribe:world/<world>"'
        )
    raw_verb = presented.get("verb")
    token = (
        f"{raw_verb}:{raw_scope}"
        if isinstance(raw_verb, str) and raw_verb
        else raw_scope
    )
    parsed_verb, parsed_scope = parse_grant_token(token)
    grantee = presented.get("grantee")
    expires_at = presented.get("expires_at")
    derived_from = presented.get("derived_from")
    signature = presented.get("signature")
    return Grant(
        verb=parsed_verb,
        scope=parsed_scope,
        budget_units=parse_ceiling(presented.get(CEILING_KEY)),
        grantee=grantee if isinstance(grantee, str) else None,
        expires_at=expires_at if isinstance(expires_at, str) else None,
        derived_from=derived_from if isinstance(derived_from, str) else None,
        signature=_parse_signature(signature) if signature is not None else None,
    )


def _parse_signature(raw: Any) -> dict[str, str]:
    if not isinstance(raw, dict):
        raise GrantError(
            422, "an issued grant carries a {key_id, alg, value} signature"
        )
    fields: dict[str, str] = {}
    for name in ("key_id", "alg", "value"):
        field = raw.get(name)
        if not isinstance(field, str) or not field:
            raise GrantError(
                422, f'a grant signature\'s "{name}" must be a non-empty string'
            )
        fields[name] = field
    return fields


def presented_from_header(value: str | None) -> Any:
    """What a caller put on ``X-Koine-Grant``: a JSON grant, or a bare token.

    One header rather than two, because the two spellings are the same
    credential at different fidelities — an unsigned token is what agora's router
    accepts on an in-cluster hop, and the JSON object is what the issuer minted.
    """
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if raw.startswith("{"):
        try:
            return json.loads(raw)
        except json.JSONDecodeError as exc:
            raise GrantError(
                422, f"the presented grant is not readable JSON: {exc.msg}"
            ) from None
    return raw


# ── The signature (the trust half — agora's `verify.ts`) ─────────────────────


def canonical_grant_bytes(grant: Grant) -> bytes:
    """The bytes a grant's signature covers.

    Every claim plus the ``{key_id, alg}`` naming the key itself, canonically
    serialized (keys sorted, absent claims absent) through the same
    :func:`~pinakes.kcb.manifest.canonical_json` the manifest signature uses.
    Signing over the key identity means a grant cannot be replayed under a
    substituted algorithm or key id; signing over ``expires_at`` means a lifetime
    cannot be extended by editing it.
    """
    signature = grant.signature or {}
    payload: dict[str, Any] = {
        "alg": signature.get("alg"),
        "expires_at": grant.expires_at,
        "grantee": grant.grantee,
        "key_id": signature.get("key_id"),
        "scope": grant.scope,
        "verb": grant.verb,
    }
    if grant.budget_units is not None:
        # An integral ceiling serializes as `250`, not `250.0`: the issuer signs
        # what `JSON.stringify` emits, and a Python float would be other bytes.
        ceiling = grant.budget_units
        payload[CEILING_KEY] = (
            int(ceiling) if float(ceiling).is_integer() else ceiling
        )
    if grant.derived_from is not None:
        payload["derived_from"] = grant.derived_from
    return canonical_json(payload).encode("utf-8")


def instant(iso: str) -> float:
    """Read an ISO-8601 instant as epoch seconds, refusing one that is not one.

    A clock a verifier cannot read is an authorization input it must not guess
    at, so an unreadable timestamp is a ``422`` rather than a lenient "now".
    """
    try:
        parsed = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        raise GrantError(422, f"{json.dumps(iso)} is not an ISO-8601 instant") from None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.timestamp()


def now_iso() -> str:
    """This process's clock, in the issuer's spelling (ISO-8601 UTC, ms)."""
    return (
        datetime.now(tz=UTC)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def _public_key(material: PublishedKey) -> Ed25519PublicKey:
    """Rebuild a verifying key from published material (SPKI DER, base64url)."""
    raw = material.public_key
    try:
        der = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
        key = load_der_public_key(der)
    except (binascii.Error, ValueError, TypeError) as exc:
        raise GrantError(
            403, f"published key {json.dumps(material.key_id)} is unreadable: {exc}"
        ) from exc
    if not isinstance(key, Ed25519PublicKey):
        raise GrantError(
            403, f"published key {json.dumps(material.key_id)} is not an Ed25519 key"
        )
    return key


def verify_grant_signature(grant: Grant, key: Ed25519PublicKey) -> bool:
    """Whether *grant*'s signature verifies under *key*. Never raises."""
    signature = grant.signature
    if signature is None:
        return False
    try:
        value = signature["value"]
        key.verify(
            base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)),
            canonical_grant_bytes(grant),
        )
    except (InvalidSignature, binascii.Error, ValueError, TypeError):
        return False
    return True


def is_expired(grant: Grant, at: str) -> bool:
    """Whether *grant* has aged out at *at*.

    ``expires_at`` names the first instant the grant no longer covers, so the
    lifetime is half-open and two verifiers cannot disagree by a millisecond
    about which side of it they are on.
    """
    if grant.expires_at is None:
        return False
    return instant(at) >= instant(grant.expires_at)


def verify_grant(
    presented: Any,
    *,
    keys: tuple[PublishedKey, ...] | None = None,
    at: str | None = None,
) -> Grant:
    """Parse a presented grant and prove the issuer signed it. Refuses, graded.

    The four questions every enforcing service has to answer about a bearer
    credential — is this a grant at all, was it signed by a key this issuer
    published, does the signature cover *these* claims, is it still inside its
    lifetime — asked once, here, so no two Pinakes surfaces can answer one of
    them differently.
    """
    grant = parse_grant(presented)
    at = now_iso() if at is None else at
    if grant.signature is None:
        raise GrantError(
            422,
            "an issued grant carries a {key_id, alg, value} signature — a bare "
            "token cannot be verified against the issuer",
        )
    if grant.grantee is None:
        raise GrantError(
            422, 'an issued grant names the "grantee" principal it was minted for'
        )
    if grant.expires_at is None:
        raise GrantError(422, 'an issued grant carries an ISO-8601 "expires_at"')
    instant(grant.expires_at)

    published = published_keys() if keys is None else keys
    key_id = grant.signature["key_id"]
    material = next((key for key in published if key.key_id == key_id), None)
    if material is None:
        # Either it was never minted here, or its overlap window ended and it
        # left the key set. Both are one answer: nothing to trust this against.
        raise GrantError(
            403, f"no published key {json.dumps(key_id)} to verify this grant against"
        )
    if material.not_after is not None and instant(at) >= instant(material.not_after):
        raise GrantError(
            403, f"key {json.dumps(material.key_id)} retired at {material.not_after}"
        )
    if material.alg != grant.signature["alg"]:
        raise GrantError(
            403,
            f"key {json.dumps(material.key_id)} signs {material.alg}, "
            f"not {json.dumps(grant.signature['alg'])}",
        )
    if not verify_grant_signature(grant, _public_key(material)):
        raise GrantError(403, "the grant signature does not cover these claims")
    if is_expired(grant, at):
        raise GrantError(403, f"the grant expired at {grant.expires_at}")
    return grant


# ── The published key set (rotation, honored by polling) ─────────────────────


_cached_keys: tuple[float, tuple[PublishedKey, ...]] | None = None


def configured_issuer_url() -> str | None:
    """The grant issuer's base URL, or ``None`` when none is configured."""
    raw = os.environ.get(ISSUER_URL_ENV, "").strip()
    return raw.rstrip("/") if raw else None


def _millis(variable: str, fallback: float) -> float:
    raw = os.environ.get(variable, "").strip()
    try:
        configured = float(raw)
    except ValueError:
        return fallback
    return configured / 1000 if configured > 0 else fallback


def reset_issuer_keys() -> None:
    """Drop the polled key set — the test seam, and the operator's reload."""
    global _cached_keys
    _cached_keys = None


def _parse_key_set(payload: Any, source: str) -> tuple[PublishedKey, ...]:
    """Read ``{keys: [{key_id, alg, public_key, not_after?}]}`` — or a bare array."""
    entries = payload.get("keys") if isinstance(payload, dict) else payload
    if not isinstance(entries, list):
        raise GrantError(403, f"{source} published no readable key set")
    keys: list[PublishedKey] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        key_id, alg, public_key = (
            entry.get("key_id"),
            entry.get("alg"),
            entry.get("public_key"),
        )
        if not (
            isinstance(key_id, str)
            and isinstance(alg, str)
            and isinstance(public_key, str)
        ):
            continue
        not_after = entry.get("not_after")
        keys.append(
            PublishedKey(
                key_id=key_id,
                alg=alg,
                public_key=public_key,
                not_after=not_after if isinstance(not_after, str) else None,
            )
        )
    if not keys:
        raise GrantError(403, f"{source} published no verifying keys")
    return tuple(keys)


def _inline_keys() -> tuple[PublishedKey, ...] | None:
    raw = os.environ.get(ISSUER_KEYS_ENV, "").strip()
    if not raw:
        return None
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise GrantError(
            403, f"${ISSUER_KEYS_ENV} is not readable JSON: {exc.msg}"
        ) from None
    return _parse_key_set(payload, f"${ISSUER_KEYS_ENV}")


def _poll_issuer_keys(url: str) -> tuple[PublishedKey, ...]:
    """`GET <issuer>/keys`, verified locally afterwards and never per request.

    Asymmetric signing is what lets a relying party verify from published
    material without dialing the issuer per invocation; an issuer that had to be
    reachable to authorize anything would be the hub ADR-0001 rules out.
    """
    request = urllib.request.Request(
        f"{url}/keys", headers={"accept": "application/json"}, method="GET"
    )
    try:
        with urllib.request.urlopen(  # noqa: S310 - operator-configured issuer
            request, timeout=_millis(ISSUER_TIMEOUT_ENV, DEFAULT_ISSUER_TIMEOUT_S)
        ) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise GrantError(
            403, f"the grant issuer at {url} is unreachable: {exc}"
        ) from exc
    return _parse_key_set(payload, f"the grant issuer at {url}")


def published_keys(*, refresh: bool = False) -> tuple[PublishedKey, ...]:
    """The keys grants verify against, polled and held for a short TTL.

    Held, because a per-request round trip to the issuer is exactly what
    asymmetric signing exists to avoid; *short*, because the hold is what decides
    how quickly a rotation is seen, and it must be comfortably inside the
    issuer's overlap window or a rotated-out key would be refused while it is
    still meant to verify.
    """
    global _cached_keys
    inline = _inline_keys()
    if inline is not None:
        return inline
    url = configured_issuer_url()
    if url is None:
        raise GrantError(
            403,
            f"no grant issuer configured (${ISSUER_URL_ENV} / ${ISSUER_KEYS_ENV}) — "
            "nothing to verify this grant against",
        )
    cached = _cached_keys
    if not refresh and cached is not None:
        fetched_at, keys = cached
        if time.monotonic() - fetched_at < _millis(
            ISSUER_KEYS_TTL_ENV, DEFAULT_KEYS_TTL_S
        ):
            return keys
    try:
        keys = _poll_issuer_keys(url)
    except GrantError:
        if cached is not None:
            # A poll that failed is not a rotation: keep verifying against the
            # last key set the issuer published rather than refusing every
            # in-flight grant over a transient outage. Each key still carries
            # its own `not_after`, so a retired key expires out of this set too.
            logger.warning(
                "[kcb] grant issuer %s/keys unreachable — verifying against the "
                "last published key set.",
                url,
            )
            return cached[1]
        raise
    _cached_keys = (time.monotonic(), keys)
    return keys


# ── Enforcement (what a route calls) ─────────────────────────────────────────


def enforcement_configured() -> bool:
    """Whether an issuer key source is configured — i.e. whether grants are gated."""
    return bool(
        os.environ.get(ISSUER_KEYS_ENV, "").strip() or configured_issuer_url()
    )


def required_scope(capability_name: str, manifest: dict[str, Any] | None = None) -> str:
    """The grant scope this capability requires — the manifest's own ``x_grant``.

    Read off `contracts/capability-manifest.json` rather than restated, so the
    shape enforced here is the shape `auth.grants_required` advertises. A
    capability the manifest does not declare has no published grant to require,
    and asking for one would gate a surface no caller could ever be authorized
    for.
    """
    published = capability_manifest() if manifest is None else manifest
    entry = capability(capability_name, published)
    if entry is None:
        raise KeyError(capability_name)
    grant = entry.get("x_grant")
    if not isinstance(grant, str) or not grant:
        raise KeyError(capability_name)
    required: list[str] = published.get("auth", {}).get("grants_required", [])
    if grant not in required:
        # The contract gate (`assertValidCapabilityManifest`) already refuses
        # this; enforcing against a scope the manifest does not advertise would
        # gate a caller on something it was never told to hold.
        raise KeyError(capability_name)
    return grant


def enforce(
    presented: Any, capability_name: str, *, at: str | None = None
) -> Grant | None:
    """Authorize one invocation of *capability_name*, or refuse it, graded.

    Returns the verified grant — US-2 reads its ceiling — or ``None`` when no
    issuer is configured and the bus is therefore unenforced. Every other
    outcome is a :class:`GrantError`.
    """
    if not enforcement_configured():
        return None
    scope = required_scope(capability_name)
    verb, wanted = parse_grant_token(scope)
    grant = verify_grant(presented, at=at)
    if not grant.permits(verb, wanted):
        raise GrantError(
            403, f"grant {json.dumps(grant.token)} does not cover {scope}"
        )
    return grant


def enforcement_status() -> dict[str, Any]:
    """What ``GET /api/kcb/status`` reports about the gate. Never raises.

    Answerable whether or not the issuer is reachable, because "are grants
    enforced on this process?" is a question about configuration, and the
    reachability of the issuer is a separate fact reported beside it.
    """
    if not enforcement_configured():
        return {
            "enforced": False,
            "issuer": None,
            "keyIds": [],
            "detail": (
                f"No grant issuer configured (${ISSUER_URL_ENV} / "
                f"${ISSUER_KEYS_ENV}) — capability invocations are not "
                "grant-gated (KCB §5 leaves issuance to the control-plane host)."
            ),
        }
    issuer = configured_issuer_url() or f"${ISSUER_KEYS_ENV}"
    try:
        keys = published_keys()
    except GrantError as exc:
        return {
            "enforced": True,
            "issuer": issuer,
            "keyIds": [],
            "detail": (
                f"Grant enforcement is on and failing closed — {exc}. Every "
                "invocation is refused until the issuer's keys can be read."
            ),
        }
    return {
        "enforced": True,
        "issuer": issuer,
        "keyIds": [key.key_id for key in keys],
        "detail": (
            "Capability invocations require a verified grant issued by "
            f"{issuer} (KCB §5)."
        ),
    }
