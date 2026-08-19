"""Create/read one item through MediaWiki and QLever for the US-1 smoke test."""

from __future__ import annotations

import argparse
import json
import time
import urllib.parse
import urllib.request
import http.cookiejar

API = "http://localhost:8181/w/api.php"
OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
SPARQL = "http://localhost:7019"
TOKEN = "pinakes-local"
CONCEPT = "http://localhost:8181"


def call(values: dict[str, str]) -> dict:
    values = {**values, "format": "json", "formatversion": "2"}
    request = urllib.request.Request(API, data=urllib.parse.urlencode(values).encode())
    with OPENER.open(request, timeout=20) as response:
        result = json.load(response)
    if "error" in result:
        raise RuntimeError(result["error"])
    return result


def token(token_type: str) -> str:
    return call({"action": "query", "meta": "tokens", "type": token_type})["query"]["tokens"][f"{token_type}token"]


def create_item(label: str) -> tuple[str, float]:
    login_token = token("login")
    login = call({"action": "login", "lgname": "Admin", "lgpassword": "pinakes-local-admin", "lgtoken": login_token})
    if login.get("login", {}).get("result") != "Success":
        raise RuntimeError(f"MediaWiki login failed: {login}")
    csrf = token("csrf")
    started = time.monotonic()
    result = call({"action": "wbeditentity", "new": "item", "data": json.dumps({"labels": {"en": {"language": "en", "value": label}}}), "token": csrf})
    entity_id = result["entity"]["id"]
    return entity_id, started


def read_api(entity_id: str) -> str:
    result = call({"action": "wbgetentities", "ids": entity_id, "props": "labels"})
    return result["entities"][entity_id]["labels"]["en"]["value"]


def read_sparql(entity_id: str) -> str | None:
    query = f"SELECT ?label WHERE {{ <{CONCEPT}/entity/{entity_id}> <http://www.w3.org/2000/01/rdf-schema#label> ?label }}"
    request = urllib.request.Request(
        f"{SPARQL}?access-token={TOKEN}",
        data=query.encode(),
        headers={"Content-Type": "application/sparql-query", "Accept": "application/sparql-results+json"},
    )
    with OPENER.open(request, timeout=20) as response:
        result = json.load(response)
    bindings = result.get("results", {}).get("bindings", [])
    return bindings[0]["label"]["value"] if bindings else None


def wait_for_sparql(entity_id: str, timeout: float) -> float:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if read_sparql(entity_id):
                return time.monotonic()
        except Exception:
            pass
        time.sleep(1)
    raise TimeoutError(f"{entity_id} did not reach QLever within {timeout:.0f}s")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--label", default="Pinakes US-1 smoke item")
    parser.add_argument("--wait-id", help="Wait for an already-created item instead of creating one")
    parser.add_argument("--api-only", action="store_true")
    parser.add_argument("--timeout", type=float, default=90)
    args = parser.parse_args()

    if args.wait_id:
        entity_id, started = args.wait_id, time.monotonic()
    else:
        entity_id, started = create_item(args.label)
    api_label = read_api(entity_id)
    if args.api_only:
        print(json.dumps({"entity": entity_id, "api_label": api_label, "api_elapsed_seconds": round(time.monotonic() - started, 3)}))
        return
    visible_at = wait_for_sparql(entity_id, args.timeout)
    print(json.dumps({"entity": entity_id, "api_label": api_label, "sparql_label": read_sparql(entity_id), "updater_lag_seconds": round(visible_at - started, 3)}))


if __name__ == "__main__":
    main()
