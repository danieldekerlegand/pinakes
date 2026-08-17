"""Reusable adapter for local CLDF StructureDataset and Wordlist releases.

A CLDF release is a small relational dataset rather than one flat table: a
language table is referenced by a parameter/concept table and a values/forms
table.  This adapter resolves those references from the release metadata and
emits the same ``RawRecord`` shape as the other acquisition adapters.  The
category spec controls the release path, emitted table rows, field mappings,
provenance, and licence; a new dataset therefore needs no Python module.
"""

from __future__ import annotations

import csv
import io
import json
import logging
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pinakes_engine.acquire.adapters import SourceAdapter
from pinakes_engine.acquire.categories import CategorySpec
from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.confidence import confidence_for

#: Adapter id used by ``source.params.adapter``.
CLDF_DUMP_ADAPTER = "cldf-dump"
#: The CLDF metadata filename used when a release directory is supplied.
DEFAULT_METADATA = "cldf-metadata.json"
#: The explicit source format for a GeoJSON feature collection.
GEOJSON_FORMAT = "geojson"
#: The default prior for a published, curated dataset.
DEFAULT_CLDF_CONFIDENCE = confidence_for("curated-verified")

logger = logging.getLogger(__name__)


@dataclass
class CLDFReadStats:
    """Running counts gathered while reading a CLDF release."""

    records: int = 0
    skipped: int = 0


class CLDFDumpError(RuntimeError):
    """Raised when a CLDF release is missing or cannot be interpreted."""


# A few CLDF publishers use the spelling ``Cldf`` in Python-facing names.  Keep
# the aliases small and explicit while the registry uses the stable kebab-case id.
CldfDumpError = CLDFDumpError


def _utc_now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class _Table:
    role: str
    path: Path
    rows: tuple[dict[str, str], ...]


class CLDFDumpAdapter(SourceAdapter):
    """Read a local CLDF release and yield canonicalizable source records.

    ``source.query`` (or ``source.params.path``) may point at the release
    directory, its ``cldf-metadata.json``, or any table in the release.  The
    optional ``metadata`` parameter names a metadata file explicitly.  CLDF
    metadata identifies the tables, so paths remain portable across releases.

    Relevant spec parameters are:

    * ``records`` — ``values`` (the default when a value table exists),
      ``languages``, or ``both``;
    * ``languages_table`` / ``parameters_table`` / ``values_table`` — table
      basenames when metadata contains more than one candidate;
    * ``field.<canonical>`` — explicit mappings for either emitted row kind;
    * ``language_field.<canonical>`` — mappings used only for language rows;
    * ``license``, ``source``, ``confidence``, ``id_column``, and
      ``url_template`` — provenance controls shared with the tabular adapter;
    * ``format: geojson`` — read a GeoJSON FeatureCollection instead of CLDF
      tables.  Feature properties are treated as row columns and Polygon /
      MultiPolygon geometry is retained as a canonical JSON ``geometry`` field.

    Standard CLDF column names are inferred when mappings are omitted.  Value
    rows are enriched from their referenced language and parameter rows, so a
    normalizer receives ``language_code``, ``lang``, ``parent_code``, and a
    stable ``name`` without source-specific code.
    """

    name = CLDF_DUMP_ADAPTER
    source_type = "dump"

    def __init__(
        self,
        *,
        confidence: float = DEFAULT_CLDF_CONFIDENCE,
        now: Callable[[], datetime] = _utc_now,
        stats: CLDFReadStats | None = None,
    ) -> None:
        self._confidence = confidence
        self._now = now
        self.stats = stats if stats is not None else CLDFReadStats()

    def fetch(self, category_spec: CategorySpec) -> Iterator[RawRecord]:
        params = category_spec.source.params
        raw_path = (category_spec.source.query or params.get("path") or "").strip()
        if not raw_path:
            raise CLDFDumpError(
                f"category {category_spec.id!r} has no CLDF release path "
                "(source.query or source.params.path) to read"
            )

        raw_source_path = Path(raw_path)
        if _is_geojson_source(raw_source_path, params):
            yield from self._geojson_records(raw_source_path, params)
            return

        metadata_path = _metadata_path(raw_source_path, params)
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        except OSError as exc:
            raise CLDFDumpError(
                f"cannot read CLDF metadata {metadata_path}: {exc}"
            ) from exc
        except json.JSONDecodeError as exc:
            raise CLDFDumpError(
                f"CLDF metadata {metadata_path} is not valid JSON: {exc}"
            ) from exc
        if not isinstance(metadata, dict):
            raise CLDFDumpError("CLDF metadata must be a JSON object")

        tables = _load_tables(metadata_path, metadata, params, stats=self.stats)
        language = tables.get("languages")
        values = tables.get("values")
        parameters = tables.get("parameters")
        if language is None:
            raise CLDFDumpError("CLDF release has no languages table")

        language_by_id = _index_rows(language.rows, params.get("language_id_column"))
        parameter_by_id = (
            _index_rows(parameters.rows, params.get("parameter_id_column"))
            if parameters is not None
            else {}
        )
        mode = _record_mode(params, values is not None)
        license_ = params.get("license") or _metadata_license(metadata)
        source_name = params.get("source") or "cldf"
        confidence = _confidence_param(params, self._confidence)
        retrieved_at = self._now().isoformat()
        source_query = raw_path
        url_template = params.get("url_template")

        if mode in {"languages", "both"}:
            yield from self._language_records(
                language,
                source_name=source_name,
                source_query=source_query,
                license_=license_,
                confidence=confidence,
                retrieved_at=retrieved_at,
                id_column=params.get("id_column"),
                url_template=url_template,
                params=params,
            )
        if mode in {"values", "both"}:
            if values is None:
                raise CLDFDumpError(
                    "records mode requires a CLDF values/forms table"
                )
            yield from self._value_records(
                values,
                language_by_id,
                parameter_by_id,
                source_name=source_name,
                source_query=source_query,
                license_=license_,
                confidence=confidence,
                retrieved_at=retrieved_at,
                id_column=params.get("id_column"),
                url_template=url_template,
                params=params,
            )

    def _geojson_records(
        self, path: Path, params: Mapping[str, str]
    ) -> Iterator[RawRecord]:
        """Read language range features through the shared dump adapter.

        GeoJSON is intentionally handled as a format of this adapter rather than
        as a source-specific class: a new boundary release only changes its
        category spec's path, field mappings, provenance, and licence.  The
        geometry remains in ``fields`` so the canonical mapper preserves it in
        its overflow JSON while ``language_code`` / ``lang`` provide the
        glottocode / ISO attachment keys.
        """
        geojson_path = _geojson_path(path, params)
        try:
            document = json.loads(geojson_path.read_text(encoding="utf-8"))
        except OSError as exc:
            raise CLDFDumpError(
                f"cannot read GeoJSON source {geojson_path}: {exc}"
            ) from exc
        except json.JSONDecodeError as exc:
            raise CLDFDumpError(
                f"GeoJSON source {geojson_path} is not valid JSON: {exc}"
            ) from exc

        features = _geojson_features(document)
        license_ = params.get("license") or _geojson_license(document)
        source_name = params.get("source") or "geojson"
        confidence = _confidence_param(params, self._confidence)
        retrieved_at = self._now().isoformat()
        source_query = str(path)
        url_template = params.get("url_template")
        mappings = _mappings(params, "field.")

        for index, feature in enumerate(features, start=1):
            if not isinstance(feature, dict):
                _skip_geojson_feature(index, "feature is not an object", self.stats)
                continue
            geometry = feature.get("geometry")
            if not _is_range_geometry(geometry):
                _skip_geojson_feature(
                    index,
                    "geometry is not a Polygon or MultiPolygon",
                    self.stats,
                )
                continue
            properties = feature.get("properties")
            if not isinstance(properties, dict):
                properties = {}
            feature_id = _json_scalar(
                feature.get("id")
                or properties.get("id")
                or properties.get("ID")
                or f"feature-{index}"
            )
            source_row = {
                str(key): _json_value(value)
                for key, value in properties.items()
                if value is not None
            }
            source_row["id"] = feature_id
            source_row["geometry"] = json.dumps(
                geometry, ensure_ascii=False, separators=(",", ":")
            )
            fields = _copy_nonempty(source_row)
            _apply_mapping(fields, source_row, mappings)
            _infer(
                fields,
                source_row,
                "name",
                "name",
                "Name",
                "language_name",
                "language",
                "label",
                "id",
            )
            _infer(
                fields,
                source_row,
                "language_code",
                "glottocode",
                "Glottocode",
                "glotto_code",
                "language_code",
            )
            _infer(
                fields,
                source_row,
                "lang",
                "iso639_3",
                "iso639-3",
                "ISO639P3code",
                "iso_code",
            )
            if "language_code" not in fields and "lang" in fields:
                fields["language_code"] = fields["lang"]
            if "name" not in fields:
                fields["name"] = feature_id
            self.stats.records += 1
            yield RawRecord(
                fields=fields,
                provenance=self._provenance(
                    source_name,
                    _record_url(feature_id, url_template, geojson_path),
                    source_query,
                    retrieved_at,
                    confidence,
                    license_,
                ),
            )

    def _language_records(
        self,
        table: _Table,
        *,
        source_name: str,
        source_query: str,
        license_: str | None,
        confidence: float,
        retrieved_at: str,
        id_column: str | None,
        url_template: str | None,
        params: Mapping[str, str],
    ) -> Iterator[RawRecord]:
        for row in table.rows:
            fields = _language_fields(row, params)
            if not fields:
                continue
            row_id = _value(row, id_column or params.get("language_id_column"))
            if not row_id:
                row_id = _first_value(row, "ID", "id")
            yield RawRecord(
                fields=fields,
                provenance=self._provenance(
                    source_name,
                    _record_url(row_id, url_template, table.path),
                    source_query,
                    retrieved_at,
                    confidence,
                    license_,
                ),
            )

    def _value_records(
        self,
        table: _Table,
        language_by_id: Mapping[str, dict[str, str]],
        parameter_by_id: Mapping[str, dict[str, str]],
        *,
        source_name: str,
        source_query: str,
        license_: str | None,
        confidence: float,
        retrieved_at: str,
        id_column: str | None,
        url_template: str | None,
        params: Mapping[str, str],
    ) -> Iterator[RawRecord]:
        for row in table.rows:
            language_id = _first_value(
                row,
                params.get("value_language_column"),
                "Language_ID",
                "LanguageID",
                "Language",
            )
            parameter_id = _first_value(
                row,
                params.get("value_parameter_column"),
                "Parameter_ID",
                "ParameterID",
                "Parameter",
                "Concept_ID",
            )
            language = language_by_id.get(language_id, {})
            parameter = parameter_by_id.get(parameter_id, {})
            fields = _value_fields(row, language, parameter, params)
            if not fields:
                continue
            row_id = _value(row, id_column or params.get("value_id_column"))
            if not row_id:
                row_id = _first_value(row, "ID", "id", language_id)
            yield RawRecord(
                fields=fields,
                provenance=self._provenance(
                    source_name,
                    _record_url(row_id, url_template, table.path),
                    source_query,
                    retrieved_at,
                    confidence,
                    license_,
                ),
            )

    def _provenance(
        self,
        source: str,
        source_url: str,
        source_query: str,
        retrieved_at: str,
        confidence: float,
        license_: str | None,
    ) -> Provenance:
        return Provenance(
            source=source,
            source_url=source_url,
            source_query=source_query,
            retrieved_at=retrieved_at,
            confidence=confidence,
            license=license_,
        )


# PEP 8-friendly alias for callers that do not use the acronym spelling.
CldfDumpAdapter = CLDFDumpAdapter


def _is_geojson_source(path: Path, params: Mapping[str, str]) -> bool:
    """Return whether *path* should be read as GeoJSON rather than CLDF."""
    format_ = (params.get("format") or "").strip().casefold()
    return format_ == GEOJSON_FORMAT or path.suffix.casefold() == ".geojson"


def _geojson_path(path: Path, params: Mapping[str, str]) -> Path:
    """Resolve a GeoJSON file from a file or a release directory."""
    if path.is_file():
        return path
    root = path if path.is_dir() else path.parent
    configured = params.get("geojson_file") or params.get("file")
    if configured:
        candidate = Path(configured)
        return candidate if candidate.is_absolute() else root / candidate
    matches = sorted(root.glob("*.geojson"))
    if not matches and params.get("format", "").casefold() == GEOJSON_FORMAT:
        matches = sorted(
            candidate
            for candidate in root.glob("*.json")
            if candidate.name != DEFAULT_METADATA
        )
    if len(matches) == 1:
        return matches[0]
    if not matches:
        raise CLDFDumpError(f"no GeoJSON file found in {root}")
    raise CLDFDumpError(
        f"multiple GeoJSON files found in {root}; set source.params.geojson_file"
    )


def _geojson_features(document: object) -> list[object]:
    """Extract features from a GeoJSON FeatureCollection or single Feature."""
    if isinstance(document, dict):
        if document.get("type") == "FeatureCollection":
            features = document.get("features")
            if isinstance(features, list):
                return features
        if document.get("type") == "Feature":
            return [document]
    raise CLDFDumpError("GeoJSON source must be a FeatureCollection or Feature")


def _geojson_license(document: object) -> str | None:
    """Read a document-level licence when the category does not override it."""
    if isinstance(document, Mapping):
        return _metadata_license(document)
    return None


def _is_range_geometry(value: object) -> bool:
    """Accept only GeoJSON polygon geometries suitable for a language range."""
    return (
        isinstance(value, Mapping)
        and value.get("type") in {"Polygon", "MultiPolygon"}
        and isinstance(value.get("coordinates"), list)
        and bool(value["coordinates"])
    )


def _json_value(value: object) -> str:
    """Encode a GeoJSON property as the string shape used by ``RawRecord``."""
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _json_scalar(value: object) -> str:
    """Convert a feature id to a stable scalar string."""
    if isinstance(value, str):
        return value.strip()
    return _json_value(value)


def _skip_geojson_feature(index: int, reason: str, stats: CLDFReadStats) -> None:
    """Count and report a malformed GeoJSON feature without aborting the dump."""
    stats.skipped += 1
    logger.warning("skipping malformed GeoJSON feature %d: %s", index, reason)


def _metadata_path(path: Path, params: Mapping[str, str]) -> Path:
    if params.get("metadata"):
        candidate = Path(params["metadata"])
        return candidate if candidate.is_absolute() else _root(path) / candidate
    if path.is_file() and path.suffix.lower() == ".json":
        return path
    root = path if path.is_dir() else path.parent
    candidate = root / DEFAULT_METADATA
    if candidate.is_file():
        return candidate
    matches = sorted(root.glob("*-metadata.json"))
    if len(matches) == 1:
        return matches[0]
    return candidate


def _root(path: Path) -> Path:
    return path if path.is_dir() else path.parent


def _load_tables(
    metadata_path: Path,
    metadata: Mapping[str, Any],
    params: Mapping[str, str],
    *,
    stats: CLDFReadStats,
) -> dict[str, _Table]:
    raw_tables = metadata.get("tables")
    if not isinstance(raw_tables, list):
        raise CLDFDumpError("CLDF metadata has no 'tables' list")
    root = metadata_path.parent
    candidates: list[tuple[str, Path]] = []
    for item in raw_tables:
        if not isinstance(item, dict) or not isinstance(item.get("url"), str):
            continue
        url = item["url"]
        if "://" in url:
            continue
        candidates.append((url, root / url))

    result: dict[str, _Table] = {}
    for role, param_name, defaults in (
        (
            "languages",
            "languages_table",
            ("languages.csv", "languages.tsv", "language.csv", "language.tsv"),
        ),
        (
            "parameters",
            "parameters_table",
            (
                "parameters.csv",
                "parameters.tsv",
                "parameter.csv",
                "parameter.tsv",
                "concepts.csv",
                "concepts.tsv",
            ),
        ),
        (
            "values",
            "values_table",
            (
                "values.csv",
                "values.tsv",
                "forms.csv",
                "forms.tsv",
                "form.csv",
                "form.tsv",
            ),
        ),
    ):
        selected = params.get(param_name)
        match = _select_table(candidates, selected, defaults)
        if match is None:
            continue
        url, table_path = match
        try:
            text = table_path.read_text(encoding="utf-8")
        except OSError as exc:
            raise CLDFDumpError(f"cannot read CLDF table {table_path}: {exc}") from exc
        configured_delimiter = params.get(f"delimiter.{role}") or params.get(
            "delimiter"
        )
        delimiter = _table_delimiter(table_path, text, configured_delimiter)
        rows = _read_table_rows(table_path, text, delimiter, stats)
        result[role] = _Table(role, table_path, rows)
    return result


def _read_table_rows(
    table_path: Path, text: str, delimiter: str, stats: CLDFReadStats
) -> tuple[dict[str, str], ...]:
    """Read a table while skipping malformed records and continuing."""
    try:
        parsed = list(csv.reader(io.StringIO(text), delimiter=delimiter, strict=True))
    except csv.Error:
        return _read_recoverable_rows(table_path, text, delimiter, stats)
    if not parsed or not parsed[0]:
        raise CLDFDumpError(f"CLDF table {table_path} has no header row")
    header = parsed[0]
    rows: list[dict[str, str]] = []
    for line_number, cells in enumerate(parsed[1:], start=2):
        _append_row(table_path, header, cells, line_number, rows, stats)
    return tuple(rows)


def _read_recoverable_rows(
    table_path: Path, text: str, delimiter: str, stats: CLDFReadStats
) -> tuple[dict[str, str], ...]:
    """Recover valid physical rows after a strict CSV parse fails."""
    lines = text.splitlines()
    if not lines:
        raise CLDFDumpError(f"CLDF table {table_path} has no header row")
    try:
        header_rows = list(csv.reader([lines[0]], delimiter=delimiter, strict=True))
    except csv.Error as exc:
        raise CLDFDumpError(
            f"CLDF table {table_path} has a malformed header: {exc}"
        ) from exc
    if not header_rows or not header_rows[0]:
        raise CLDFDumpError(f"CLDF table {table_path} has no header row")
    header = header_rows[0]
    rows: list[dict[str, str]] = []
    for line_number, line in enumerate(lines[1:], start=2):
        try:
            records = list(csv.reader([line], delimiter=delimiter, strict=True))
        except csv.Error as exc:
            _skip_row(table_path, line_number, f"invalid CSV: {exc}", stats)
            continue
        for cells in records:
            _append_row(table_path, header, cells, line_number, rows, stats)
    return tuple(rows)


def _append_row(
    table_path: Path,
    header: list[str],
    cells: list[str],
    line_number: int,
    rows: list[dict[str, str]],
    stats: CLDFReadStats,
) -> None:
    if not cells or not any(cells):
        return
    if len(cells) != len(header):
        _skip_row(
            table_path,
            line_number,
            f"expected {len(header)} columns, got {len(cells)}",
            stats,
        )
        return
    rows.append(dict(zip(header, cells, strict=True)))
    stats.records += 1


def _skip_row(
    table_path: Path, line_number: int, reason: str, stats: CLDFReadStats
) -> None:
    stats.skipped += 1
    logger.warning(
        "skipping malformed CLDF record in %s line %d: %s",
        table_path,
        line_number,
        reason,
    )


def _select_table(
    candidates: list[tuple[str, Path]], selected: str | None, defaults: tuple[str, ...]
) -> tuple[str, Path] | None:
    if selected:
        for url, path in candidates:
            if url == selected or path.name == selected:
                return url, path
        raise CLDFDumpError(f"CLDF metadata does not declare table {selected!r}")
    for default in defaults:
        for url, path in candidates:
            if path.name.casefold() == default.casefold():
                return url, path
    return None


def _table_delimiter(path: Path, text: str, configured: str | None) -> str:
    if configured:
        return "\t" if configured in {"\\t", "tab", "tsv"} else configured[0]
    first_line = text.splitlines()[0] if text.splitlines() else ""
    if path.suffix.lower() in {".tsv", ".tab", ".txt"} or "\t" in first_line:
        return "\t"
    return ","


def _record_mode(params: Mapping[str, str], has_values: bool) -> str:
    raw = (params.get("records") or params.get("record_mode") or "").strip().lower()
    if not raw:
        return "values" if has_values else "languages"
    mode = {"language": "languages", "value": "values", "all": "both"}.get(raw, raw)
    if mode not in {"languages", "values", "both"}:
        raise CLDFDumpError(
            f"source.params.records must be languages, values, or both; got {raw!r}"
        )
    return mode


def _confidence_param(params: Mapping[str, str], default: float) -> float:
    raw = params.get("confidence")
    if raw is None:
        return default
    try:
        return float(raw)
    except ValueError as exc:
        raise CLDFDumpError(
            f"source.params.confidence must be a number, got {raw!r}"
        ) from exc


def _metadata_license(metadata: Mapping[str, Any]) -> str | None:
    for key in ("dc:license", "license", "dc_license"):
        value = metadata.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
        if isinstance(value, list) and value and isinstance(value[0], str):
            return value[0].strip() or None
    return None


def _index_rows(
    rows: tuple[dict[str, str], ...], configured: str | None
) -> dict[str, dict[str, str]]:
    result: dict[str, dict[str, str]] = {}
    for row in rows:
        key = _value(row, configured) if configured else _first_value(row, "ID", "id")
        if key:
            result[key] = row
    return result


def _language_fields(
    row: Mapping[str, str], params: Mapping[str, str]
) -> dict[str, str]:
    fields = _copy_nonempty(row)
    mappings = _mappings(params, "language_field.")
    mappings.update(
        {k: v for k, v in _mappings(params, "field.").items() if k not in mappings}
    )
    _apply_mapping(fields, row, mappings)
    _infer(fields, row, "name", "Name", "Language_Name", "Language", "ID", "id")
    _infer(fields, row, "language_code", "Glottocode", "glottocode", "ID", "id")
    _infer(fields, row, "lang", "ISO639P3code", "ISO639-3", "ISO639P3")
    _infer(
        fields,
        row,
        "parent_code",
        "Parent_ID",
        "ParentID",
        "Family_ID",
        "Language_ID",
    )
    _infer(fields, row, "lat", "Latitude", "latitude")
    _infer(fields, row, "lon", "Longitude", "longitude", "Long")
    return fields


def _value_fields(
    row: Mapping[str, str],
    language: Mapping[str, str],
    parameter: Mapping[str, str],
    params: Mapping[str, str],
) -> dict[str, str]:
    fields = _copy_nonempty(row)
    mappings = _mappings(params, "field.")
    _apply_mapping(fields, row, mappings)
    for canonical in ("language_code", "lang", "parent_code"):
        if canonical not in fields:
            value = language.get(canonical) or _infer_value(language, canonical)
            if value:
                fields[canonical] = value
    value = _first_value(
        row, params.get("value_column"), "Value", "value", "Form", "form"
    )
    parameter_name = _first_value(parameter, "Name", "name", "Concept_Name", "Concept")
    if "name" not in fields:
        template = params.get("value_name_template", "{parameter_name}: {value}")
        fields["name"] = template.format(
            parameter_name=parameter_name or parameter.get("ID", ""),
            value=value,
        ).strip(": ") or _first_value(row, "ID", "id")
    if value and "value" not in fields:
        fields["value"] = value
    if parameter_name and "parameter_name" not in fields:
        fields["parameter_name"] = parameter_name
    return fields


def _mappings(params: Mapping[str, str], prefix: str) -> dict[str, str]:
    return {
        key[len(prefix) :].strip(): value.strip()
        for key, value in params.items()
        if key.startswith(prefix) and key[len(prefix) :].strip() and value.strip()
    }


def _apply_mapping(
    fields: dict[str, str], row: Mapping[str, str], mappings: Mapping[str, str]
) -> None:
    for canonical, source_column in mappings.items():
        value = _value(row, source_column)
        if not value:
            continue
        fields[canonical] = value
        actual = _actual_key(row, source_column)
        if actual and actual != canonical:
            fields.pop(actual, None)


def _infer(
    fields: dict[str, str], row: Mapping[str, str], canonical: str, *candidates: str
) -> None:
    if canonical not in fields:
        value = _first_value(row, *candidates)
        if value:
            fields[canonical] = value
            actual = _actual_key(
                row, next((c for c in candidates if _value(row, c)), "")
            )
            if actual and actual != canonical:
                fields.pop(actual, None)


def _infer_value(row: Mapping[str, str], canonical: str) -> str:
    candidates = {
        "language_code": ("Glottocode", "Language_ID", "ID"),
        "lang": ("ISO639P3code", "ISO639-3"),
        "parent_code": ("Parent_ID", "Family_ID", "Language_ID"),
    }
    return _first_value(row, *candidates.get(canonical, ()))


def _copy_nonempty(row: Mapping[str, str]) -> dict[str, str]:
    return {str(key): value for key, value in row.items() if value}


def _value(row: Mapping[str, str], key: str | None) -> str:
    return _first_value(row, key) if key else ""


def _first_value(row: Mapping[str, str], *keys: str | None) -> str:
    for key in keys:
        if not key:
            continue
        actual = _actual_key(row, key)
        if actual and row.get(actual):
            return row[actual].strip()
    return ""


def _actual_key(row: Mapping[str, str], key: str) -> str | None:
    folded = key.casefold()
    return next(
        (candidate for candidate in row if candidate.casefold() == folded), None
    )


def _record_url(row_id: str, template: str | None, table_path: Path) -> str:
    if row_id and template:
        return template.replace("{id}", row_id)
    return row_id or str(table_path)


__all__ = [
    "CLDF_DUMP_ADAPTER",
    "CLDFDumpAdapter",
    "CLDFDumpError",
    "CldfDumpAdapter",
    "CldfDumpError",
    "DEFAULT_CLDF_CONFIDENCE",
    "GEOJSON_FORMAT",
]
