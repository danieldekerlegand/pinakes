"""DBpedia SPARQL adapter for cultural influence statements.

DBpedia's ``dbo:influencedBy`` statements (and the narrower ``dbo:inspiredBy``
form selected by a category query) express the same forward relation as
Wikidata's ``P737``.  The adapter keeps the source query and DBpedia subject URI
in provenance while lifting Wikidata ``owl:sameAs`` bindings into the canonical
fields consumed by the genetic linker.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterator, Mapping
from datetime import UTC, datetime
from typing import Any

from pinakes_engine.acquire.adapters import SourceAdapter
from pinakes_engine.acquire.categories import CategorySpec
from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.confidence import confidence_for

#: The public DBpedia SPARQL endpoint.
DBPEDIA_SPARQL_ENDPOINT = "https://dbpedia.org/sparql"
#: DBpedia's dataset licence, which must remain attached to every record.
DBPEDIA_LICENSE = "CC-BY-SA-3.0"
#: Stable source token used in acquisition provenance.
DBPEDIA_SOURCE = "dbpedia"
#: Adapter id used by ``source.params.adapter`` and ``source.type``.
DBPEDIA_SPARQL_ADAPTER = "dbpedia-sparql"
DEFAULT_DBPEDIA_CONFIDENCE = confidence_for("inferred")
# Backward-compatible spelling for callers that mirror the class name.
DEFAULT_DBpedia_CONFIDENCE = DEFAULT_DBPEDIA_CONFIDENCE

_QID_RE = re.compile(r"(?:/|^)(Q\d+)$")


class DBpediaSparqlError(RuntimeError):
    """Raised when a DBpedia SPARQL response cannot be read."""


# Bindings used by the shipped category.  The fallback names keep the adapter
# useful for compact queries and recorded fixtures without source-specific code.
_SUBJECT_VARS = ("subject", "item", "sub")
_OBJECT_VARS = ("influencedBy", "influenced", "object", "obj", "target")
_SUBJECT_QID_VARS = ("subjectQid", "subject_qid", "itemQid", "item_qid")
_OBJECT_QID_VARS = (
    "influencedByQid",
    "influenced_by_qid",
    "objectQid",
    "object_qid",
    "targetQid",
)
_SUBJECT_LABEL_VARS = ("subjectLabel", "itemLabel", "label")


def _utc_now() -> datetime:
    return datetime.now(UTC)


class DBpediaSparqlAdapter(SourceAdapter):
    """Run a DBpedia SPARQL query and yield canonicalizable raw records.

    A query should bind the influenced entity as ``?subject`` and its influence
    target as ``?influencedBy``.  It may also bind Wikidata ``owl:sameAs`` URIs as
    ``?subjectQid`` and ``?influencedByQid``.  Those two bindings become
    ``wikidata_qid`` and ``influenced_by_qid``, respectively, which lets the
    existing genetic linker reconcile the DBpedia statement with the curated
    Wikidata node set.
    """

    name = DBPEDIA_SPARQL_ADAPTER
    source_type = DBPEDIA_SPARQL_ADAPTER

    def __init__(
        self,
        http: HttpClient,
        *,
        endpoint: str = DBPEDIA_SPARQL_ENDPOINT,
        confidence: float = DEFAULT_DBPEDIA_CONFIDENCE,
        license: str = DBPEDIA_LICENSE,
        now: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._http = http
        self._endpoint = endpoint
        self._confidence = confidence
        self._license = license
        self._now = now

    def fetch(self, category_spec: CategorySpec) -> Iterator[RawRecord]:
        """Yield one record per DBpedia influence binding."""
        query = category_spec.source.query
        if not query or not query.strip():
            raise DBpediaSparqlError(
                f"category {category_spec.id!r} has no source.query to run "
                "against DBpedia"
            )
        params = category_spec.source.params
        endpoint = params.get("endpoint") or self._endpoint
        response = self._http.get(endpoint, {"query": query, "format": "json"})
        if response.status_code >= 400:
            raise DBpediaSparqlError(
                f"DBpedia SPARQL request failed with status {response.status_code}"
            )
        try:
            payload: Any = json.loads(response.text)
        except json.JSONDecodeError as exc:
            raise DBpediaSparqlError(
                f"DBpedia SPARQL returned a non-JSON body: {exc}"
            ) from exc
        if not isinstance(payload, dict):
            raise DBpediaSparqlError("DBpedia SPARQL response must be a JSON object")
        results = payload.get("results")
        bindings = results.get("bindings") if isinstance(results, dict) else None
        if not isinstance(bindings, list):
            raise DBpediaSparqlError(
                "DBpedia SPARQL response has no results.bindings list"
            )
        retrieved_at = self._now().isoformat()
        return self._iter_records(bindings, query, retrieved_at, params)

    def _iter_records(
        self,
        bindings: list[Any],
        query: str,
        retrieved_at: str,
        params: Mapping[str, str],
    ) -> Iterator[RawRecord]:
        for row in bindings:
            if not isinstance(row, dict):
                continue
            subject_uri = _first_cell(
                row, params.get("subject_var"), _SUBJECT_VARS
            )
            object_uri = _first_cell(row, params.get("object_var"), _OBJECT_VARS)
            if not subject_uri or not object_uri:
                continue
            fields = {
                variable: cell["value"]
                for variable, cell in row.items()
                if isinstance(variable, str)
                and isinstance(cell, dict)
                and isinstance(cell.get("value"), str)
            }
            subject_qid = _qid_from_row(
                row, params.get("subject_qid_var"), _SUBJECT_QID_VARS
            ) or _extract_qid(subject_uri)
            object_qid = _qid_from_row(
                row, params.get("object_qid_var"), _OBJECT_QID_VARS
            ) or _extract_qid(object_uri)
            if subject_qid:
                fields["wikidata_qid"] = subject_qid
            if object_qid:
                fields["influenced_by_qid"] = object_qid
            label = _first_cell(
                row, params.get("subject_label_var"), _SUBJECT_LABEL_VARS
            )
            if label:
                fields["name"] = label
            elif "name" not in fields:
                fields["name"] = _resource_name(subject_uri)
            fields["dbpedia_subject"] = subject_uri
            fields["dbpedia_influenced_by"] = object_uri
            yield RawRecord(
                fields=fields,
                provenance=Provenance(
                    source=params.get("source") or DBPEDIA_SOURCE,
                    source_url=subject_uri,
                    source_query=query,
                    retrieved_at=retrieved_at,
                    confidence=_confidence_param(params, self._confidence),
                    license=params.get("license") or self._license,
                ),
            )


def _first_cell(
    row: Mapping[str, Any], preferred: str | None, fallback: tuple[str, ...]
) -> str:
    names = (preferred, *fallback) if preferred else fallback
    for name in names:
        if not name:
            continue
        cell = row.get(name)
        if isinstance(cell, dict):
            value = cell.get("value")
            if isinstance(value, str):
                return value
    return ""


def _qid_from_row(
    row: Mapping[str, Any], preferred: str | None, fallback: tuple[str, ...]
) -> str | None:
    return _extract_qid(_first_cell(row, preferred, fallback))


def _extract_qid(value: str) -> str | None:
    match = _QID_RE.search(value.rstrip("/"))
    return match.group(1) if match else None


def _resource_name(uri: str) -> str:
    """Use a readable DBpedia local name when a query omits labels."""
    return uri.rstrip("/").rsplit("/", 1)[-1].replace("_", " ")


def _confidence_param(params: Mapping[str, str], default: float) -> float:
    raw = params.get("confidence")
    if raw is None:
        return default
    try:
        return float(raw)
    except ValueError as exc:
        raise DBpediaSparqlError(
            f"source.params.confidence must be a number, got {raw!r}"
        ) from exc


# PEP 8-friendly aliases for callers that spell the source name differently.
DbpediaSparqlAdapter = DBpediaSparqlAdapter
DbpediaSparqlError = DBpediaSparqlError
