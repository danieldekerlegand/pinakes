"""The Wikidata query `scripts/` sends through the engine's HTTP client."""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path
from urllib.parse import parse_qs

import pytest
from urllib3.exceptions import MaxRetryError, ProxyError

from pinakes_engine.acquire.http import HttpClient, HttpResponse, RequestsTransport
from pinakes_engine.acquire.wdqs import bindings

ROWS = '{"results": {"bindings": [{"item": {"value": "Q1"}}]}}'


class FakeTransport:
    def __init__(self, *answers: tuple[int, str]) -> None:
        self.answers = list(answers)
        self.bodies: list[str | None] = []

    def request(
        self,
        method: str,
        url: str,
        *,
        params: Mapping[str, str] | None,
        headers: Mapping[str, str],
        timeout: float,
        body: str | None = None,
    ) -> HttpResponse:
        self.bodies.append(body)
        status, text = self.answers.pop(0)
        return HttpResponse(url, status, text, {})


def _client(tmp_path: Path, transport: FakeTransport) -> HttpClient:
    return HttpClient(
        cache_dir=tmp_path, transport=transport, max_retries=1, sleep=lambda _: None
    )


def test_a_query_is_posted_and_a_busy_server_asked_again(tmp_path: Path) -> None:
    transport = FakeTransport((429, "slow down"), (200, ROWS))
    query = 'SELECT ?item { ?item rdfs:label "Ōkami & co"@en }'
    assert bindings(_client(tmp_path, transport), query) == [{"item": {"value": "Q1"}}]
    assert [parse_qs(body or "") for body in transport.bodies] == [
        {"query": [query]},
        {"query": [query]},
    ]


def test_an_unanswered_query_is_an_error_and_not_no_rows(tmp_path: Path) -> None:
    transport = FakeTransport((500, "timeout"), (500, "timeout"))
    with pytest.raises(RuntimeError, match="HTTP 500: timeout"):
        bindings(_client(tmp_path, transport), "SELECT 1")


def test_a_host_that_cannot_be_reached_is_given_up_on() -> None:
    adapter = RequestsTransport()._session.get_adapter("https://example.org/")
    retries = adapter.max_retries  # type: ignore[attr-defined]
    refused = ProxyError("refused", OSError("403"))
    for _ in range(3):
        retries = retries.increment("POST", "/", error=refused)
    with pytest.raises(MaxRetryError):
        retries.increment("POST", "/", error=refused)
