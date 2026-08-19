"""The KCB §5 grant guard on the capability-bus *invocation* routes.

The HTTP half of :mod:`pinakes.kcb.grants`: read the grant a caller presented
off the request, authorize it against the capability being invoked, and turn a
refusal into a response. Underscore-prefixed, so the router scanner treats it as
a helper rather than as a route group (see :mod:`pinakes.routers`).

**A helper that returns a rejection instead of raising one**, for the same reason
:mod:`pinakes.routers._auth` does: FastAPI wraps a raised ``HTTPException`` into
``{"detail": …}``, and the KCB routes answer ``{"error", "detail"}`` — the shape
their 400 and 503 already use. A guarded handler returns the refusal as its first
act::

    refusal = grant_refusal(request, "fetch")
    if refusal is not None:
        return refusal

Only the invocation verbs are guarded. The manifest, the capability directory and
the status document are KCB §3 *discovery* reads: a manifest a peer must already
hold a grant to read is a manifest nobody can discover.
"""

from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse

from pinakes.kcb import grants


def grant_refusal(request: Request, capability_name: str) -> JSONResponse | None:
    """``None`` when the caller may invoke *capability_name*, else the refusal.

    Also ``None`` when no grant issuer is configured — the unenforced state
    :mod:`pinakes.kcb.grants` documents, reported at ``GET /api/kcb/status`` so
    it is never a silent one.
    """
    try:
        presented = grants.presented_from_header(
            request.headers.get(grants.GRANT_HEADER)
        )
        grants.enforce(presented, capability_name)
    except grants.GrantError as exc:
        return JSONResponse(
            status_code=exc.status,
            content={
                "error": (
                    "capability grant refused"
                    if exc.unauthorized
                    else "unreadable capability grant"
                ),
                "detail": str(exc),
                "grant_required": _required(capability_name),
            },
        )
    return None


def _required(capability_name: str) -> str:
    """The scope the refusal names, so a caller knows what to go and ask for."""
    try:
        return grants.required_scope(capability_name)
    except KeyError:  # pragma: no cover - the manifest declares every guarded name
        return f"invoke:{capability_name}"
