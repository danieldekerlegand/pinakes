"""Tests for the media asset manifest (101-source-real-media-assets US-1).

Two halves, mirroring ``test_taxonomy.py``: the **loader** — which is what CI, the
service and the client codegen run, so it must be network-free and must refuse an
entry that is missing a licence, a checksum or its provenance — and the **builder**,
driven here against recorded Commons API responses so the extractor that produced the
committed artifact is pinned to the artifact itself.

The seed points at real Wikimedia Commons files, so the fixtures are the real API's
real answers; the checksums in them are Commons's own published sha1 of the file
bytes, which is what makes "resolvable" mean something.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import replace
from pathlib import Path

import pytest

from pinakes_engine.acquire.http import HttpClient, HttpResponse
from pinakes_engine.acquire.media_manifest import (
    ALLOWED_LICENSE_CLASSES,
    ASSET_ROLES,
    COMMONS_SEED,
    COMMONS_SOURCE,
    MANIFEST_COLUMNS,
    MEDIA_MANIFEST_TSV,
    ROLE_MEDIA_TYPE,
    CommonsLookupError,
    MediaAsset,
    MediaManifestError,
    build_manifest,
    check_asset,
    checksum_of,
    commons_files,
    coverage_by_entity_type,
    coverage_by_role,
    license_partition,
    load_manifest,
    parse_checksum,
    render_manifest_tsv,
    sort_assets,
    utc_now_iso,
    verify_payload,
    write_manifest_tsv,
)

FIXTURES = Path(__file__).parent / "fixtures" / "media"

#: The ``retrieved_at`` the committed artifact was built with — the builder takes it
#: as a parameter precisely so a replay reproduces the artifact byte for byte.
ARTIFACT_RETRIEVED_AT = "2026-08-17T16:03:06+00:00"


class _ReplayTransport:
    """Serves the recorded Commons responses in order; refuses anything else."""

    def __init__(self, bodies: list[str]) -> None:
        self._bodies = list(bodies)
        self.requests: list[Mapping[str, str]] = []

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
        self.requests.append(dict(params or {}))
        if not self._bodies:
            raise AssertionError(f"unexpected extra request to {url}")
        return HttpResponse(
            url=url, status_code=200, text=self._bodies.pop(0), headers={}
        )


def _recorded_bodies() -> list[str]:
    paths = sorted(FIXTURES.glob("commons-imageinfo-*.json"))
    assert paths, "recorded Commons fixtures are missing"
    return [path.read_text(encoding="utf-8") for path in paths]


def _replay_client(tmp_path: Path, bodies: list[str] | None = None) -> HttpClient:
    recorded = bodies if bodies is not None else _recorded_bodies()
    return HttpClient(
        cache_dir=tmp_path / "cache",
        transport=_ReplayTransport(recorded),
        min_interval=0.0,
        sleep=lambda _seconds: None,
    )


def _asset(**overrides: object) -> MediaAsset:
    base = dict(
        entity_type="language",
        entity_id="eng",
        role="ipa-pronunciation",
        form="water",
        title="English 'water' (US)",
        url="https://upload.wikimedia.org/wikipedia/commons/b/bd/En-us-water.ogg",
        mime_type="application/ogg",
        checksum="sha1:3b17ab12ed367a8bd8e639d89650e43238983e34",
        license="CC-BY-SA-3.0",
        attribution="Dvortygirl",
        source=COMMONS_SOURCE,
        source_url="https://commons.wikimedia.org/wiki/File:En-us-water.ogg",
        retrieved_at=ARTIFACT_RETRIEVED_AT,
        confidence=0.8,
    )
    base.update(overrides)
    return MediaAsset(**base)  # type: ignore[arg-type]


# ── Checksums ────────────────────────────────────────────────────────────────


def test_parse_checksum_returns_algorithm_and_digest() -> None:
    assert parse_checksum("sha1:" + "a" * 40) == ("sha1", "a" * 40)
    assert parse_checksum("sha256:" + "0" * 64) == ("sha256", "0" * 64)


@pytest.mark.parametrize(
    "value",
    [
        "3b17ab12ed367a8bd8e639d89650e43238983e34",  # no algorithm
        "sha1:3B17AB12ED367A8BD8E639D89650E43238983E34",  # upper-case digest
        "sha1:not-hex-at-all",
        "sha1:" + "a" * 39,  # one nibble short of a sha1
        "sha1:" + "a" * 64,  # a sha256 digest labelled sha1
        "md6:" + "a" * 40,  # no such algorithm
        "",
    ],
)
def test_parse_checksum_refuses_an_unresolvable_value(value: str) -> None:
    with pytest.raises(MediaManifestError):
        parse_checksum(value)


def test_checksum_of_and_verify_payload_round_trip() -> None:
    payload = b"the licensed bytes"
    checksum = checksum_of(payload)
    assert checksum.startswith("sha1:")
    assert verify_payload(payload, checksum)
    assert not verify_payload(payload + b"!", checksum)


def test_checksum_of_supports_a_stronger_algorithm() -> None:
    assert verify_payload(b"x", checksum_of(b"x", "sha256"))


# ── The per-entry gate ───────────────────────────────────────────────────────


def test_check_asset_accepts_a_complete_entry() -> None:
    check_asset(_asset())


@pytest.mark.parametrize(
    "blank", ["url", "source_url", "license", "retrieved_at", "title", "mime_type"]
)
def test_no_entry_ships_without_its_provenance(blank: str) -> None:
    with pytest.raises(MediaManifestError, match=blank):
        check_asset(_asset(**{blank: ""}))


def test_check_asset_refuses_a_blank_checksum() -> None:
    with pytest.raises(MediaManifestError, match="checksum"):
        check_asset(_asset(checksum=""))


@pytest.mark.parametrize(
    "license_id",
    [
        "CC-BY-NC-4.0",  # non-commercial: the client re-serves these assets
        "Artistic-2.0",  # unregistered → unknown → all-rights-reserved until checked
        "Attribution",  # a Commons free-text licence, not an SPDX id
    ],
)
def test_check_asset_refuses_a_licence_that_does_not_classify(license_id: str) -> None:
    with pytest.raises(MediaManifestError, match="not redistributable"):
        check_asset(_asset(license=license_id))


def test_check_asset_requires_a_credit_line_unless_public_domain() -> None:
    with pytest.raises(MediaManifestError, match="requires attribution"):
        check_asset(_asset(license="CC-BY-4.0", attribution=""))
    # A public-domain dedication imposes no credit duty, so a blank is fine.
    check_asset(_asset(license="CC0-1.0", attribution=""))


def test_check_asset_rejects_an_unknown_role() -> None:
    with pytest.raises(MediaManifestError, match="unknown role"):
        check_asset(_asset(role="interpretive-dance"))


def test_form_is_required_for_a_pronunciation_and_forbidden_elsewhere() -> None:
    with pytest.raises(MediaManifestError, match="must name the form"):
        check_asset(_asset(form=""))
    with pytest.raises(MediaManifestError, match="only meaningful"):
        check_asset(
            _asset(
                entity_type="musical_instrument",
                entity_id="sitar",
                role="music-pronunciation",
                form="water",
            )
        )


def test_check_asset_rejects_a_non_utc_retrieved_at() -> None:
    with pytest.raises(MediaManifestError, match="UTC"):
        check_asset(_asset(retrieved_at="2026-08-17T16:03:06+02:00"))


def test_media_type_and_provenance_come_from_the_entry() -> None:
    asset = _asset()
    assert asset.media_type == "audio"
    assert asset.license_class == "share-alike"
    provenance = asset.as_provenance()
    assert provenance.license == "CC-BY-SA-3.0"
    assert provenance.source == COMMONS_SOURCE
    assert provenance.source_query == "language/eng#ipa-pronunciation"


def test_as_record_keeps_provenance_out_of_fields() -> None:
    record = _asset().as_record()
    assert record.provenance.source_url.endswith("File:En-us-water.ogg")
    # `schema/mapper.py` stamps these from provenance; a copy in `fields` would
    # duplicate them into the overflow JSON.
    for column in ("source", "source_url", "retrieved_at", "confidence", "license"):
        assert column not in record.fields
    assert record.fields["media_type"] == "audio"


# ── The committed artifact ───────────────────────────────────────────────────


def test_committed_manifest_loads_and_every_entry_is_licence_clean() -> None:
    assets = load_manifest()
    assert assets, "the committed manifest is empty"
    for asset in assets:
        check_asset(asset)
        assert asset.license_class in ALLOWED_LICENSE_CLASSES
        parse_checksum(asset.checksum)
        assert asset.source == COMMONS_SOURCE
        assert asset.url.startswith("https://")
        assert asset.source_url.startswith("https://commons.wikimedia.org/wiki/")


def test_committed_manifest_covers_every_role() -> None:
    coverage = {c.role: c for c in coverage_by_role(load_manifest())}
    assert set(coverage) == set(ASSET_ROLES)
    for role in ASSET_ROLES:
        assert coverage[role].assets > 0, f"{role} has no real asset yet"
        assert coverage[role].media_type == ROLE_MEDIA_TYPE[role]


def test_committed_manifest_entity_ids_exist_in_the_corpus() -> None:
    """Every mapped entity is one the TSV corpus actually carries.

    An asset bound to an id no lexicon has is a dead link with a licence attached,
    which is worse than the fallback it replaces.
    """
    lexicons = {
        "language": "languages.tsv",
        "musical_instrument": "musical-instruments.tsv",
        "music_tradition": "music-traditions.tsv",
        "art_tradition": "art-traditions.tsv",
        "civilization": "civilizations.tsv",
    }
    corpus = Path(__file__).resolve().parents[2] / "data" / "source" / "lexicons"
    if not corpus.is_dir():  # pragma: no cover - the corpus rides with the repo
        pytest.skip(f"corpus not present at {corpus}")
    known: dict[str, set[str]] = {}
    for entity_type, filename in lexicons.items():
        lines = (corpus / filename).read_text(encoding="utf-8").splitlines()
        known[entity_type] = {line.split("\t", 1)[0] for line in lines[1:] if line}
    for asset in load_manifest():
        assert asset.entity_type in known, f"unmapped entity type {asset.entity_type}"
        assert asset.entity_id in known[asset.entity_type], (
            f"{asset.entity_type}/{asset.entity_id} is not in "
            f"{lexicons[asset.entity_type]}"
        )


def test_load_manifest_rejects_a_missing_column(tmp_path: Path) -> None:
    text = MEDIA_MANIFEST_TSV.read_text(encoding="utf-8").splitlines()
    trimmed = tmp_path / "trimmed.tsv"
    trimmed.write_text(
        "\n".join("\t".join(line.split("\t")[:-1]) for line in text) + "\n",
        encoding="utf-8",
    )
    with pytest.raises(MediaManifestError, match="missing the confidence"):
        load_manifest(trimmed)


def test_load_manifest_rejects_an_unlicensed_row(tmp_path: Path) -> None:
    unlicensed = replace(_asset(), license="")
    path = tmp_path / "unlicensed.tsv"
    path.write_text(
        "\t".join(MANIFEST_COLUMNS)
        + "\n"
        + render_manifest_tsv([unlicensed]).splitlines()[1]
        + "\n",
        encoding="utf-8",
    )
    with pytest.raises(MediaManifestError, match="license is blank"):
        load_manifest(path)


def test_load_manifest_rejects_a_non_numeric_confidence(tmp_path: Path) -> None:
    row = render_manifest_tsv([_asset()]).splitlines()[1].split("\t")
    row[MANIFEST_COLUMNS.index("confidence")] = "very"
    path = tmp_path / "bad-confidence.tsv"
    path.write_text(
        "\t".join(MANIFEST_COLUMNS) + "\n" + "\t".join(row) + "\n", encoding="utf-8"
    )
    with pytest.raises(MediaManifestError, match="non-numeric confidence"):
        load_manifest(path)


def test_write_then_load_round_trips(tmp_path: Path) -> None:
    assets = load_manifest()
    path = tmp_path / "asset-manifest.tsv"
    assert write_manifest_tsv(assets, path) == len(assets)
    assert load_manifest(path) == assets
    # The render is a pure function of the entries, in any input order.
    assert render_manifest_tsv(list(reversed(assets))) == render_manifest_tsv(assets)


def test_sort_assets_is_the_artifact_order() -> None:
    assets = load_manifest()
    assert sort_assets(reversed(assets)) == assets


# ── Coverage ─────────────────────────────────────────────────────────────────


def test_coverage_reports_every_role_even_when_empty() -> None:
    coverage = coverage_by_role([])
    assert [c.role for c in coverage] == list(ASSET_ROLES)
    assert all(c.assets == 0 and c.entities == 0 for c in coverage)


def test_coverage_counts_distinct_entities_not_assets() -> None:
    two_for_one = [
        _asset(entity_type="art_tradition", entity_id="art-002", role="artifact-model",
               form="", url="https://example.invalid/a.stl"),
        _asset(entity_type="art_tradition", entity_id="art-002", role="artifact-model",
               form="", url="https://example.invalid/b.stl"),
    ]
    coverage = {c.role: c for c in coverage_by_role(two_for_one)}["artifact-model"]
    assert (coverage.assets, coverage.entities) == (2, 1)
    assert coverage.entity_types == ("art_tradition",)
    assert coverage_by_entity_type(two_for_one) == {"art_tradition": 1}


def test_license_partition_rolls_the_manifest_up_by_class() -> None:
    partition = license_partition(load_manifest())
    assert set(partition) <= ALLOWED_LICENSE_CLASSES
    assert sum(partition.values()) == len(load_manifest())


# ── The Commons acquisition path ─────────────────────────────────────────────


def test_build_manifest_reproduces_the_committed_artifact(tmp_path: Path) -> None:
    """The extractor, replayed, is what produced the committed manifest."""
    built = build_manifest(
        _replay_client(tmp_path),
        retrieved_at=ARTIFACT_RETRIEVED_AT,
        seed=COMMONS_SEED,
    )
    assert render_manifest_tsv(built) == MEDIA_MANIFEST_TSV.read_text(encoding="utf-8")


def test_build_manifest_reads_licence_and_checksum_from_commons(tmp_path: Path) -> None:
    built = {
        (a.entity_type, a.entity_id, a.form): a
        for a in build_manifest(
            _replay_client(tmp_path), retrieved_at=ARTIFACT_RETRIEVED_AT
        )
    }
    english = built[("language", "eng", "water")]
    assert english.checksum == "sha1:3b17ab12ed367a8bd8e639d89650e43238983e34"
    assert english.license == "CC-BY-SA-3.0"  # Commons's `cc-by-sa-3.0`, SPDX-cased
    assert english.attribution == "Dvortygirl"  # the HTML credit line, flattened
    assert "?" not in english.url  # the tracking query is stripped


def test_build_manifest_maps_a_jurisdiction_port_and_a_bare_pd_dedication(
    tmp_path: Path,
) -> None:
    built = {(a.entity_type, a.entity_id): a for a in build_manifest(
        _replay_client(tmp_path), retrieved_at=ARTIFACT_RETRIEVED_AT
    )}
    assert built[("civilization", "roman-empire")].license == "CC-BY-SA-3.0-FR"
    assert built[("musical_instrument", "charango")].license == (
        "LicenseRef-PublicDomain"
    )
    assert built[("musical_instrument", "charango")].license_class == "public-domain"


def test_commons_files_keys_a_redirected_title_by_what_was_asked_for(
    tmp_path: Path,
) -> None:
    """``File:Nl-water.ogg`` redirects; the seed keeps the name it was written with."""
    resolved = commons_files(
        _replay_client(tmp_path),
        [entry.commons_title for entry in COMMONS_SEED],
    )
    dutch = resolved["File:Nl-water.ogg"]
    assert dutch.title != "File:Nl-water.ogg"  # Commons served the redirect target
    assert dutch.url.endswith(".ogg")
    assert dutch.sha1


def test_build_manifest_refuses_a_file_commons_does_not_have(tmp_path: Path) -> None:
    empty = json.dumps({"query": {"pages": {"-1": {"title": "File:Nope.ogg",
                                                   "missing": ""}}}})
    with pytest.raises(CommonsLookupError, match="no file"):
        build_manifest(
            _replay_client(tmp_path, [empty]),
            retrieved_at=ARTIFACT_RETRIEVED_AT,
            seed=(COMMONS_SEED[0],),
        )


def test_build_manifest_refuses_a_half_provenanced_answer(tmp_path: Path) -> None:
    """A page with no licence in its extmetadata is a hard error, not a blank cell."""
    unlicensed = json.dumps(
        {
            "query": {
                "pages": {
                    "1": {
                        "title": COMMONS_SEED[0].commons_title,
                        "imageinfo": [
                            {
                                "url": "https://upload.wikimedia.org/x.ogg",
                                "descriptionurl": "https://commons.wikimedia.org/x",
                                "mime": "application/ogg",
                                "sha1": "a" * 40,
                                "extmetadata": {},
                            }
                        ],
                    }
                }
            }
        }
    )
    with pytest.raises(CommonsLookupError, match="license"):
        build_manifest(
            _replay_client(tmp_path, [unlicensed]),
            retrieved_at=ARTIFACT_RETRIEVED_AT,
            seed=(COMMONS_SEED[0],),
        )


def test_commons_lookup_reports_an_api_error(tmp_path: Path) -> None:
    body = json.dumps({"error": {"code": "badvalue", "info": "nope"}})
    with pytest.raises(CommonsLookupError, match="badvalue"):
        commons_files(_replay_client(tmp_path, [body]), ["File:Anything.ogg"])


def test_commons_lookup_reports_a_non_json_body(tmp_path: Path) -> None:
    with pytest.raises(CommonsLookupError, match="non-JSON"):
        commons_files(_replay_client(tmp_path, ["<html>502</html>"]), ["File:X.ogg"])


def test_the_seed_pairs_every_role_with_a_distinct_file() -> None:
    titles = [entry.commons_title for entry in COMMONS_SEED]
    assert len(titles) == len(set(titles)), "a file is seeded twice"
    assert {entry.role for entry in COMMONS_SEED} == set(ASSET_ROLES)
    for entry in COMMONS_SEED:
        assert entry.commons_title.startswith("File:")
        assert entry.title.strip()
        assert bool(entry.form) == (entry.role == "ipa-pronunciation")


def test_utc_now_iso_is_a_provenance_grade_stamp() -> None:
    from datetime import UTC, datetime

    stamp = utc_now_iso(lambda: datetime(2026, 8, 17, 16, 3, 6, 123456, tzinfo=UTC))
    assert stamp == "2026-08-17T16:03:06+00:00"
    check_asset(_asset(retrieved_at=stamp))
