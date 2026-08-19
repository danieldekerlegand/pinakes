"""Verified SPDX licences for the published CLDF releases pinakes ingests.

A CLDF release is redistributed content, so its licence is part of the *admission*
decision (``license_gate``), not something reconstructed at publication. This module
is the evidence-bearing registry behind that decision for the CLLD-published
linguistics substrate (Decision D4(a),
``docs/decisions/DECISION-D4-CLDF-AND-WIKIBASE.md`` §2): a source id maps to a
:class:`VerifiedLicense` recording **the SPDX id pinakes stamps**, the raw
``dc:license`` value it was read from, the **release** that value belongs to, and the
**URL** the metadata was read at.

It is deliberately the sibling of :mod:`pinakes_engine.schema.lexibank_licenses` — that
one keys a *Lexibank dataset id* → SPDX for a collection whose licence varies per
dataset; this one keys a *pinakes source id* → the licence verified from that dataset's
own CLDF release metadata, with the citation attached so a reviewer can re-check it
rather than take it on faith.

Two disciplines this registry exists to enforce:

- **Fail closed.** :func:`license_for` raises for an unregistered source rather than
  returning a default. A source whose licence cannot be established from its own
  release metadata belongs in :data:`UNVERIFIED_CLDF_SOURCES` and is **not ingested** —
  an unverifiable licence classifies ``unknown`` at admission, which is
  all-rights-reserved, not a permissive fallback.
- **Never loosen a licence by re-packaging.** Where a publisher's own statements
  disagree (PHOIBLE, below), the **more restrictive** verified statement is what
  pinakes stamps, and the disagreement is recorded on the entry rather than silently
  resolved in favour of the convenient reading.

Keep this module free of I/O and of network access: the verification happens once, by a
human, and its *result* is what is committed here. ``docs/explanation/ATTRIBUTION.md``
carries the same table in prose for the attribution notice.
"""

from __future__ import annotations

from dataclasses import dataclass

from pinakes_engine.schema.lexibank_licenses import spdx_from_license_url


class UnverifiedLicenseError(LookupError):
    """Raised when a CLDF source has no verified licence in this registry."""

    def __init__(self, source: str, reason: str = "") -> None:
        self.source = source
        self.reason = reason
        detail = f": {reason}" if reason else ""
        super().__init__(
            f"CLDF source {source!r} has no verified licence in cldf_licenses"
            f"{detail}; verify it against the release's own CLDF metadata and "
            "register it before ingesting — an unverified source is not ingested"
        )


@dataclass(frozen=True)
class VerifiedLicense:
    """One CLDF release's licence, with the evidence it was established from.

    ``spdx`` is the id stamped on every record the source contributes (and therefore
    the value the category spec's ``source.params.license`` must carry). ``declared``
    is the raw ``dc:license`` value read from ``metadata_url`` at ``verified_on``; the
    two differ only where a publisher's statements conflict, and ``note`` then records
    how the conflict was resolved.
    """

    source: str
    spdx: str
    declared: str
    release: str
    metadata_url: str
    verified_on: str
    note: str = ""

    @property
    def declared_spdx(self) -> str | None:
        """The SPDX id the release's own ``dc:license`` URL normalises to.

        ``None`` when the declared value is not a recognised Creative-Commons URL —
        which is itself a finding, not a licence.
        """
        return spdx_from_license_url(self.declared)


#: pinakes source id → the licence verified from that release's own CLDF metadata.
#: Each entry was read from ``metadata_url`` on ``verified_on``; re-read it (rather
#: than trusting a README or a secondary summary) before bumping a release.
CLDF_LICENSES: dict[str, VerifiedLicense] = {
    "glottolog": VerifiedLicense(
        source="glottolog",
        spdx="CC-BY-4.0",
        declared="https://creativecommons.org/licenses/by/4.0/",
        release=(
            "Glottolog 5.3 as CLDF (glottolog/glottolog-cldf v5.3, "
            "Glottolog database 5.3)"
        ),
        metadata_url=(
            "https://raw.githubusercontent.com/glottolog/glottolog-cldf/v5.3/cldf/"
            "cldf-metadata.json"
        ),
        verified_on="2026-08-19",
        note=(
            "LICENCE CORRECTION carried by Decision D4(a) and executed here (113 "
            "US-1): tasklists 107 and 113 were originally written stating Glottolog "
            "is CC-BY-SA-3.0. It is not, and stamping it share-alike would have "
            "propagated a duty the licence does not impose onto the permissive core. "
            "The v5.3 release's own `cldf/cldf-metadata.json` declares "
            '`"dc:license": "https://creativecommons.org/licenses/by/4.0/"`, its '
            'top-level `metadata.json` declares `"license": "CC-BY-4.0"`, and the '
            "repository ships the CC BY 4.0 legal code as LICENSE — three agreeing "
            "statements, no repo/data split to resolve. Note the release's own "
            '`dc:title` is stale ("Glottolog database 5.2.1 as CLDF") while '
            "`metadata.json`, the CHANGELOG and the tag all read 5.3; that is an "
            "upstream title bug and does not touch the licence."
        ),
    ),
    "grambank": VerifiedLicense(
        source="grambank",
        spdx="CC-BY-4.0",
        declared="https://creativecommons.org/licenses/by/4.0/",
        release="Grambank v1.0 (repository grambank/grambank v1.0.2)",
        metadata_url=(
            "https://raw.githubusercontent.com/grambank/grambank/master/cldf/"
            "StructureDataset-metadata.json"
        ),
        verified_on="2026-08-18",
        note=(
            "The release's own StructureDataset metadata declares "
            '`"dc:title": "Grambank v1.0"` and '
            '`"dc:license": "https://creativecommons.org/licenses/by/4.0/"`. The '
            "repository's LICENSE file is the CC BY 4.0 legal code, so the code and "
            "the data carry the same terms and there is no repo/data split to resolve."
        ),
    ),
    "concepticon": VerifiedLicense(
        source="concepticon",
        spdx="CC-BY-4.0",
        declared="https://creativecommons.org/licenses/by/4.0/",
        release=(
            "CLLD Concepticon as CLDF dataset — concepticon-data v3.4.0 "
            "(concepticon/concepticon-cldf v3.4.0-1-g568d3f1)"
        ),
        metadata_url=(
            "https://raw.githubusercontent.com/concepticon/concepticon-cldf/master/"
            "cldf/Wordlist-metadata.json"
        ),
        verified_on="2026-08-18",
        note=(
            "The curation repository concepticon/concepticon-data carries NO LICENSE "
            "file (raw.githubusercontent.com returns 404), which is what made "
            "Concepticon's licence an open question. The CLDF *release* resolves it "
            "from its own metadata: `\"dc:license\": {\"url\": "
            '"https://creativecommons.org/licenses/by/4.0/", "name": "Creative '
            'Commons Attribution 4.0 International License"}`, and the release repo '
            "ships the CC BY 4.0 legal code as its LICENSE. pinakes ingests the CLDF "
            "release, so that is the artifact whose terms apply."
        ),
    ),
    "glottography-asher2007world": VerifiedLicense(
        source="glottography-asher2007world",
        spdx="CC-BY-4.0",
        declared="https://creativecommons.org/licenses/by/4.0/",
        release=(
            "Glottography dataset derived from Asher & Moseley 2007 \"Atlas of the "
            "World's Languages\" (Glottography/asher2007world, Zenodo concept DOI "
            "10.5281/zenodo.15287257)"
        ),
        metadata_url=(
            "https://raw.githubusercontent.com/Glottography/asher2007world/HEAD/"
            "cldf/contemporary/contemporary-metadata.json"
        ),
        verified_on="2026-08-19",
        note=(
            "The range-polygon source 109 asked for and D4(a) makes the substrate "
            "for it (113 US-2). Verified per DATASET, not per organisation: "
            "Glottography publishes ~30 digitised map datasets and they do NOT share "
            "one licence — github's licence detection reads NOASSERTION on "
            "wurm1981pacific, haynie2019modern and bowern2021australia, so a "
            "`glottography` blanket key would have stamped a licence some of them do "
            "not carry. asher2007world states CC-BY-4.0 three times over: the "
            "release's own contemporary/traditional CLDF metadata declares "
            '`"dc:license": "https://creativecommons.org/licenses/by/4.0/"`, the '
            'repository\'s top-level `metadata.json` declares `"license": '
            '"CC-BY-4.0"`, and the README repeats it in prose. The underlying atlas '
            "(Asher & Moseley 2007, Routledge) is of course not itself open — what "
            "is licensed here is Glottography's geo-referenced digitisation, which "
            "is the artifact pinakes ingests, and its `dc:bibliographicCitation` "
            "carries the atlas citation onto every record."
        ),
    ),
    "phoible": VerifiedLicense(
        source="phoible",
        spdx="CC-BY-SA-3.0",
        declared="https://creativecommons.org/licenses/by/4.0/",
        release=(
            "PHOIBLE 2.0.1 (cldf-datasets/phoible v2.0.1-1-g7cde4cb, generated from "
            "phoible/dev v2.0-54-g435f657)"
        ),
        metadata_url=(
            "https://raw.githubusercontent.com/cldf-datasets/phoible/master/cldf/"
            "StructureDataset-metadata.json"
        ),
        verified_on="2026-08-18",
        note=(
            "CONFLICT, resolved conservatively. The CLDF release's `dc:license` reads "
            "https://creativecommons.org/licenses/by/4.0/ (CC-BY-4.0) and the release "
            "repository ships the CC BY 4.0 legal code, but PHOIBLE's own publication "
            "at https://phoible.org states the data 'is licensed under a Creative "
            "Commons Attribution-ShareAlike 3.0 Unported License'. A re-packager "
            "cannot drop a share-alike duty the rightsholder still asserts, so pinakes "
            "keeps the MORE RESTRICTIVE CC-BY-SA-3.0 (unchanged from the shipped "
            "`categories/phoible.yml`). Separately, the upstream development "
            "repository phoible/dev is GPL-3.0 — that covers the aggregation SCRIPTS, "
            "not the redistributed data, and pinakes takes no bytes from it: the "
            "ingest reads the cldf-datasets/phoible distribution only."
        ),
    ),
}

#: Sources whose licence could NOT be established from their own release metadata,
#: mapped to the blocker. A source listed here is **not ingested**: it would classify
#: ``unknown`` at admission, which ``license_gate`` refuses by design. Empty is the
#: healthy state — an entry here is a piece of open due diligence, not a waiver.
UNVERIFIED_CLDF_SOURCES: dict[str, str] = {}


def license_for(source: str) -> str:
    """SPDX licence id for a registered CLDF *source*.

    Raises :class:`UnverifiedLicenseError` for an unregistered or explicitly
    unverified source — there is no default, because defaulting a licence is exactly
    the error this registry exists to prevent.
    """
    key = source.strip().lower()
    entry = CLDF_LICENSES.get(key)
    if entry is None:
        raise UnverifiedLicenseError(key, UNVERIFIED_CLDF_SOURCES.get(key, ""))
    return entry.spdx


def verified_license(source: str) -> VerifiedLicense:
    """The full evidence record for a registered CLDF *source*."""
    key = source.strip().lower()
    entry = CLDF_LICENSES.get(key)
    if entry is None:
        raise UnverifiedLicenseError(key, UNVERIFIED_CLDF_SOURCES.get(key, ""))
    return entry


def is_verified(source: str) -> bool:
    """Whether *source* has a verified licence and may therefore be ingested."""
    return source.strip().lower() in CLDF_LICENSES
