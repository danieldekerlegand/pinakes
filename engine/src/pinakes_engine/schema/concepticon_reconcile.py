"""Reconcile the Concepticon concept sets against the curated ``words-base`` lexicon.

Concepticon is ingested (category ``categories/concepticon.yml``, job
``jobs/concepticon.yml``) as one **ConceptSet** node per concept set, keyed by the
catalogue's own stable id. ``data/source/lexicons/words-base.tsv`` has always been
*informally* derived from that catalogue — each curated row carries a hand-transcribed
``concepticon`` gloss and ``concepticon_id`` — so folding the release in is a
**reconciliation**, never a rewrite: this module reports which concept sets the corpus
already curates, which are genuinely new breadth, and which carry rival evidence and
must be triaged by a human. Nothing here writes to the lexicon (Guiding Principle #8);
the driver ``scripts/reconcile_concepticon.py`` is only path-wiring + I/O.

The cascade is **id-first, then gloss**, mirroring the glottocode → ISO cascade the
typology reconciler uses, and it is deliberately conservative — a *wrong* merge would
silently corrupt a curated concept mapping, whereas a missed one merely surfaces a
candidate for triage:

#. **unmapped** — Concepticon reserves id ``0`` (gloss ``<NA>``) for "the set of all
   concepts not yet mapped to a meaningful concept set". Curated rows pointing there
   are *by definition* unmapped, so that concept set is **ambiguous**, never matched.
#. **contested gloss** — a curated row whose ``concepticon`` gloss names this concept
   set while its ``concepticon_id`` points at a different one is rival evidence:
   **ambiguous**.
#. **id agrees, gloss agrees** — **matched** (gloss comparison ignores the
   underscore-for-space transcription convention words-base uses, so
   ``NAPE_(OF_NECK)`` matches ``NAPE (OF NECK)``).
#. **id agrees, gloss differs** — **ambiguous**: either the curated id is wrong or
   upstream renamed the set. Both need a human, so neither is assumed.
#. otherwise — **new**: breadth the corpus does not yet reference.

Matching is pure and offline; the only inputs are the built node TSV and the lexicon.
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .lexicon_reconcile import DEFAULT_SAMPLE, OutcomeSample, ReconciliationSummary

DELIMITER = "\t"

#: Node overflow column holding the unmapped source columns (incl. the Concepticon id).
OVERFLOW_COLUMN = "extra"

#: Overflow key carrying the concept set's own catalogue id (CLDF ``ID``).
CONCEPTICON_ID_KEY = "ID"

#: Overflow key carrying the concept set's semantic field (for a legible report).
SEMANTIC_FIELD_KEY = "Semantic_Field"

#: The concept set Concepticon reserves for "not yet mapped" (gloss ``<NA>``).
#: A curated row pointing here carries no mapping at all, so it can never *match*.
UNMAPPED_ID = "0"

#: words-base columns holding the hand-transcribed Concepticon mapping.
LEXICON_GLOSS_COLUMN = "concepticon"
LEXICON_ID_COLUMN = "concepticon_id"
#: The curated English gloss, used only to name a row in a report sample.
LEXICON_NAME_COLUMN = "gloss_en"

_WHITESPACE_RE = re.compile(r"\s+")


def normalize_gloss(gloss: str) -> str:
    """The comparison form of a concept-set gloss.

    words-base transcribes Concepticon glosses with underscores for spaces
    (``NAPE_(OF_NECK)`` for ``NAPE (OF NECK)``), so the underscore is folded to a
    space before casefolding and collapsing runs of whitespace. Nothing else is
    stripped: the parenthetical disambiguators (``BRANCH (BIFURCATION)``) are the
    catalogue's meaning-bearing distinctions, not noise.
    """
    return _WHITESPACE_RE.sub(" ", gloss.replace("_", " ")).strip().casefold()


@dataclass(frozen=True)
class ConceptSetNode:
    """One ingested Concepticon concept set reduced to its reconciliation keys."""

    csid: str
    concepticon_id: str
    gloss: str
    definition: str
    semantic_field: str
    license: str


@dataclass(frozen=True)
class CuratedConcept:
    """One ``words-base.tsv`` row's hand-transcribed Concepticon mapping."""

    line: int
    gloss_en: str
    concepticon: str
    concepticon_id: str


def _strip_header(cell: str) -> str:
    """Canonical field name for a Neo4j-import header cell (``csid:ID`` → ``csid``)."""
    if cell.startswith(":"):
        return cell
    name, _, _suffix = cell.partition(":")
    return name


def _cell(cells: list[str], idx: dict[str, int], column: str) -> str:
    """The value of *column* in *cells*, or ``""`` when absent."""
    i = idx.get(column, -1)
    return cells[i].strip() if 0 <= i < len(cells) else ""


def _overflow(cell: str) -> dict[str, str]:
    """Parse a node's overflow JSON into a flat string mapping (``{}`` when absent)."""
    if not cell:
        return {}
    try:
        data = json.loads(cell)
    except json.JSONDecodeError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(k): str(v) for k, v in data.items() if v is not None}


def read_concept_set_nodes(path: Path) -> list[ConceptSetNode]:
    """Load a built ``corpus/nodes/conceptset.tsv`` as reconciliation concept sets.

    The Concepticon id is not a canonical schema column, so it rides in the node's
    ``extra`` overflow (the adapter leaves the release's ``ID`` column unmapped) and is
    lifted back out here. Returns an empty list if *path* does not exist or is empty.
    """
    if not path.is_file():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    if not lines:
        return []
    header = [_strip_header(c) for c in lines[0].split(DELIMITER)]
    idx = {name: i for i, name in enumerate(header)}
    sets: list[ConceptSetNode] = []
    for line in lines[1:]:
        if not line:
            continue
        cells = line.split(DELIMITER)
        gloss = _cell(cells, idx, "name")
        if not gloss:
            continue
        extra = _overflow(_cell(cells, idx, OVERFLOW_COLUMN))
        sets.append(
            ConceptSetNode(
                csid=_cell(cells, idx, "csid"),
                concepticon_id=extra.get(CONCEPTICON_ID_KEY, "").strip(),
                gloss=gloss,
                definition=_cell(cells, idx, "description"),
                semantic_field=extra.get(SEMANTIC_FIELD_KEY, "").strip(),
                license=_cell(cells, idx, "license"),
            )
        )
    return sets


def read_words_base(path: Path) -> list[CuratedConcept]:
    """Load ``data/source/lexicons/words-base.tsv``'s curated Concepticon mapping.

    Read-only by construction: this is the *curated* side of the reconciliation and no
    code path in this module writes to it.
    """
    lines = path.read_text(encoding="utf-8").splitlines()
    if not lines:
        return []
    header = lines[0].split(DELIMITER)
    idx: dict[str, int] = {}
    for position, column in enumerate(header):
        idx.setdefault(column.strip(), position)
    for required in (LEXICON_GLOSS_COLUMN, LEXICON_ID_COLUMN):
        if required not in idx:
            raise ValueError(f"{path}: no {required!r} column in header")
    curated: list[CuratedConcept] = []
    for line_number, line in enumerate(lines[1:], start=2):
        if not line:
            continue
        cells = line.split(DELIMITER)
        gloss = _cell(cells, idx, LEXICON_GLOSS_COLUMN)
        concepticon_id = _cell(cells, idx, LEXICON_ID_COLUMN)
        if not gloss and not concepticon_id:
            continue
        curated.append(
            CuratedConcept(
                line=line_number,
                gloss_en=_cell(cells, idx, LEXICON_NAME_COLUMN),
                concepticon=gloss,
                concepticon_id=concepticon_id,
            )
        )
    return curated


@dataclass(frozen=True)
class ConceptSetOutcome:
    """One ingested concept set's reconciliation decision, with the evidence."""

    csid: str
    concepticon_id: str
    gloss: str
    outcome: str
    reason: str = ""
    curated_glosses: tuple[str, ...] = ()

    def sample(self) -> OutcomeSample:
        """The bounded-report shape shared with the other reconcilers."""
        return OutcomeSample(
            csid=self.csid,
            name=f"{self.gloss} [{self.concepticon_id}]",
            matched_csid=self.reason or None,
        )


MATCHED = "matched"
NEW = "new"
AMBIGUOUS = "ambiguous"


def classify(
    concept_set: ConceptSetNode,
    by_id: dict[str, list[CuratedConcept]],
    by_gloss: dict[str, list[CuratedConcept]],
) -> ConceptSetOutcome:
    """Classify one concept set against the curated index (the module cascade)."""
    gloss_key = normalize_gloss(concept_set.gloss)
    id_rows = by_id.get(concept_set.concepticon_id, [])
    rival_rows = [
        row
        for row in by_gloss.get(gloss_key, [])
        if row.concepticon_id != concept_set.concepticon_id
    ]

    def outcome(
        kind: str, reason: str, rows: list[CuratedConcept]
    ) -> ConceptSetOutcome:
        return ConceptSetOutcome(
            csid=concept_set.csid,
            concepticon_id=concept_set.concepticon_id,
            gloss=concept_set.gloss,
            outcome=kind,
            reason=reason,
            curated_glosses=tuple(
                dict.fromkeys(f"{r.concepticon} [{r.concepticon_id}]" for r in rows)
            ),
        )

    if concept_set.concepticon_id == UNMAPPED_ID:
        return outcome(
            AMBIGUOUS,
            f"Concepticon's reserved unmapped set; {len(id_rows)} curated rows "
            "point here and none of them carries a mapping",
            id_rows,
        )
    if rival_rows:
        return outcome(
            AMBIGUOUS,
            "a curated row uses this gloss but maps it to a different concept set",
            rival_rows,
        )
    if id_rows:
        disagreeing = [
            row for row in id_rows if normalize_gloss(row.concepticon) != gloss_key
        ]
        if disagreeing:
            return outcome(
                AMBIGUOUS,
                "curated id points here but the curated gloss names another set "
                "(a wrong id upstream of curation, or an upstream rename)",
                disagreeing,
            )
        return outcome(MATCHED, "curated id and gloss both agree", id_rows)
    return outcome(NEW, "not referenced by any curated row", [])


@dataclass(frozen=True)
class ConcepticonCoverage:
    """Coverage roll-up for the Concepticon concept-set corpus.

    ``reconciliation`` is the concept-set-level outcome against ``words-base.tsv``
    (its ``incoming_total`` is :attr:`total_concept_sets`); the by-field and
    by-licence counts are the coverage the acceptance records. ``ambiguous_details``
    carries every held-for-triage decision in full — the list is what a curator acts
    on, so it is deliberately not truncated to the sample bound.
    """

    domain: str
    total_concept_sets: int
    curated_rows: int
    curated_distinct_ids: int
    concept_sets_by_license: dict[str, int]
    concept_sets_by_semantic_field: dict[str, int]
    reconciliation: ReconciliationSummary
    licenses: list[str] = field(default_factory=list)
    ambiguous_details: list[ConceptSetOutcome] = field(default_factory=list)

    def to_dict(self) -> dict[str, object]:
        """A JSON-serialisable mapping (dataclass tree → primitives)."""
        return asdict(self)


def build_coverage(
    concept_sets: list[ConceptSetNode],
    curated: list[CuratedConcept],
    *,
    domain: str = "concepticon",
    sample: int = DEFAULT_SAMPLE,
) -> ConcepticonCoverage:
    """Reconcile *concept_sets* against *curated* and roll the result up."""
    by_id: dict[str, list[CuratedConcept]] = {}
    by_gloss: dict[str, list[CuratedConcept]] = {}
    for row in curated:
        if row.concepticon_id:
            by_id.setdefault(row.concepticon_id, []).append(row)
        if row.concepticon:
            by_gloss.setdefault(normalize_gloss(row.concepticon), []).append(row)

    by_license: dict[str, int] = {}
    by_field: dict[str, int] = {}
    outcomes: list[ConceptSetOutcome] = []
    for concept_set in concept_sets:
        lic = concept_set.license or "(none)"
        by_license[lic] = by_license.get(lic, 0) + 1
        semantic_field = concept_set.semantic_field or "(unassigned)"
        by_field[semantic_field] = by_field.get(semantic_field, 0) + 1
        outcomes.append(classify(concept_set, by_id, by_gloss))

    buckets: dict[str, list[ConceptSetOutcome]] = {MATCHED: [], NEW: [], AMBIGUOUS: []}
    for decision in outcomes:
        buckets[decision.outcome].append(decision)

    def samples(kind: str) -> list[OutcomeSample]:
        ordered = sorted(buckets[kind], key=lambda d: d.gloss)
        return [d.sample() for d in ordered[:sample]]

    existing_total = len(by_id)
    reconciliation = ReconciliationSummary(
        domain=domain,
        incoming_total=len(outcomes),
        existing_total=existing_total,
        matched=len(buckets[MATCHED]),
        new=len(buckets[NEW]),
        ambiguous=len(buckets[AMBIGUOUS]),
        union_distinct=existing_total + len(buckets[NEW]),
        matched_samples=samples(MATCHED),
        new_samples=samples(NEW),
        ambiguous_samples=samples(AMBIGUOUS),
    )
    return ConcepticonCoverage(
        domain=domain,
        total_concept_sets=len(concept_sets),
        curated_rows=len(curated),
        curated_distinct_ids=existing_total,
        concept_sets_by_license=dict(sorted(by_license.items())),
        concept_sets_by_semantic_field=dict(sorted(by_field.items())),
        reconciliation=reconciliation,
        licenses=sorted(by_license),
        ambiguous_details=sorted(buckets[AMBIGUOUS], key=lambda d: d.gloss),
    )


def render_markdown(coverage: ConcepticonCoverage) -> str:
    """A human-readable Markdown coverage + reconciliation report for *coverage*."""
    c = coverage
    r = c.reconciliation
    lines = [
        f"# Concepticon concept-set coverage — {c.domain}",
        "",
        "Concepticon's concept sets ingested through the reusable `cldf-dump` adapter "
        "(category `concepticon.yml`) and reconciled against "
        "`data/source/lexicons/words-base.tsv` by the **id-first, then gloss** "
        "cascade (`schema/concepticon_reconcile.py`). The lexicon is read-only here: "
        "an **ambiguous** concept set is held for human triage and is never "
        "auto-merged, and no curated cell is rewritten (Guiding Principle #8).",
        "",
        "## Coverage",
        "",
        "| metric | count |",
        "| --- | --- |",
        f"| concept sets ingested | {c.total_concept_sets} |",
        f"| curated rows (words-base.tsv) | {c.curated_rows} |",
        f"| distinct concept sets words-base references | {c.curated_distinct_ids} |",
    ]
    for lic, count in c.concept_sets_by_license.items():
        lines.append(f"| concept sets — licence `{lic}` | {count} |")
    lines += [
        "",
        "## Reconciliation against words-base.tsv",
        "",
        "| metric | count |",
        "| --- | --- |",
        f"| concept sets (incoming) | {r.incoming_total} |",
        f"| concept sets words-base references (existing) | {r.existing_total} |",
        f"| matched (already curated) | {r.matched} |",
        f"| new (breadth to add) | {r.new} |",
        f"| ambiguous (held for triage) | {r.ambiguous} |",
        f"| **union distinct** | **{r.union_distinct}** |",
        "",
        f"### Ambiguous — held for triage ({len(c.ambiguous_details)})",
        "",
    ]
    if c.ambiguous_details:
        lines.append("| concept set | id | curated evidence | why |")
        lines.append("| --- | --- | --- | --- |")
        for d in c.ambiguous_details:
            evidence = ", ".join(d.curated_glosses[:4]) or "_none_"
            lines.append(
                f"| {d.gloss} | {d.concepticon_id} | {evidence} | {d.reason} |"
            )
    else:
        lines.append("_none_")
    lines += ["", f"### Matched (first {len(r.matched_samples)})", ""]
    if r.matched_samples:
        lines.append("| concept set | csid |")
        lines.append("| --- | --- |")
        for s in r.matched_samples:
            lines.append(f"| {s.name} | {s.csid} |")
    else:
        lines.append("_none_")
    lines += ["", f"### New (first {len(r.new_samples)})", ""]
    if r.new_samples:
        lines.append("| concept set | csid |")
        lines.append("| --- | --- |")
        for s in r.new_samples:
            lines.append(f"| {s.name} | {s.csid} |")
    else:
        lines.append("_none_")
    lines += [
        "",
        "## Concept sets by semantic field",
        "",
        "| field | count |",
        "| --- | --- |",
    ]
    for name, count in sorted(
        c.concept_sets_by_semantic_field.items(), key=lambda kv: (-kv[1], kv[0])
    ):
        lines.append(f"| {name} | {count} |")
    lines.append("")
    return "\n".join(lines) + "\n"


def reconcile_concepticon_against_words_base(
    nodes_tsv: Path,
    words_base_tsv: Path,
    *,
    domain: str = "concepticon",
    sample: int = DEFAULT_SAMPLE,
) -> ConcepticonCoverage:
    """Load the built concept-set nodes + the curated lexicon and build the report."""
    return build_coverage(
        read_concept_set_nodes(nodes_tsv),
        read_words_base(words_base_tsv),
        domain=domain,
        sample=sample,
    )
