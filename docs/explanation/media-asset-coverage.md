# Real Media Asset Coverage

> **Status:** Current · **Updated:** 2026-08-17 · **Owner:** pinakes

The client reads the versioned manifest at `/api/media-manifest`. The API returns
both the validated asset rows and role/entity-type counts in the same report-shaped
response used by `/api/data-quality`; a missing entity remains a deliberate
fallback rather than an invented asset.

As of 2026-08-17, the committed seed contains **34 real assets across 29 distinct
entities and 5 entity types**:

| Role | Media | Real assets | Distinct entities | Entity types |
|---|---|---:|---:|---|
| `ipa-pronunciation` | audio | 15 | 15 | `language` |
| `music-pronunciation` | audio | 11 | 11 | `music_tradition`, `musical_instrument` |
| `artifact-model` | model | 8 | 3 | `art_tradition`, `civilization` |

The real-asset surface therefore covers all **3/3 manifest roles** and **5 entity
types**. The long tail of language forms, music traditions, and artifacts remains
on the existing Web Speech, media-table, or placeholder-pedestal fallback. IPA
recordings are only selected when the manifest form exactly matches the requested
word, preventing a recording for one concept from being played for another.

Every real row keeps its source URL, licence, attribution, retrieval timestamp,
and checksum. The audio and museum viewers show the licence/credit when a real row
is selected; entities without a matching row retain the prior fallback behavior.
