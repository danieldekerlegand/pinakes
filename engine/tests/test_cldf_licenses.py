"""The CLDF source licences are verified from each release's own metadata (118 US-1).

Decision D4(a) makes the published CLLD datasets the linguistics substrate, and 117
moved licence tiering to admission — so a CLDF source's SPDX id has to be established
from *its own release metadata* before a single record is ingested, not inferred from a
README or from a sibling dataset. These tests pin that discipline on
:mod:`pinakes_engine.schema.cldf_licenses`: every verified id is one the class registry
already knows (so no ingested record can classify ``unknown`` at admission), every entry
carries the release + URL its licence was read at, a publisher's self-contradiction is
resolved to the *more restrictive* reading rather than the convenient one, and the
committed category specs stamp exactly what the registry holds.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from pinakes_engine.acquire.categories import load_category
from pinakes_engine.acquire.records import Provenance
from pinakes_engine.schema.cldf_licenses import (
    CLDF_LICENSES,
    UNVERIFIED_CLDF_SOURCES,
    UnverifiedLicenseError,
    is_verified,
    license_for,
    verified_license,
)
from pinakes_engine.schema.license_class import classify_license
from pinakes_engine.schema.license_gate import (
    most_restrictive_license,
    validate_license,
)

_PACKAGE_ROOT = Path(__file__).resolve().parent.parent
_CATEGORY_DIR = _PACKAGE_ROOT / "inputs" / "categories"

#: The sources 118 US-1 was asked to establish: Grambank and Concepticon before their
#: first ingest, PHOIBLE re-verified because its repo/data split was flagged as unclear.
#: Glottolog joined them in 113 US-1 — its ingest is the substrate run, and both 107's
#: and 113's own descriptions had asserted the WRONG licence (CC-BY-SA-3.0), so it is
#: exactly the case this registry exists for: the id is read from the release, not the
#: tasklist. Glottography's asher2007world joined in 113 US-2 as the range-polygon
#: source, keyed per DATASET because the organisation's ~30 releases do not share one
#: licence.
_D4_SOURCES = {
    "glottolog",
    "grambank",
    "concepticon",
    "phoible",
    "glottography-asher2007world",
}


def test_the_d4_cldf_sources_are_verified_with_their_evidence() -> None:
    assert set(CLDF_LICENSES) == _D4_SOURCES
    for source, entry in CLDF_LICENSES.items():
        assert entry.source == source
        assert entry.release, f"{source}: no release recorded"
        assert entry.metadata_url.startswith("https://"), f"{source}: no metadata URL"
        assert entry.verified_on, f"{source}: no verification date"
        assert entry.note, f"{source}: no evidence note"


def test_every_verified_id_is_registered_and_admissible() -> None:
    """A verified id must be one ``_SPDX_TO_CLASS`` knows, or ingest fails closed."""
    for source, entry in CLDF_LICENSES.items():
        assert classify_license(entry.spdx) != "unknown", (
            f"{source}: {entry.spdx} is unregistered — register it in "
            "license_class._SPDX_TO_CLASS before ingesting"
        )
        # The admission gate must accept a record stamped with it (117's fail-closed
        # refusal is what an unregistered id would trip).
        validate_license(
            Provenance(
                source=source,
                source_url=entry.metadata_url,
                source_query=entry.release,
                retrieved_at=f"{entry.verified_on}T00:00:00+00:00",
                confidence=0.8,
                license=entry.spdx,
            )
        )


def test_declared_metadata_resolves_to_the_stamped_id_or_a_recorded_conflict() -> None:
    for source, entry in CLDF_LICENSES.items():
        declared = entry.declared_spdx
        assert declared is not None, (
            f"{source}: dc:license {entry.declared!r} is not a recognised "
            "Creative-Commons URL — that is a finding, not a licence"
        )
        if source == "phoible":
            # phoible.org still asserts CC-BY-SA-3.0 on the data while the CLDF
            # release's dc:license reads CC-BY-4.0. Re-packaging must not drop a
            # share-alike duty, so the stamped id is the more restrictive of the two.
            assert declared == "CC-BY-4.0"
            assert entry.spdx == "CC-BY-SA-3.0"
            assert most_restrictive_license(declared, entry.spdx) == entry.spdx
            assert classify_license(entry.spdx) == "share-alike"
        else:
            assert declared == entry.spdx


def test_committed_categories_stamp_the_registry_license() -> None:
    """Any shipped category for a registered source carries the registry's SPDX."""
    covered: set[str] = set()
    for path in sorted(_CATEGORY_DIR.glob("*.yml")):
        spec = load_category(path)
        source = str(spec.source.params.get("source", "")).strip().lower()
        if source not in CLDF_LICENSES:
            continue
        covered.add(source)
        assert spec.source.params.get("license") == license_for(source), (
            f"{path.name}: stamps {spec.source.params.get('license')!r} but the "
            f"verified licence for {source!r} is {license_for(source)!r}"
        )
    # Every registered source ships a category (PHOIBLE before 118, Grambank in
    # 118 US-2, Concepticon in 118 US-3, Glottolog from 107, Glottography's
    # asher2007world from 109's spec as repointed by 113 US-2), so the scan can never
    # be vacuously green — and a registered source that loses its spec fails here
    # rather than going unnoticed.
    assert covered == _D4_SOURCES


def test_an_unverified_source_fails_closed() -> None:
    assert not is_verified("seshat")
    with pytest.raises(UnverifiedLicenseError):
        license_for("seshat")
    with pytest.raises(UnverifiedLicenseError):
        verified_license("seshat")
    # Nothing is currently blocked; an entry here would name the open blocker.
    assert UNVERIFIED_CLDF_SOURCES == {}
