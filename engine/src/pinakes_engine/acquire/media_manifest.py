"""The media asset manifest — real, licence-clean audio and 3D models per entity.

Phase 14 shipped its pronunciation and artifact surfaces against **speculative
fallbacks**: browser speech synthesis stands in for a recording, and a placeholder
pedestal stands in for a mesh. Neither is an *asset* — neither can be cited, credited,
or checked, so neither can carry a licence. This module is the record that fixes that
for the domains which do have real, freely-licensed media: it maps a corpus entity to a
real file, and stamps that mapping with the same per-record provenance discipline the
:mod:`~pinakes_engine.acquire.getty` and :mod:`~pinakes_engine.acquire.pleiades`
adapters use — ``source`` / ``source_url`` / ``retrieved_at`` / ``confidence`` /
``license``, plus a **content checksum** so the bytes a viewer loads are the bytes that
were licensed.

Three roles, listed in :data:`ASSET_ROLES`:

- ``ipa-pronunciation`` — a native-speaker recording of one word form in one language
  (the real alternative to synthesising the IPA);
- ``music-pronunciation`` — a recording of an instrument or a tradition's sound;
- ``artifact-model`` — a 3D mesh of an artifact (a museum photogrammetry/laser scan).

Like :mod:`~pinakes_engine.acquire.taxonomy`, this is **not** a
:class:`~pinakes_engine.acquire.adapters.SourceAdapter`: it is a standalone builder
plus a committed replay artifact (:data:`MEDIA_MANIFEST_TSV`). :func:`build_manifest`
resolves every seed pairing against the Wikimedia Commons API through the shared polite
:class:`~pinakes_engine.acquire.http.HttpClient` — taking the file's real URL, real
sha1, real MIME type, real licence and real credit line from the source rather than
transcribing them — and :func:`load_manifest` reads the result back with **no network at
all**, which is how CI and the client consume it.

Two rules keep the manifest citable, and :func:`check_asset` enforces both on every
entry, on the way in *and* on the way out:

- **No entry ships without provenance.** A blank ``url``, ``source_url``, ``license``,
  ``retrieved_at`` or ``checksum`` is a hard error, never a default.
- **The licence must classify.** It goes through
  :func:`~pinakes_engine.schema.license_class.classify_license`, and a licence that
  lands in ``unknown`` (or ``unstamped``) is refused — an unrecognised id is
  all-rights-reserved until a human registers it, and the whole point of this manifest
  is that the asset may be redistributed with credit.

The checksum is ``<algorithm>:<hexdigest>`` and *resolvable* means exactly that
:func:`parse_checksum` can name a hash function the running interpreter offers and a
digest of that function's own width — so :func:`verify_payload` can settle the question
against the downloaded bytes without a second source of truth.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from pinakes_engine.acquire.http import HttpClient
from pinakes_engine.acquire.records import Provenance, RawRecord
from pinakes_engine.confidence import confidence_for
from pinakes_engine.schema.license_class import classify_license, partition_by_class
from pinakes_engine.schema.tsvio import encode_value, open_rows

#: The committed replay artifact: one row per entity↔asset pairing, fully provenanced.
MEDIA_MANIFEST_TSV = Path(__file__).resolve().parent / "media" / "asset-manifest.tsv"

#: The manifest's columns, in order.
MANIFEST_COLUMNS: tuple[str, ...] = (
    "entity_type",
    "entity_id",
    "role",
    "form",
    "title",
    "url",
    "mime_type",
    "checksum",
    "license",
    "attribution",
    "source",
    "source_url",
    "retrieved_at",
    "confidence",
)

#: What an asset stands in for. ``form`` is meaningful only for
#: ``ipa-pronunciation`` (the word actually spoken); the other two roles describe
#: the entity as a whole and leave it blank.
ASSET_ROLES: tuple[str, ...] = (
    "ipa-pronunciation",
    "music-pronunciation",
    "artifact-model",
)

#: The media kind each role resolves to — the viewer picks its player from this,
#: never from the file extension.
ROLE_MEDIA_TYPE: Mapping[str, str] = {
    "ipa-pronunciation": "audio",
    "music-pronunciation": "audio",
    "artifact-model": "model",
}

#: The licence classes a manifest entry may carry. ``non-commercial`` is excluded
#: deliberately: a viewer bundles and re-serves these assets, so an NC restriction
#: would make the client itself non-compliant.
ALLOWED_LICENSE_CLASSES: frozenset[str] = frozenset(
    {"public-domain", "attribution", "share-alike"}
)

#: The confidence a curated entity↔asset pairing carries. The *asset* is certain (a
#: checksummed file); what is judged is that it depicts this entity, which is a human
#: call against the source's own description — ``curated-verified``, not
#: ``qid-anchored``.
DEFAULT_CONFIDENCE = confidence_for("curated-verified")

_CHECKSUM_RE = re.compile(r"^(?P<algorithm>[a-z][a-z0-9_-]*):(?P<digest>[0-9a-f]+)$")

_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\s+")


class MediaManifestError(RuntimeError):
    """Raised when a manifest entry is malformed, unlicensed, or unprovenanced."""


# ── The entry ────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class MediaAsset:
    """One real file, bound to one corpus entity, with the licence to use it.

    Attributes:
        entity_type: The corpus lexicon the entity lives in (``language``,
            ``musical_instrument``, ``art_tradition``, …).
        entity_id: That lexicon's own id for the entity.
        role: One of :data:`ASSET_ROLES`.
        form: The word form an ``ipa-pronunciation`` clip speaks; blank otherwise.
        title: Human-readable label, shown beside the attribution credit.
        url: Direct URL of the asset bytes.
        mime_type: The source's own MIME type, verbatim — a viewer chooses a loader
            from this, so it is never rewritten to something more convenient.
        checksum: ``<algorithm>:<hexdigest>`` over the asset bytes.
        license: SPDX id (or ``LicenseRef-…``) the asset is published under.
        attribution: The credit line the licence requires be shown.
        source: Provider id (e.g. :data:`COMMONS_SOURCE`).
        source_url: The provider's description page — where the licence is stated.
        retrieved_at: ISO-8601 UTC timestamp of the metadata fetch.
        confidence: Confidence that this asset depicts this entity.
    """

    entity_type: str
    entity_id: str
    role: str
    form: str
    title: str
    url: str
    mime_type: str
    checksum: str
    license: str
    attribution: str
    source: str
    source_url: str
    retrieved_at: str
    confidence: float

    @property
    def media_type(self) -> str:
        """``audio`` or ``model`` — the role's media kind."""
        return ROLE_MEDIA_TYPE[self.role]

    @property
    def license_class(self) -> str:
        """The redistribution class this entry's licence falls in."""
        return classify_license(self.license)

    def as_provenance(self) -> Provenance:
        """The :class:`Provenance` this entry carries, licence included.

        The same hand-off shape a source adapter emits, so an asset row travels
        the normalize path with its attribution attached.
        """
        return Provenance(
            source=self.source,
            source_url=self.source_url,
            source_query=f"{self.entity_type}/{self.entity_id}#{self.role}",
            retrieved_at=self.retrieved_at,
            confidence=self.confidence,
            license=self.license,
        )

    def as_record(self) -> RawRecord:
        """This entry as a :class:`RawRecord` — fields plus its provenance.

        Provenance columns are **not** duplicated into ``fields``: the mapper
        stamps them from ``record.provenance`` (see ``schema/mapper.py``), and
        leaving them in ``fields`` would push a second copy into overflow JSON.
        """
        return RawRecord(
            fields={
                "entity_type": self.entity_type,
                "entity_id": self.entity_id,
                "role": self.role,
                "media_type": self.media_type,
                "form": self.form,
                "title": self.title,
                "url": self.url,
                "mime_type": self.mime_type,
                "checksum": self.checksum,
                "attribution": self.attribution,
            },
            provenance=self.as_provenance(),
        )


# ── Checksums ────────────────────────────────────────────────────────────────


def parse_checksum(value: str) -> tuple[str, str]:
    """Split a ``<algorithm>:<hexdigest>`` checksum, proving it is resolvable.

    Resolvable means the algorithm is one this interpreter's :mod:`hashlib`
    actually implements and the digest is lower-case hex of exactly that
    algorithm's width — so :func:`verify_payload` can settle it against bytes.
    Raises :class:`MediaManifestError` otherwise.
    """
    match = _CHECKSUM_RE.match(value.strip())
    if match is None:
        raise MediaManifestError(
            f"checksum {value!r} is not '<algorithm>:<lowercase hexdigest>'"
        )
    algorithm, digest = match["algorithm"], match["digest"]
    try:
        width = hashlib.new(algorithm).digest_size * 2
    except ValueError as exc:
        raise MediaManifestError(
            f"checksum algorithm {algorithm!r} is not available in hashlib"
        ) from exc
    if len(digest) != width:
        raise MediaManifestError(
            f"{algorithm} digest must be {width} hex characters, "
            f"got {len(digest)} in {value!r}"
        )
    return algorithm, digest


def checksum_of(payload: bytes, algorithm: str = "sha1") -> str:
    """The ``<algorithm>:<hexdigest>`` checksum of *payload*.

    ``sha1`` by default because that is the digest Wikimedia Commons publishes
    per file, so a manifest entry can be checked without downloading anything.
    """
    try:
        digest = hashlib.new(algorithm, payload)
    except ValueError as exc:
        raise MediaManifestError(
            f"checksum algorithm {algorithm!r} is not available in hashlib"
        ) from exc
    return f"{algorithm}:{digest.hexdigest()}"


def verify_payload(payload: bytes, checksum: str) -> bool:
    """Whether *payload* hashes to *checksum* (which must itself be resolvable)."""
    algorithm, digest = parse_checksum(checksum)
    return hashlib.new(algorithm, payload).hexdigest() == digest


# ── Validation ───────────────────────────────────────────────────────────────


def check_asset(asset: MediaAsset) -> None:
    """Raise :class:`MediaManifestError` unless *asset* is complete and licence-clean.

    The one gate both halves run: :func:`build_manifest` before writing an entry
    and :func:`load_manifest` after reading one, so a manifest cannot be *produced*
    unprovenanced and cannot be *consumed* unprovenanced either.
    """
    where = f"{asset.entity_type}/{asset.entity_id}#{asset.role}"
    if asset.role not in ROLE_MEDIA_TYPE:
        raise MediaManifestError(
            f"{where}: unknown role {asset.role!r} "
            f"(expected one of {', '.join(ASSET_ROLES)})"
        )
    for name in ("entity_type", "entity_id", "title", "url", "mime_type"):
        if not getattr(asset, name).strip():
            raise MediaManifestError(f"{where}: {name} is blank")
    for name in ("source", "source_url", "retrieved_at"):
        if not getattr(asset, name).strip():
            raise MediaManifestError(
                f"{where}: {name} is blank — no entry ships without provenance"
            )
    if not asset.license.strip():
        raise MediaManifestError(f"{where}: license is blank")
    if asset.license_class not in ALLOWED_LICENSE_CLASSES:
        raise MediaManifestError(
            f"{where}: licence {asset.license!r} classifies as "
            f"{asset.license_class!r}, which is not redistributable here "
            f"(allowed: {', '.join(sorted(ALLOWED_LICENSE_CLASSES))})"
        )
    if asset.license_class != "public-domain" and not asset.attribution.strip():
        raise MediaManifestError(
            f"{where}: licence {asset.license!r} requires attribution, "
            "but the credit line is blank"
        )
    parse_checksum(asset.checksum)
    # A Provenance is the arbiter of retrieved_at (ISO-8601 UTC) and confidence.
    try:
        asset.as_provenance()
    except ValueError as exc:
        raise MediaManifestError(f"{where}: {exc}") from exc
    if asset.role != "ipa-pronunciation" and asset.form.strip():
        raise MediaManifestError(
            f"{where}: form {asset.form!r} is only meaningful for an "
            "ipa-pronunciation clip (it names the word spoken)"
        )
    if asset.role == "ipa-pronunciation" and not asset.form.strip():
        raise MediaManifestError(
            f"{where}: an ipa-pronunciation clip must name the form it speaks"
        )


# ── Read / write the committed artifact ──────────────────────────────────────


def load_manifest(path: str | Path = MEDIA_MANIFEST_TSV) -> list[MediaAsset]:
    """Read the committed manifest at *path*, checking every entry.

    Network-free: this is the path CI, the service, and the codegen that feeds the
    client all take. Raises :class:`MediaManifestError` on a missing column, an
    unparseable confidence, or any entry :func:`check_asset` refuses.
    """
    columns, rows = open_rows(path)
    names = {getattr(column, "name", "") for column in columns}
    missing = [c for c in MANIFEST_COLUMNS if c not in names]
    if missing:
        raise MediaManifestError(
            f"{path} is missing the {', '.join(missing)} column(s) "
            f"(have: {', '.join(sorted(names))})"
        )
    assets: list[MediaAsset] = []
    for number, row in enumerate(rows, start=2):
        cells = {
            column: _cell(path, number, row, column) for column in MANIFEST_COLUMNS
        }
        raw_confidence = cells.pop("confidence")
        try:
            confidence = float(raw_confidence)
        except ValueError as exc:
            raise MediaManifestError(
                f"{path}:{number} has a non-numeric confidence {raw_confidence!r}"
            ) from exc
        asset = MediaAsset(confidence=confidence, **cells)
        try:
            check_asset(asset)
        except MediaManifestError as exc:
            raise MediaManifestError(f"{path}:{number}: {exc}") from exc
        assets.append(asset)
    return assets


def _cell(path: str | Path, number: int, row: Mapping[str, object], key: str) -> str:
    """The scalar cell at *key*, rejecting a multi-value column."""
    value = row.get(key, "")
    if not isinstance(value, str):
        raise MediaManifestError(
            f"{path}:{number}: column {key!r} is multi-valued, expected a scalar"
        )
    return value


def sort_assets(assets: Iterable[MediaAsset]) -> list[MediaAsset]:
    """*assets* in the manifest's canonical order — stable, so writes are idempotent."""
    return sorted(
        assets,
        key=lambda a: (a.role, a.entity_type, a.entity_id, a.form, a.url),
    )


def render_manifest_tsv(assets: Sequence[MediaAsset]) -> str:
    """Render *assets* as the committed manifest text (header + sorted rows).

    Cells go through the strict TSV encoder, so a credit line containing a tab
    cannot corrupt the grid. Ends with a trailing newline.
    """
    lines = ["\t".join(MANIFEST_COLUMNS)]
    for asset in sort_assets(assets):
        cells = {
            "entity_type": asset.entity_type,
            "entity_id": asset.entity_id,
            "role": asset.role,
            "form": asset.form,
            "title": asset.title,
            "url": asset.url,
            "mime_type": asset.mime_type,
            "checksum": asset.checksum,
            "license": asset.license,
            "attribution": asset.attribution,
            "source": asset.source,
            "source_url": asset.source_url,
            "retrieved_at": asset.retrieved_at,
            "confidence": repr(float(asset.confidence)),
        }
        lines.append("\t".join(encode_value(cells[c]) for c in MANIFEST_COLUMNS))
    return "\n".join(lines) + "\n"


def write_manifest_tsv(
    assets: Sequence[MediaAsset], path: str | Path = MEDIA_MANIFEST_TSV
) -> int:
    """Write the committed manifest for *assets*; return the row count."""
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render_manifest_tsv(assets), encoding="utf-8")
    return len(assets)


# ── Coverage (what is real vs still a fallback) ──────────────────────────────


@dataclass(frozen=True)
class RoleCoverage:
    """How far one role's real-asset coverage reaches."""

    role: str
    media_type: str
    assets: int
    entities: int
    entity_types: tuple[str, ...]


def coverage_by_role(assets: Iterable[MediaAsset]) -> list[RoleCoverage]:
    """Per-role asset and distinct-entity counts, in :data:`ASSET_ROLES` order.

    Every role appears, including one with no assets yet — a zero is the honest
    reading of "this domain is still on the speculative fallback".
    """
    grouped: dict[str, list[MediaAsset]] = {role: [] for role in ASSET_ROLES}
    for asset in assets:
        grouped.setdefault(asset.role, []).append(asset)
    return [
        RoleCoverage(
            role=role,
            media_type=ROLE_MEDIA_TYPE.get(role, ""),
            assets=len(group),
            entities=len({(a.entity_type, a.entity_id) for a in group}),
            entity_types=tuple(sorted({a.entity_type for a in group})),
        )
        for role, group in grouped.items()
    ]


def coverage_by_entity_type(assets: Iterable[MediaAsset]) -> dict[str, int]:
    """Distinct entities carrying at least one real asset, per entity type."""
    seen: dict[str, set[str]] = {}
    for asset in assets:
        seen.setdefault(asset.entity_type, set()).add(asset.entity_id)
    return {key: len(ids) for key, ids in sorted(seen.items())}


def license_partition(assets: Iterable[MediaAsset]) -> dict[str, int]:
    """Asset counts per redistribution class, most-permissive first."""
    counts: dict[str, int] = {}
    for asset in assets:
        counts[asset.license] = counts.get(asset.license, 0) + 1
    return partition_by_class(counts)


# ── The Wikimedia Commons acquisition path ───────────────────────────────────

#: The Commons API the builder resolves file metadata through.
COMMONS_API = "https://commons.wikimedia.org/w/api.php"

#: The provider id every Commons-sourced entry carries.
COMMONS_SOURCE = "wikimedia-commons"

#: Commons's own licence ids → SPDX. Commons names jurisdiction ports with a
#: lower-case suffix (``cc-by-sa-3.0-fr``) that SPDX spells upper-case; ``pd`` is a
#: bare public-domain dedication with no CC instrument behind it, so it takes the
#: SPDX ``LicenseRef-`` escape hatch rather than being dressed up as CC0.
COMMONS_LICENSE_SPDX: Mapping[str, str] = {
    "cc0": "CC0-1.0",
    "pd": "LicenseRef-PublicDomain",
    "cc-by-1.0": "CC-BY-1.0",
    "cc-by-2.0": "CC-BY-2.0",
    "cc-by-2.0-fr": "CC-BY-2.0-FR",
    "cc-by-2.5": "CC-BY-2.5",
    "cc-by-3.0": "CC-BY-3.0",
    "cc-by-3.0-us": "CC-BY-3.0-US",
    "cc-by-4.0": "CC-BY-4.0",
    "cc-by-sa-2.0": "CC-BY-SA-2.0",
    "cc-by-sa-2.5": "CC-BY-SA-2.5",
    "cc-by-sa-3.0": "CC-BY-SA-3.0",
    "cc-by-sa-3.0-fr": "CC-BY-SA-3.0-FR",
    "cc-by-sa-4.0": "CC-BY-SA-4.0",
}

#: How many file titles one ``prop=imageinfo`` query may carry (the API's own cap
#: for an anonymous client).
_COMMONS_TITLES_PER_QUERY = 20


@dataclass(frozen=True)
class SeedEntry:
    """One curated pairing: a corpus entity and the Commons file that depicts it.

    The seed states only what a human decided — *which* file belongs to *which*
    entity, and what to call it. Everything a licence argument rests on (URL,
    checksum, MIME type, licence id, credit line) is read from Commons by
    :func:`build_manifest`, never transcribed here.
    """

    entity_type: str
    entity_id: str
    role: str
    commons_title: str
    title: str
    form: str = ""


@dataclass(frozen=True)
class CommonsFile:
    """The metadata Commons reports for one file."""

    title: str
    url: str
    description_url: str
    mime_type: str
    sha1: str
    license_id: str
    attribution: str
    #: Every field the query asked for that came back blank, for the error message.
    missing: tuple[str, ...] = ()


class CommonsLookupError(RuntimeError):
    """Raised when Commons cannot be queried or answers unusably."""


def commons_files(
    http: HttpClient, titles: Sequence[str], *, endpoint: str = COMMONS_API
) -> dict[str, CommonsFile]:
    """Resolve Commons file metadata for *titles*, keyed by the title queried.

    Batched at :data:`_COMMONS_TITLES_PER_QUERY` titles per request through the
    shared polite client. A title Commons redirects (``File:Nl-water.ogg`` →
    ``File:Nl-water (Belgium).ogg``) is keyed by **what was asked for**, so the
    seed stays the stable name; the resolved URL and description page are the
    redirect target's. A missing file simply does not appear in the result — the
    caller decides whether that is fatal.
    """
    resolved: dict[str, CommonsFile] = {}
    for start in range(0, len(titles), _COMMONS_TITLES_PER_QUERY):
        batch = list(titles[start : start + _COMMONS_TITLES_PER_QUERY])
        payload = _commons_query(http, batch, endpoint=endpoint)
        raw_query = payload.get("query")
        query: Mapping[str, object] = (
            raw_query if isinstance(raw_query, Mapping) else {}
        )
        # `normalized`/`redirects` tell us which requested title became which
        # returned page; without them a redirected file looks like a miss.
        asked_for = {title: title for title in batch}
        for hop in _hops(query, "normalized") + _hops(query, "redirects"):
            origin, target = hop.get("from", ""), hop.get("to", "")
            for requested, current in list(asked_for.items()):
                if current == origin:
                    asked_for[requested] = str(target)
        by_page = {str(page.get("title", "")): page for page in _pages(query)}
        for requested, page_title in asked_for.items():
            page = by_page.get(page_title)
            if page is None or "missing" in page:
                continue
            info = _image_info(page)
            extra = info.get("extmetadata")
            resolved[requested] = _commons_file(
                page_title, info, extra if isinstance(extra, Mapping) else {}
            )
    return resolved


def _image_info(page: Mapping[str, object]) -> Mapping[str, object]:
    """The first ``imageinfo`` entry of *page* (``{}`` when the API sent none)."""
    entries = page.get("imageinfo")
    if isinstance(entries, list) and entries and isinstance(entries[0], Mapping):
        return entries[0]
    return {}


def _hops(query: Mapping[str, object], key: str) -> list[Mapping[str, str]]:
    """The ``normalized``/``redirects`` title rewrites Commons reports, if any."""
    entries = query.get(key)
    if not isinstance(entries, list):
        return []
    return [entry for entry in entries if isinstance(entry, Mapping)]


def _pages(query: Mapping[str, object]) -> list[Mapping[str, object]]:
    """The ``pages`` map's values — Commons keys them by page id, which we ignore."""
    pages = query.get("pages")
    if not isinstance(pages, Mapping):
        return []
    return [page for page in pages.values() if isinstance(page, Mapping)]


def _commons_query(
    http: HttpClient, titles: Sequence[str], *, endpoint: str
) -> dict[str, object]:
    """One ``prop=imageinfo`` request, decoded — or a :class:`CommonsLookupError`."""
    response = http.get(
        endpoint,
        {
            "action": "query",
            "format": "json",
            "prop": "imageinfo",
            "redirects": "1",
            "iiprop": "url|sha1|mime|extmetadata",
            "iiextmetadatafilter": "License|LicenseShortName|Artist",
            "titles": "|".join(titles),
        },
    )
    if response.status_code >= 400:
        raise CommonsLookupError(
            f"Commons imageinfo request failed with status {response.status_code}"
        )
    try:
        payload = json.loads(response.text)
    except json.JSONDecodeError as exc:
        raise CommonsLookupError(f"Commons returned a non-JSON body: {exc}") from exc
    if not isinstance(payload, dict):
        raise CommonsLookupError("Commons returned a non-object body")
    if "error" in payload:
        raise CommonsLookupError(f"Commons returned an error: {payload['error']}")
    return payload


def _commons_file(
    page_title: str, info: Mapping[str, object], extra: Mapping[str, object]
) -> CommonsFile:
    """Build a :class:`CommonsFile` from one ``imageinfo`` entry."""
    url = str(info.get("url") or "").split("?")[0]
    commons_license = str(_extmeta(extra, "License")).strip().lower()
    missing = tuple(
        name
        for name, value in (
            ("url", url),
            ("sha1", info.get("sha1")),
            ("mime", info.get("mime")),
            ("license", commons_license),
        )
        if not value
    )
    return CommonsFile(
        title=page_title,
        url=url,
        description_url=str(info.get("descriptionurl") or ""),
        mime_type=str(info.get("mime") or ""),
        sha1=str(info.get("sha1") or ""),
        license_id=COMMONS_LICENSE_SPDX.get(commons_license, commons_license),
        attribution=_plain_text(str(_extmeta(extra, "Artist"))),
        missing=missing,
    )


def _extmeta(extra: Mapping[str, object], key: str) -> str:
    """The ``value`` of an ``extmetadata`` field (``""`` when absent)."""
    entry = extra.get(key)
    if isinstance(entry, Mapping):
        return str(entry.get("value") or "")
    return ""


def _plain_text(markup: str) -> str:
    """Commons credit lines are HTML; flatten one to a single-line credit."""
    return _WHITESPACE_RE.sub(" ", html.unescape(_TAG_RE.sub("", markup))).strip()


def build_manifest(
    http: HttpClient,
    *,
    retrieved_at: str,
    seed: Sequence[SeedEntry] = (),
    confidence: float = DEFAULT_CONFIDENCE,
    endpoint: str = COMMONS_API,
) -> list[MediaAsset]:
    """Resolve *seed* against Commons into checked, sorted manifest entries.

    Every pairing must resolve: a title Commons does not have, or answers without
    a URL / sha1 / MIME / licence for, raises :class:`CommonsLookupError` rather
    than yielding a half-provenanced row. Each resolved entry then passes
    :func:`check_asset`, so a file whose licence does not classify is refused here
    — at build time — instead of reaching the manifest and failing the load.
    """
    seed = tuple(seed) or COMMONS_SEED
    titles = list(dict.fromkeys(entry.commons_title for entry in seed))
    files = commons_files(http, titles, endpoint=endpoint)
    assets: list[MediaAsset] = []
    for entry in seed:
        found = files.get(entry.commons_title)
        if found is None:
            raise CommonsLookupError(
                f"Commons has no file {entry.commons_title!r} "
                f"(seeded for {entry.entity_type}/{entry.entity_id})"
            )
        if found.missing:
            raise CommonsLookupError(
                f"Commons answered for {entry.commons_title!r} without "
                f"{', '.join(found.missing)} — refusing a half-provenanced entry"
            )
        asset = MediaAsset(
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            role=entry.role,
            form=entry.form,
            title=entry.title,
            url=found.url,
            mime_type=found.mime_type,
            checksum=f"sha1:{found.sha1}",
            license=found.license_id,
            attribution=found.attribution,
            source=COMMONS_SOURCE,
            source_url=found.description_url,
            retrieved_at=retrieved_at,
            confidence=confidence,
        )
        check_asset(asset)
        assets.append(asset)
    return sort_assets(assets)


def utc_now_iso(now: Callable[[], datetime] = lambda: datetime.now(UTC)) -> str:
    """An ISO-8601 UTC ``retrieved_at`` stamp (clock injectable for tests)."""
    return now().astimezone(UTC).replace(microsecond=0).isoformat()


#: The curated entity↔file pairings the committed manifest is built from.
#:
#: Chosen for three properties, in this order: the file genuinely depicts the
#: entity (checked against its Commons description page), its licence is one
#: :data:`ALLOWED_LICENSE_CLASSES` admits, and the entity id is one the corpus
#: actually carries. Candidates that failed the licence test were dropped rather
#: than reclassified — a Commons "Artistic 2.0" gamelan recording and a bare
#: "Attribution" sarcophagus scan are both real assets this manifest may not ship.
#:
#: The pronunciation seed deliberately holds one concept — *water* — across many
#: languages: it is the shape a wordform-anchored clip takes, and a single concept
#: makes the language coverage legible instead of accidental.
COMMONS_SEED: tuple[SeedEntry, ...] = (
    # ── ipa-pronunciation: native-speaker recordings, 'water' ────────────────
    SeedEntry("language", "eng", "ipa-pronunciation", "File:En-us-water.ogg",
              "English 'water' (US)", form="water"),
    SeedEntry("language", "deu", "ipa-pronunciation", "File:De-Wasser.ogg",
              "German 'Wasser'", form="Wasser"),
    SeedEntry("language", "fra", "ipa-pronunciation", "File:Fr-eau.ogg",
              "French 'eau'", form="eau"),
    SeedEntry("language", "spa", "ipa-pronunciation", "File:Es-agua.oga",
              "Spanish 'agua'", form="agua"),
    SeedEntry("language", "ita", "ipa-pronunciation", "File:It-acqua.ogg",
              "Italian 'acqua'", form="acqua"),
    SeedEntry("language", "nld", "ipa-pronunciation", "File:Nl-water.ogg",
              "Dutch 'water'", form="water"),
    SeedEntry("language", "por", "ipa-pronunciation", "File:Pt-br-água.ogg",
              "Portuguese 'água' (Brazil)", form="água"),
    SeedEntry("language", "rus", "ipa-pronunciation", "File:Ru-вода.ogg",
              "Russian 'вода'", form="вода"),
    SeedEntry("language", "pol", "ipa-pronunciation", "File:Pl-woda.ogg",
              "Polish 'woda'", form="woda"),
    SeedEntry("language", "ces", "ipa-pronunciation", "File:Cs-voda.ogg",
              "Czech 'voda'", form="voda"),
    SeedEntry("language", "swe", "ipa-pronunciation", "File:Sv-vatten.ogg",
              "Swedish 'vatten'", form="vatten"),
    SeedEntry("language", "fin", "ipa-pronunciation", "File:Fi-vesi.ogg",
              "Finnish 'vesi'", form="vesi"),
    SeedEntry("language", "kor", "ipa-pronunciation", "File:Ko-물.ogg",
              "Korean '물'", form="물"),
    SeedEntry("language", "cmn", "ipa-pronunciation", "File:Zh-shuǐ.ogg",
              "Mandarin '水 shuǐ'", form="水"),
    SeedEntry("language", "arb", "ipa-pronunciation", "File:Ar-ماء.ogg",
              "Standard Arabic 'ماء'", form="ماء"),
    # ── music-pronunciation: how an instrument or a tradition sounds ─────────
    SeedEntry("musical_instrument", "sitar", "music-pronunciation",
              "File:Sitar sample yaman.ogg", "Sitar — raga Yaman"),
    SeedEntry("musical_instrument", "guqin", "music-pronunciation",
              "File:Guqin-Yangguan Sandie.ogg", "Guqin — Yangguan Sandie"),
    SeedEntry("musical_instrument", "pipa", "music-pronunciation",
              "File:Pipa - sound.ogg", "Pipa"),
    SeedEntry("musical_instrument", "erhu", "music-pronunciation",
              "File:二泉映月.ogg", "Erhu — Erquan Yingyue"),
    SeedEntry("musical_instrument", "koto", "music-pronunciation",
              "File:Koto performance.ogg", "Koto"),
    SeedEntry("musical_instrument", "oud", "music-pronunciation",
              "File:Oud open Strings.ogg", "Oud — open strings"),
    SeedEntry("musical_instrument", "charango", "music-pronunciation",
              "File:Charango - cuerdas al aire.ogg", "Charango — open strings"),
    SeedEntry("musical_instrument", "djembe", "music-pronunciation",
              "File:Djembe bass, tone, tonpalo, slap.ogg",
              "Djembe — bass, tone, slap"),
    SeedEntry("musical_instrument", "didgeridoo", "music-pronunciation",
              "File:Didgeridoo sound.ogg", "Didgeridoo"),
    SeedEntry("music_tradition", "gamelan", "music-pronunciation",
              "File:Gamelan angka 1 Kraton Ngayogyakarta.ogg",
              "Gamelan — Kraton Ngayogyakarta"),
    SeedEntry("music_tradition", "throat-singing", "music-pronunciation",
              "File:Throat singing - Tuvan Chylandyk style.ogg",
              "Tuvan throat singing — chylandyk"),
    # ── artifact-model: museum scans of real objects ─────────────────────────
    SeedEntry("art_tradition", "art-002", "artifact-model",
              "File:3D Model Belly Amphora.stl", "Greek belly amphora"),
    SeedEntry("art_tradition", "art-002", "artifact-model",
              "File:3D Model Kalpis (Hydria).stl", "Greek kalpis (hydria)"),
    SeedEntry("art_tradition", "art-002", "artifact-model",
              "File:3D Model Lekythos.stl", "Greek lekythos"),
    SeedEntry("art_tradition", "art-002", "artifact-model",
              "File:Statue of Aphrodite with dolphin, 3D photogrammetry scan (STL).stl",
              "Statue of Aphrodite with a dolphin"),
    SeedEntry("civilization", "ancient-egypt", "artifact-model",
              "File:Bust of Nefertiti at the Neues Museum, Berlin.stl",
              "Bust of Nefertiti"),
    SeedEntry("civilization", "ancient-egypt", "artifact-model",
              "File:Duamutef-canopic jar-MAHG D 499-High poly.stl",
              "Canopic jar of Duamutef"),
    SeedEntry("civilization", "roman-empire", "artifact-model",
              "File:Bust of Augustus-MAHG 009164-High poly.stl", "Bust of Augustus"),
    SeedEntry("civilization", "roman-empire", "artifact-model",
              "File:Bust of Marcus Aurelus-MAHG 19050-High poly-001.stl",
              "Bust of Marcus Aurelius"),
)
