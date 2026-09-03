# Implementation Summary: Phonetic Feature-Based Weighting

> **Status:** Archived · **Updated:** 2026-09-03 · **Owner:** pinakes

> **Archived 2026-09-03. Replaced by [`docs/explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md`](../explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md).**
> Reduced to a pointer earlier the same day (below) and moved here from
> `docs/explanation/` once it had nothing left to say that its replacement does not say
> better. It is kept, not deleted, because a reader who followed an old link to *this*
> filename deserves to be told where the content went and why — a 404 answers neither.

> **Reduced to a pointer on 2026-09-03.** This file was a second copy of
> [Phonetic Feature-Based Distance Weighting (IPA+)](../explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md): the
> same feature, the same four accuracy tables (Swedish↔Danish 13.6%, Spanish↔Portuguese
> 21.1%, Russian↔Ukrainian 10.0%, Dutch↔German 13.8%), the same cognate counts, the same
> substitution-cost examples and the same usage snippets. It even named the other document as
> *"detailed documentation"* in its own file list — so it was written as a summary of a
> document that is still here, and two copies of one fact is the same defect as two
> implementations of one behaviour.
>
> **Nothing was lost.** Its one unique section — the remaining items from the original ten
> recommendations, of which IPA+ was #1 — was moved into
> [`PHONETIC_WEIGHTING_ENHANCEMENT.md`](../explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md) under *Future
> enhancements*, marked as the list as it stood rather than a current plan.
>
> **What it said that had stopped being true**, and would have kept misleading a reader:
> every file it named lived under `server/`, which the 80-cutover deleted; the two validation
> scripts it listed (`test-phonetic-weighting.ts`, `test-all-phonetic-modes.ts`) were removed
> by 900-dead-code-paydown US-2 as uncollected by any runner; and its build-status block
> quoted a **"Server bundle: 105.4 KB"** for a server bundle that no longer exists —
> `npm run build` is the client only.

The live implementation is `services/api/src/pinakes/distance/phonetic.py`, reached through
`distance/calculator.py` and `routers/linguistic_distance.py`, and graded by
`services/api/tests/test_linguistic_distance.py`. The feature is described in full in
[`PHONETIC_WEIGHTING_ENHANCEMENT.md`](../explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md); the wider LDND
feature it belongs to is [`LINGUISTIC_DISTANCE_FEATURE.md`](../explanation/LINGUISTIC_DISTANCE_FEATURE.md).

*Original implementation date: 2025-12-24.*
