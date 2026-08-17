"""Small, restartable Wikibase RecentChanges -> QLever updater for local assessment."""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

API_URL = os.environ.get("WIKIBASE_API", "http://wikibase/w/api.php")
QLEVER_URL = os.environ.get("QLEVER_URL", "http://qlever:7019")
QLEVER_TOKEN = os.environ.get("QLEVER_ACCESS_TOKEN", "pinakes-local")
CONCEPT_URI = os.environ.get("WIKIBASE_CONCEPT_URI", "http://localhost:8181").rstrip("/")
POLL_SECONDS = float(os.environ.get("POLL_SECONDS", "2"))
STATE_PATH = Path(os.environ.get("STATE_PATH", "/state/recentchanges.json"))


def request_json(url: str, values: dict[str, str]) -> dict[str, Any]:
    body = urllib.parse.urlencode(values).encode()
    request = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


def api(values: dict[str, str]) -> dict[str, Any]:
    values = {**values, "format": "json", "formatversion": "2"}
    while True:
        try:
            result = request_json(API_URL, values)
            if "error" in result:
                raise RuntimeError(result["error"])
            return result
        except Exception as exc:  # The dependency may still be booting; retry without losing state.
            print(f"updater waiting for MediaWiki: {exc}", flush=True)
            time.sleep(POLL_SECONDS)


def qlever_update(update: str) -> None:
    request = urllib.request.Request(
        f"{QLEVER_URL}?access-token={urllib.parse.quote(QLEVER_TOKEN)}",
        data=update.encode(),
        headers={"Content-Type": "application/sparql-update"},
    )
    while True:
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.status >= 300:
                    raise RuntimeError(f"QLever returned HTTP {response.status}")
            return
        except Exception as exc:
            print(f"updater waiting for QLever: {exc}", flush=True)
            time.sleep(POLL_SECONDS)


def literal(value: str, language: str | None = None, datatype: str | None = None) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r")
    suffix = f"@{language}" if language else f"^^<{datatype}>" if datatype else ""
    return f'"{escaped}"{suffix}'


def value_term(value: dict[str, Any]) -> str | None:
    datatype = value.get("datatype")
    raw = value.get("value")
    if datatype == "wikibase-entityid" and isinstance(raw, dict):
        entity_id = raw.get("id")
        return f"<{CONCEPT_URI}/entity/{entity_id}>" if entity_id else None
    if datatype == "string" and isinstance(raw, str):
        return literal(raw)
    if datatype == "time" and isinstance(raw, dict):
        return literal(str(raw.get("time", "")), datatype="http://www.w3.org/2001/XMLSchema#dateTime")
    if isinstance(raw, str):
        return literal(raw)
    return None


def entity_triples(entity: dict[str, Any]) -> list[str]:
    entity_id = entity["id"]
    subject = f"<{CONCEPT_URI}/entity/{entity_id}>"
    triples: list[str] = []
    for field, predicate in (("labels", "<http://www.w3.org/2000/01/rdf-schema#label>"), ("descriptions", "<http://schema.org/description>")):
        for language, text in entity.get(field, {}).items():
            triples.append(f"{subject} {predicate} {literal(text['value'], language)} .")
    for language, aliases in entity.get("aliases", {}).items():
        for alias in aliases:
            triples.append(f"{subject} <http://www.w3.org/2004/02/skos/core#altLabel> {literal(alias['value'], language)} .")
    for property_id, claims in entity.get("claims", {}).items():
        predicate = f"<http://www.wikidata.org/prop/direct/{property_id}>"
        for claim in claims:
            mainsnak = claim.get("mainsnak", {})
            term = value_term(mainsnak.get("datavalue", {})) if mainsnak.get("snaktype") == "value" else None
            if term:
                triples.append(f"{subject} {predicate} {term} .")
    return triples


def load_state() -> int:
    try:
        return int(json.loads(STATE_PATH.read_text())["rcid"])
    except (FileNotFoundError, KeyError, ValueError, json.JSONDecodeError):
        return 0


def save_state(rcid: int) -> None:
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = STATE_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps({"rcid": rcid}) + "\n")
    temporary.replace(STATE_PATH)


def poll() -> None:
    last_rcid = load_state()
    print(f"updater started at rcid={last_rcid}; endpoint={QLEVER_URL}", flush=True)
    while True:
        changes = api({"action": "query", "list": "recentchanges", "rcnamespace": "120", "rctype": "new|edit", "rcprop": "ids|title|timestamp", "rclimit": "100", "rcdir": "older"}).get("query", {}).get("recentchanges", [])
        pending = [change for change in changes if int(change["rcid"]) > last_rcid]
        for change in reversed(pending):
            title = change.get("title", "")
            entity_id = title.removeprefix("Item:")
            if not entity_id.startswith("Q") or not entity_id[1:].isdigit():
                last_rcid = max(last_rcid, int(change["rcid"]))
                save_state(last_rcid)
                continue
            entity = api({"action": "wbgetentities", "ids": entity_id, "props": "info|labels|descriptions|aliases|claims", "languages": "*"}).get("entities", {}).get(entity_id)
            if not entity or "missing" in entity:
                continue
            triples = entity_triples(entity)
            if triples:
                update = f"DELETE WHERE {{ <{CONCEPT_URI}/entity/{entity_id}> ?p ?o }}; INSERT DATA {{ {' '.join(triples)} }}"
                qlever_update(update)
                print(f"updated {entity_id} rcid={change['rcid']} triples={len(triples)}", flush=True)
            last_rcid = max(last_rcid, int(change["rcid"]))
            save_state(last_rcid)
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    poll()
