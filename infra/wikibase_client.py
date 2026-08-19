"""A minimal MediaWiki/Wikibase API client shared by the US-2 assessment scripts.

Deliberately stdlib-only: the assessment must run from a cold checkout without
adding a dependency to the uv workspace for infrastructure that may not survive
the go/fallback decision in US-3.
"""

from __future__ import annotations

import http.cookiejar
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

DEFAULT_API = "http://localhost:8181/w/api.php"
DEFAULT_SPARQL = "http://localhost:7019"
DEFAULT_TOKEN = "pinakes-local"
DEFAULT_CONCEPT = "http://localhost:8181"
DEFAULT_USER = "Admin"
DEFAULT_PASSWORD = "pinakes-local-admin"

GLOBE_EARTH = "http://www.wikidata.org/entity/Q2"
CALENDAR_GREGORIAN = "http://www.wikidata.org/entity/Q1985727"


class ApiError(RuntimeError):
    """A MediaWiki API `error` payload, kept whole so callers can branch on `code`."""

    def __init__(self, payload: dict[str, Any]) -> None:
        super().__init__(payload.get("info", json.dumps(payload)))
        self.code = payload.get("code", "")
        self.payload = payload


class Wikibase:
    """One logged-in session. Safe to share across threads: the CSRF token is stable."""

    def __init__(self, api: str = DEFAULT_API, concept: str = DEFAULT_CONCEPT) -> None:
        self.api = api
        self.concept = concept.rstrip("/")
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )
        self._csrf: str | None = None
        self._lock = threading.Lock()

    def call(self, values: dict[str, str], retries: int = 4) -> dict[str, Any]:
        values = {**values, "format": "json", "formatversion": "2"}
        body = urllib.parse.urlencode(values).encode()
        last: Exception | None = None
        for attempt in range(retries):
            try:
                request = urllib.request.Request(self.api, data=body)
                with self._opener.open(request, timeout=60) as response:
                    result = json.load(response)
                if "error" in result:
                    raise ApiError(result["error"])
                return result
            except ApiError as exc:
                # `readonly` and lock contention are transient; a bad edit is not.
                if exc.code not in {"readonly", "failed-save", "internal_api_error_DBQueryError"}:
                    raise
                last = exc
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                last = exc
            time.sleep(0.5 * (attempt + 1))
        raise RuntimeError(f"API call failed after {retries} attempts: {last}")

    def login(self, user: str = DEFAULT_USER, password: str = DEFAULT_PASSWORD) -> None:
        login_token = self.call({"action": "query", "meta": "tokens", "type": "login"})
        result = self.call(
            {
                "action": "login",
                "lgname": user,
                "lgpassword": password,
                "lgtoken": login_token["query"]["tokens"]["logintoken"],
            }
        )
        if result.get("login", {}).get("result") != "Success":
            raise RuntimeError(f"MediaWiki login failed: {result}")
        self._csrf = self.call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]

    @property
    def csrf(self) -> str:
        if self._csrf is None:
            raise RuntimeError("login() first")
        return self._csrf

    def edit_entity(
        self,
        data: dict[str, Any],
        entity_id: str | None = None,
        new: str | None = None,
        clear: bool = False,
    ) -> dict[str, Any]:
        """Create or edit one entity. `clear` REPLACES the entity's content.

        Without it `wbeditentity` merges, so re-running a loader appends a second copy
        of every claim it wrote last time — an idempotent load has to say so explicitly.
        """
        values = {"action": "wbeditentity", "data": json.dumps(data), "token": self.csrf, "bot": "1"}
        if entity_id:
            values["id"] = entity_id
            if clear:
                values["clear"] = "1"
        else:
            values["new"] = new or "item"
        return self.call(values)["entity"]

    def get_entities(self, ids: list[str], props: str = "info|labels|claims") -> dict[str, Any]:
        found: dict[str, Any] = {}
        for start in range(0, len(ids), 50):
            batch = ids[start : start + 50]
            found.update(self.call({"action": "wbgetentities", "ids": "|".join(batch), "props": props}).get("entities", {}))
        return found

    def search_entity(self, label: str, entity_type: str) -> str | None:
        result = self.call(
            {
                "action": "wbsearchentities",
                "search": label,
                "language": "en",
                "type": entity_type,
                "limit": "50",
                "strictlanguage": "1",
            }
        )
        for hit in result.get("search", []):
            if hit.get("label") == label or hit.get("match", {}).get("text") == label:
                return hit["id"]
        return None


class Ontology:
    """Properties and class items, created on demand and reused by label."""

    def __init__(self, wikibase: Wikibase) -> None:
        self.wikibase = wikibase
        self.properties: dict[str, str] = {}
        self.classes: dict[str, str] = {}
        self._lock = threading.Lock()

    def ensure_property(self, label: str, datatype: str) -> str:
        if label in self.properties:
            return self.properties[label]
        existing = self.wikibase.search_entity(label, "property")
        if existing is None:
            entity = self.wikibase.edit_entity(
                {"labels": {"en": {"language": "en", "value": label}}, "datatype": datatype},
                new="property",
            )
            existing = entity["id"]
        self.properties[label] = existing
        return existing

    def ensure_class(self, name: str) -> str:
        if name in self.classes:
            return self.classes[name]
        label = f"pinakes class: {name}"
        existing = self.wikibase.search_entity(label, "item")
        if existing is None:
            entity = self.wikibase.edit_entity(
                {
                    "labels": {"en": {"language": "en", "value": label}},
                    "descriptions": {"en": {"language": "en", "value": f"Canonical node type {name}."}},
                },
                new="item",
            )
            existing = entity["id"]
        self.classes[name] = existing
        return existing


# ── snak value builders ──────────────────────────────────────────────────────

def string_value(value: str) -> dict[str, Any]:
    return {"type": "string", "value": value}


def item_value(entity_id: str) -> dict[str, Any]:
    return {"type": "wikibase-entityid", "value": {"entity-type": "item", "id": entity_id}}


def quantity_value(amount: float | int | str) -> dict[str, Any]:
    text = str(amount)
    signed = text if text.startswith(("+", "-")) else f"+{text}"
    return {"type": "quantity", "value": {"amount": signed, "unit": "1"}}


def coordinate_value(latitude: float, longitude: float) -> dict[str, Any]:
    return {
        "type": "globecoordinate",
        "value": {"latitude": latitude, "longitude": longitude, "precision": 0.0001, "globe": GLOBE_EARTH},
    }


def year_value(year: int) -> dict[str, Any]:
    """A `time` snak at year precision — the Wikibase primitive for 'true at time T'."""
    sign = "-" if year < 0 else "+"
    return {
        "type": "time",
        "value": {
            "time": f"{sign}{abs(year):04d}-00-00T00:00:00Z",
            "timezone": 0,
            "before": 0,
            "after": 0,
            "precision": 9,
            "calendarmodel": CALENDAR_GREGORIAN,
        },
    }


def snak(property_id: str, value: dict[str, Any]) -> dict[str, Any]:
    return {"snaktype": "value", "property": property_id, "datavalue": value}


def claim(
    property_id: str,
    value: dict[str, Any],
    qualifiers: dict[str, list[dict[str, Any]]] | None = None,
    references: list[dict[str, list[dict[str, Any]]]] | None = None,
    rank: str = "normal",
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "mainsnak": snak(property_id, value),
        "type": "statement",
        "rank": rank,
    }
    if qualifiers:
        body["qualifiers"] = {
            prop: [snak(prop, value) for value in values] for prop, values in qualifiers.items()
        }
    if references:
        body["references"] = [
            {"snaks": {prop: [snak(prop, value) for value in values] for prop, values in block.items()}}
            for block in references
        ]
    return body


# ── SPARQL ───────────────────────────────────────────────────────────────────

def sparql(query: str, endpoint: str = DEFAULT_SPARQL, token: str = DEFAULT_TOKEN, timeout: float = 300) -> dict[str, Any]:
    request = urllib.request.Request(
        f"{endpoint}?access-token={urllib.parse.quote(token)}",
        data=query.encode(),
        headers={"Content-Type": "application/sparql-query", "Accept": "application/sparql-results+json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def sparql_rows(query: str, **kwargs: Any) -> list[dict[str, Any]]:
    return sparql(query, **kwargs).get("results", {}).get("bindings", [])
