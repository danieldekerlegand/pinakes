"""Small, restartable Wikibase RecentChanges -> QLever updater for local assessment.

It projects the **full** Wikibase statement model, not just truthy triples: every
statement gets a statement node carrying its rank, its qualifiers and its reference
blocks, exactly as Wikidata's own RDF dump does. US-2 needs that — "true at time T,
in place P, per source S, outranked by a competing claim" is unaskable over `wdt:`
triples alone.

The projection itself lives in `wikibase_rdf.py`, shared with the bulk exporter.
"""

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
BATCH_ENTITIES = int(os.environ.get("BATCH_ENTITIES", "50"))
STATE_PATH = Path(os.environ.get("STATE_PATH", "/state/recentchanges.json"))


from wikibase_rdf import NS_ENTITY, WB, entity_triples, iri  # noqa: E402


def request_json(url: str, values: dict[str, str]) -> dict[str, Any]:
    body = urllib.parse.urlencode(values).encode()
    request = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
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


def qlever(body: str, content_type: str, accept: str = "application/sparql-results+json") -> dict[str, Any]:
    request = urllib.request.Request(
        f"{QLEVER_URL}?access-token={urllib.parse.quote(QLEVER_TOKEN)}",
        data=body.encode(),
        headers={"Content-Type": content_type, "Accept": accept},
    )
    while True:
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                payload = response.read()
            return json.loads(payload) if payload else {}
        except Exception as exc:
            print(f"updater waiting for QLever: {exc}", flush=True)
            time.sleep(POLL_SECONDS)


def qlever_update(update: str) -> None:
    qlever(update, "application/sparql-update", accept="*/*")


def existing_statement_nodes(entity_ids: list[str]) -> list[str]:
    """The statement nodes QLever currently holds for a batch of entities.

    A blind `DELETE WHERE { <e> ?p ?st . ?st ?sp ?so }` would follow `wdt:` triples
    into *other entities* and delete their data, so re-projection has to know which
    objects are statement nodes. Their `wikibase:rank` triple is what identifies one.
    One query per batch rather than per entity: on a bulk import the round trips, not
    the deletes, are the cost.
    """
    subjects = " ".join(iri(NS_ENTITY + entity_id) for entity_id in entity_ids)
    query = (
        f"SELECT ?st WHERE {{ VALUES ?entity {{ {subjects} }} "
        f"?entity ?p ?st . ?st {iri(WB + 'rank')} ?rank }}"
    )
    result = qlever(query, "application/sparql-query")
    return [binding["st"]["value"] for binding in result.get("results", {}).get("bindings", [])]


def project(entities: list[dict[str, Any]]) -> int:
    """Re-project a batch of entities as one atomic SPARQL update."""
    triples: list[str] = []
    for entity in entities:
        triples.extend(entity_triples(entity))
    if not triples:
        return 0
    entity_ids = [entity["id"] for entity in entities]
    clauses = [f"DELETE WHERE {{ {iri(node)} ?p ?o }}" for node in existing_statement_nodes(entity_ids)]
    clauses.extend(f"DELETE WHERE {{ {iri(NS_ENTITY + entity_id)} ?p ?o }}" for entity_id in entity_ids)
    clauses.append("INSERT DATA { " + " ".join(triples) + " }")
    qlever_update(" ; ".join(clauses))
    return len(triples)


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


def pending_changes(last_rcid: int) -> list[dict[str, Any]]:
    """Every entity change newer than the checkpoint, oldest first — paged.

    Asking for the *newest* 100 changes and discarding the rest silently drops work
    the moment a bulk import outruns the updater, which is precisely when it matters.
    Paging forward from the checkpoint cannot lose a change no matter how far behind
    the updater falls.
    """
    changes: list[dict[str, Any]] = []
    values = {
        "action": "query",
        "list": "recentchanges",
        # Items (120) AND properties (122). Watching items alone leaves every property
        # entity unprojected — a gap invisible from inside the incremental path, and
        # found only by diffing its store against the bulk export.
        "rcnamespace": "120|122",
        "rctype": "new|edit",
        "rcprop": "ids|title|timestamp",
        "rclimit": "500",
        "rcdir": "newer",
    }
    while True:
        result = api(values)
        changes.extend(
            change
            for change in result.get("query", {}).get("recentchanges", [])
            if int(change["rcid"]) > last_rcid
        )
        continuation = result.get("continue", {}).get("rccontinue")
        if not continuation:
            return changes
        values = {**values, "rccontinue": continuation}


def poll() -> None:
    last_rcid = load_state()
    print(f"updater started at rcid={last_rcid}; endpoint={QLEVER_URL}", flush=True)
    while True:
        pending = pending_changes(last_rcid)
        if pending:
            print(f"updater backlog={len(pending)} from rcid={last_rcid}", flush=True)
        # One `wbgetentities` call per batch rather than per change: the API round trip,
        # not the SPARQL update, is what a bulk import makes expensive.
        for start in range(0, len(pending), BATCH_ENTITIES):
            batch = pending[start : start + BATCH_ENTITIES]
            wanted: dict[str, int] = {}
            for change in batch:
                entity_id = change.get("title", "").removeprefix("Item:").removeprefix("Property:")
                if entity_id[:1] in {"Q", "P"} and entity_id[1:].isdigit():
                    wanted[entity_id] = max(wanted.get(entity_id, 0), int(change["rcid"]))
            if wanted:
                entities = api(
                    {
                        "action": "wbgetentities",
                        "ids": "|".join(wanted),
                        "props": "info|labels|descriptions|aliases|claims",
                        "languages": "*",
                    }
                ).get("entities", {})
                present = [
                    entities[entity_id]
                    for entity_id in wanted
                    if entities.get(entity_id) and "missing" not in entities[entity_id]
                ]
                if present:
                    count = project(present)
                    print(f"updated {len(present)} entities triples={count}", flush=True)
            last_rcid = max([last_rcid] + [int(change["rcid"]) for change in batch])
            save_state(last_rcid)
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    poll()
