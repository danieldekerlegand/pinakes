# What the docs sweep archived, left alone, and could not verify — 901 US-3

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

The closing record of **901-docs-tell-the-truth**. US-1 made every document reachable,
banner-stamped and in a legal directory; US-2 read the documents against the tree and
corrected what had drifted. This is the third question, and the one the first two could not
answer: **which documents should stop being presented as current, and what does this sweep
still not know?**

Same genre as [`dead-code-undecidable-us3.md`](dead-code-undecidable-us3.md), and for the
same reason. A sweep that reports only what it changed is a sweep whose limits a reader has
to guess at.

---

## 1. Archived on 2026-09-03 — three documents

Nothing was deleted. Each moved to `docs/archive/` with a note at the top naming what
replaced it and when, and each `Status:` banner now reads `Archived`.

| Was | Now | Replaced by |
|---|---|---|
| `docs/explanation/IMPLEMENTATION_SUMMARY.md` | [`docs/archive/IMPLEMENTATION_SUMMARY.md`](../archive/IMPLEMENTATION_SUMMARY.md) | [`explanation/PHONETIC_WEIGHTING_ENHANCEMENT.md`](PHONETIC_WEIGHTING_ENHANCEMENT.md) |
| `docs/explanation/MIGRATION_SUMMARY.md` | [`docs/archive/MIGRATION_SUMMARY.md`](../archive/MIGRATION_SUMMARY.md) | nothing — it is a record, not a description |
| `docs/guides/ralph-workflow.md` | [`docs/archive/ralph-workflow.md`](../archive/ralph-workflow.md) | Chief (`.chief/`, `tasks/chief/`) |

**The bar these three met, and the reason it is not a wider net.** The Diataxis restructure
that built this `docs/` tree (`a43d7e1f`, 2026-08-14) wrote its own rule into the commit
message: *"Nothing was newly archived on a guess. Files land in `archive/` only when they
already say they are superseded."* All three of these now say so in their own banners —
US-2 put that sentence there after reading each against the tree, and the move is the
consequence, not a fresh judgement. Applying the same rule is also why the list stops at
three (§2.3).

Two consequences worth stating out loud:

- **`docs/guides/` no longer exists.** `ralph-workflow.md` was its only file. The standard's
  seven directories are the *permitted* set, not a required one, and git cannot track an empty
  directory — so `docs/README.md` now says in the Guides section that pinakes has no
  task-oriented guide, rather than leaving a heading a reader reads as an omission. That is a
  real gap in this repo's documentation and it is better stated than hidden.
- **A same-day correction was itself wrong, and is corrected in place.** US-2's blockquote in
  `ralph-workflow.md` asserted that `docs/archive/ralphy/` "does not exist either". It does —
  committed since `a2ce13ad`, holding `run-ralphy.sh`, `ralphy-progress.txt`,
  `ralph-progress.txt` and `completed/`. The claim is struck and named as wrong in the file
  itself. A correction of record that is wrong is worse than the drift it replaced, because it
  is written in the voice that asks to be believed.

---

## 2. Left alone, on purpose

### 2.1 History, not staleness

A document that records what was true on a date is not out of date; it is *dated*, which is a
different thing and the thing it was written to be. None of the following was touched:

- **`docs/decisions/` (3 ADRs).** Immutable by construction — a decision is superseded by a
  successor decision, never edited and never archived for looking old.
- **Dated run records under `docs/explanation/`:** the `dead-code-*` trio, the
  `wikibase-assessment-us1/us2` and `wikibase-full-corpus-us3` and
  `wikibase-property-ontology-us3` reports, `derived-read-index-us2.md`,
  `data-population-pilot-report.md`, `civilizations-app-verification.md`,
  `browser-verification-coverage.md`, `lugh-corpus-cascade.md`. Each is an observation with a
  date on it.
- **`docs/archive/` itself, and `tasks/chief/completed/`.** Both are skipped as *citers* by
  `scripts/check-doc-links.mjs`, which writes the reasoning into the source: an archived
  document's links "described the tree AS IT WAS", and repointing them would make it
  misrepresent what it documented. The one exception is mechanical: where *this* sweep's own
  moves broke a relative link inside a moved file, the link was repointed at the same target
  it always named. That preserves what the document said; leaving it dangling would not.
- **`engine/ralph/`**, declared in `docs/.linkignore` by US-1 with its reasoning written out.

### 2.2 Generated, so not hand-editable

`corpus-tier-report.md`, `curated-spine-delta-report.md` and `original-work-report.md` are
rendered by `scripts/<same-name>.ts` and byte-pinned by a matching `*.test.ts`.
`coverage-report.md` is likewise generated. They change by re-rendering, never by editing.

### 2.3 The three lugh documents — the closest call in this sweep

[`ml-baselines.md`](ml-baselines.md), [`rule-adherence-tier.md`](rule-adherence-tier.md) and
[`reference/slm-prompt-contract.md`](../reference/slm-prompt-contract.md) all describe code
and manifests under `ml/`, **which is not in this repo** — it was extracted to the private
`lugh` repo ([`LUGH-EXTRACTION-PLAN.md`](LUGH-EXTRACTION-PLAN.md)). Seven documents of exactly
that genre already sit in `docs/archive/` (the `slm-pilot-*` set, `finetune-runbook.md`,
`graphrag-runbook.md`, `kgqa-dataset.md`, `insimul-datasets.md`). Consistency argues these
three belong there too, and that argument was taken seriously before being declined.

They stay live because:

1. **They do not say they are superseded.** Each carries `Status: Current` plus a banner
   saying the paths below are relative to a lugh checkout. That is a *relocated subject*, not
   a superseded document — and the restructure's rule (§1) is explicitly a rule against
   archiving on a guess. The seven that went to `archive/` in `a43d7e1f` went because they
   already said so; these did not, and still do not.
2. **`slm-prompt-contract.md` is a contract another codebase codes against.** Archiving the
   only description of a live interface, on the grounds that its implementation moved, would
   mislabel it.

If lugh republishes these under its own `docs/`, they become genuine duplicates and the answer
changes. That is a decision for whoever sees both trees, and it is recorded here so it is not
re-derived from scratch.

### 2.4 Checked and found current

`VISUALIZATION_REFACTOR_SUMMARY.md` reads like a dated summary and is not one: the files it
links (`web/src/contexts/VisualizationContext.tsx`,
`web/src/lib/visualization/data-transformers.ts`) exist at the paths it gives. Left as
`Status: Current`.

### 2.5 Fenced off by the tasklist

`ROADMAP.md` and the roadmap plans under `docs/*/roadmap/` were reconciled portfolio-wide on
2026-09-02/03 against their own evidence standard, and this tasklist is explicitly not to
re-mark them. They received path repoints only, never a change to a claim.

---

## 3. What this sweep did NOT verify

**The headline: this sweep cannot claim the docs are now true.** It can claim that every
internal link resolves, that every file is stamped and indexed, and that the specific claims
US-2 read against the tree were corrected. "The documents are true" is a stronger statement
than the method supports, and no part of this tasklist establishes it.

What that leaves open, specifically:

1. **Machine-checkable ≠ correct.** The gate (`scripts/check-doc-links.mjs`) proves a link
   *target exists*. It cannot tell whether the link points at the *right* document, whether a
   paragraph describes the code beside it, or whether a number is current. Every one of those
   was checked by hand or not at all.
2. **Nothing was executed to confirm a claim**, beyond the repo's own suites running green.
   Commands quoted in runbooks were read, not run.
3. **No browser was opened.** Every UI, screenshot and rendering claim in
   `browser-verification-coverage.md`, `civilizations-app-verification.md`, `i18n.md`,
   `pwa-offline.md` and `VISUALIZATION_REFACTOR_SUMMARY.md` is unverified by this sweep.
4. **Measured numbers that were carried forward, not re-taken** — flagged in each document,
   listed here so the set is in one place: the IPA+ accuracy percentages and cognate counts
   (2025-12-24, against the deleted TypeScript implementation); `populated-graph-runbook.md`'s
   per-label load counts (which predate the 113 Glottolog ingestion and read roughly 8× low
   for `Language`); every metric table and artifact hash in `ml-baselines.md` and the archived
   pilot reports (produced by pipelines that now live in lugh and cannot be run from this
   checkout).
5. **`docs/archive/` and `docs/decisions/` were read but deliberately not corrected** (§2.1).
   Their contents are *not* asserted to be accurate about today's tree — the banner is the
   only claim being made about them.
6. **Cross-repo claims were not checked against the other checkouts.** Statements about koine,
   agora, rosetta and insimul were left as written. The one cross-repo fact this sweep did
   verify is negative: `ml/` is absent from this tree.
7. **Banner `Updated:` dates are commit dates, not review dates.** US-1 set each from that
   file's own last commit. A banner therefore says when the file last changed, not when anyone
   last checked whether it was right.
8. **Twelve dead `server/CLAUDE.md` pointers remain in Python code comments** under
   `services/api/src/**` and `services/api/tests/**`. US-2 verified that the lessons those
   comments invoke are real and left the pointers for a code sweep; they are still there.
9. **The counts in this tasklist's own PRD did not reproduce**, in both directions. It was
   measured before 900-dead-code-paydown merged, so US-1 found 20 dead links against a stated
   18 and 16 unbannered files against a stated 14. Separately, US-1 reported "68 of 68" files
   banner-stamped; `git ls-files` counts **71** `.md` files under `docs/` today and on `main`,
   and all 71 carry a banner (re-measured for this document). The 68 could not be reproduced.
   Numbers in a report are worth exactly the measurement behind them, including these.

---

## Related

- [Dead-code inventory — 900 US-1](dead-code-inventory-us1.md) ·
  [removal — US-2](dead-code-removal-us2.md) ·
  [what the sweep could not decide — US-3](dead-code-undecidable-us3.md)
- The documentation standard this tree follows:
  `rosetta/docs/reference/documentation-standard.md`
- The index that makes a document exist: [`docs/README.md`](../README.md)
