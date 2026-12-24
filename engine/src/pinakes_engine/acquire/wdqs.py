"""``python -m pinakes_engine.acquire.wdqs`` — one Wikidata query for `scripts/`.

Reads a SPARQL query on stdin and prints its bindings as JSON, sent through the same
:class:`~pinakes_engine.acquire.http.HttpClient` as every adapter. The query is posted,
because the ones `scripts/` sends name hundreds of ids and overrun a URL.
"""

from __future__ import annotations

import json
import sys
import tempfile
from typing import Any
from urllib.parse import urlencode

from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.acquire.wikidata import WIKIDATA_SPARQL_ENDPOINT

#: The query service gives up after 60 seconds; wait a little longer than it does.
TIMEOUT_SECONDS = 90.0


def bindings(client: HttpClient, query: str) -> list[dict[str, Any]]:
    """The result rows of *query*, or ``RuntimeError`` if it was not answered."""
    response = client.post(
        WIKIDATA_SPARQL_ENDPOINT,
        body=urlencode({"query": query}),
        content_type="application/x-www-form-urlencoded",
        headers={"Accept": "application/sparql-results+json"},
    )
    if response.status_code != 200:
        raise RuntimeError(
            f"Wikidata answered HTTP {response.status_code}: {response.text[:160]}"
        )
    rows: list[dict[str, Any]] = json.loads(response.text)["results"]["bindings"]
    return rows


def main() -> None:
    with tempfile.TemporaryDirectory() as unused_cache:
        client = HttpClient(
            cache_dir=unused_cache, timeout=TIMEOUT_SECONDS, backoff_factor=3.0
        )
        json.dump(bindings(client, sys.stdin.read()), sys.stdout)


if __name__ == "__main__":
    main()
