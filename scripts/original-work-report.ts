/**
 * Original-work derivation + audit (140 US-1).
 *
 * 2,543 node rows carry the fail-closed `unknown` licence sentinel
 * (`backfill-lexicon-licenses.ts`: "an unregistered SPDX id is treated as
 * all-rights-reserved by the engine"), and that script's own comment says the
 * sentinel stands on mixed and unverified files "until curation establishes a
 * ROW-LEVEL source licence". This is that curation's first half: it establishes
 * WHICH of those rows are **original work** — authored in this repository rather
 * than taken from any provider — by a rule that can be re-run, and audits the rest.
 *
 * The rule, applied to a canonical node row:
 *
 *   1. its file is not covered by a documented single upstream
 *      ({@link LICENSE_BY_FILE}) — a file-level licence IS an established
 *      provenance, so nothing inside such a file is this project's own work;
 *   2. its acquisition `source` is `pinakes` (the export's {@link EXPORT_SOURCE}); and
 *   3. it carries **no external provenance anchor** — every one of
 *      {@link PROVENANCE_ANCHORS} is empty.
 *
 * Note what the rule does NOT read: the row's current `license`. That is
 * deliberate. A rule keyed on the sentinel would answer "nothing is original
 * work" the moment the dedication (US-2) rewrote those cells, and the guard
 * (US-3) would have nothing left to check. The set is a property of the rows'
 * provenance, so the same derivation holds before and after; what moves is the
 * `byLicense` breakdown printed beside it.
 *
 * A row that fails the rule while still at the sentinel is listed under
 * *excluded* and stays there — fail-closed is the default, and curation only ever
 * moves a row out of it by evidence. Nothing here writes a licence: the
 * derivation is the input to the dedication, and re-deriving is what keeps the
 * set from going stale — a hand-maintained list of 2,543 ids is wrong the first
 * time a row is added.
 *
 * WHY A BIBLIOGRAPHIC CITATION IS NOT AN UPSTREAM. 480 in-scope rows carry a
 * `sources` cell (the export's `source_query`), and they read as academic
 * citations — "White 2008; Higham 2002" — not as dataset handles. A citation
 * supports a hand-authored claim; it does not trace bytes taken from a licensed
 * corpus, and the facts it vouches for are not copyrightable. So a citation alone
 * does not disqualify a row. That is the single judgement inside the rule, and it
 * is written down here with every cited row's value listed, so it can be checked
 * rather than trusted.
 *
 * Pure over a lexicons dir (`buildOriginalWorkReport`); `writeReport` does the
 * filesystem side. Emits two committed artifacts, both pinned against the live
 * corpus by `scripts/original-work-report.test.ts`:
 *
 *   - docs/reference/original-work-report.json  (machine-readable)
 *   - docs/explanation/original-work-report.md  (the audit a human reads)
 *
 * Re-run after any node-lexicon change that moves a `license` cell or a
 * provenance anchor:  npx tsx scripts/original-work-report.ts
 */
import fs from "node:fs";
import path from "node:path";
import { nodeFiles } from "@contracts/lexicon-mapping";
import { LICENSE_BY_FILE, UNKNOWN_LICENSE } from "./backfill-lexicon-licenses.ts";
import { EXPORT_SOURCE } from "./export-for-engine.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const JSON_OUT = path.join(REPO_ROOT, "docs", "reference", "original-work-report.json");
const MD_OUT = path.join(REPO_ROOT, "docs", "explanation", "original-work-report.md");

/**
 * The columns that anchor a row to something outside this repository. Any one of
 * them non-empty means the row traces to an upstream whose terms govern it, so it
 * is NOT original work and stays at the sentinel until that upstream is verified.
 *
 * The list spans both forms of a node row deliberately: `glottocode` exists only
 * in the lexicon TSVs, while `getty_id` / `tgn_id` / `pleiades_id` exist only in
 * the canonical export header. A column a row does not have cannot anchor it, so
 * an absent column simply is not an anchor — checking the union means the rule
 * reads the same whether it is pointed at `data/source/lexicons/*.tsv` or at
 * `build/corpus/nodes/*.tsv`.
 */
export const PROVENANCE_ANCHORS = [
  "wikidata_qid",
  "getty_id",
  "tgn_id",
  "pleiades_id",
  "glottocode",
  "source_url",
  "retrieved_at",
] as const;

/** The SPDX id original work is dedicated under (US-2 assigns it; this file only derives). */
export const ORIGINAL_WORK_LICENSE = "CC0-1.0";

/** The bibliographic-citation column, `source_query` in the canonical export. */
export const CITATION_COLUMN = "sources";

/** Anchor column → the value that disqualified the row, in {@link PROVENANCE_ANCHORS} order. */
export type RowAnchors = Readonly<Record<string, string>>;

/**
 * A node row's identity, enough to find it again. The lexicon file is part of the
 * key: `id` is unique within a file but not across the several files that share a
 * canonical node type (three lexicons become `place`).
 */
export interface RowRef {
  readonly file: string;
  readonly id: string;
  readonly name: string;
}

/** An in-scope row the rule rejected; it keeps the fail-closed sentinel. */
export interface ExcludedRow extends RowRef {
  readonly sourceId: string;
  readonly license: string;
  readonly anchors: RowAnchors;
}

/** A derived-set row whose only stated provenance is a bibliographic citation. */
export interface CitedRow extends RowRef {
  readonly citation: string;
}

/** Row counts keyed by lexicon file or canonical node type (deterministic order). */
export interface CountBucket {
  readonly key: string;
  readonly node: string;
  readonly rows: number;
}

export interface OriginalWorkReport {
  readonly version: string;
  readonly rule: {
    readonly sourceId: string;
    readonly anchors: readonly string[];
    readonly fileLevelUpstreams: readonly string[];
    readonly sentinel: string;
    readonly dedicatedLicense: string;
    readonly licenceIndependent: string;
    readonly citationsAreNotUpstreams: string;
  };
  /** What the rule was applied to, and what it deliberately did not reach. */
  readonly scope: {
    readonly nodeFiles: number;
    readonly nodeRows: number;
    readonly fileLicensedFiles: readonly string[];
    readonly fileLicensedRows: number;
    readonly rows: number;
    readonly lexiconFiles: number;
    readonly nodeTypes: number;
    readonly byNodeType: readonly CountBucket[];
    readonly byFile: readonly CountBucket[];
  };
  /** The `source == pinakes` clause, counted rather than assumed. */
  readonly sourceCheck: {
    readonly expected: string;
    readonly rows: number;
    readonly matching: number;
    readonly basis: string;
  };
  /** The derived set: counts only, never a list of ids (a list goes stale). */
  readonly originalWork: {
    readonly rows: number;
    readonly byLicense: Readonly<Record<string, number>>;
    readonly byNodeType: readonly CountBucket[];
    readonly byFile: readonly CountBucket[];
  };
  /** Every in-scope row the rule rejected, named — these stay at the sentinel. */
  readonly excluded: {
    readonly rows: number;
    readonly byLicense: Readonly<Record<string, number>>;
    readonly byAnchor: Readonly<Record<string, number>>;
    readonly byFile: readonly CountBucket[];
    readonly entries: readonly ExcludedRow[];
  };
  /** The judgement call, itemised. */
  readonly citations: {
    readonly column: string;
    readonly exportColumn: string;
    readonly rowsInScope: number;
    readonly rowsInDerivedSet: number;
    readonly entries: readonly CitedRow[];
  };
}

/**
 * The acquisition-source id of a node row.
 *
 * The canonical export stamps every row's `source` column with
 * {@link EXPORT_SOURCE}; the lexicon TSVs carry no such column, because the
 * curated corpus IS that source. So a lexicon row resolves to the same id the
 * export would give it, and the clause reads identically against either form —
 * which is what lets a corpus row bearing some other `source` be rejected.
 */
export function rowSourceId(row: Readonly<Record<string, string>>): string {
  const stored = (row["source"] ?? "").trim();
  return stored === "" ? EXPORT_SOURCE : stored;
}

/** Every external provenance anchor present on a row (empty ⇒ unanchored). */
export function anchorsOn(row: Readonly<Record<string, string>>): RowAnchors {
  const found: Record<string, string> = {};
  for (const column of PROVENANCE_ANCHORS) {
    const value = (row[column] ?? "").trim();
    if (value !== "") found[column] = value;
  }
  return found;
}

/** True when a lexicon file's whole content is covered by one documented upstream. */
export function hasFileLevelUpstream(file: string): boolean {
  return Object.prototype.hasOwnProperty.call(LICENSE_BY_FILE, file);
}

/**
 * The rule itself: original work is an unanchored `source: pinakes` row in a file
 * with no documented file-level upstream.
 *
 * Deliberately blind to the row's current `license` — the derivation prints that
 * as a breakdown, and the guard (US-3) applies the same predicate to rows already
 * claiming {@link ORIGINAL_WORK_LICENSE}. One rule, two readers, one answer.
 */
export function isOriginalWork(
  row: Readonly<Record<string, string>>,
  file: string,
): boolean {
  return (
    !hasFileLevelUpstream(file) &&
    rowSourceId(row) === EXPORT_SOURCE &&
    Object.keys(anchorsOn(row)).length === 0
  );
}

function parseTsv(filePath: string): Record<string, string>[] {
  const lines = fs
    .readFileSync(filePath, "utf-8")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");
  if (lines.length === 0) return [];
  const header = lines[0].split("\t");
  return lines.slice(1).map((line) => {
    const cells = line.split("\t");
    return Object.fromEntries(header.map((column, index) => [column, cells[index] ?? ""]));
  });
}

type Buckets = Map<string, { node: string; rows: number }>;

function tally(counts: Buckets, key: string, node: string): void {
  const seen = counts.get(key);
  counts.set(key, { node, rows: (seen?.rows ?? 0) + 1 });
}

function bucketsFrom(counts: Buckets): CountBucket[] {
  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, { node, rows }]) => ({ key, node, rows }));
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

/** Sorted-key copy, so a count map is deterministic whatever order it was filled in. */
function sortedCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Pure: derive the originally-authored set from a lexicons directory. */
export function buildOriginalWorkReport(lexiconsDir: string): OriginalWorkReport {
  const scopeByFile: Buckets = new Map();
  const scopeByNode: Buckets = new Map();
  const derivedByFile: Buckets = new Map();
  const derivedByNode: Buckets = new Map();
  const excludedByFile: Buckets = new Map();
  const excluded: ExcludedRow[] = [];
  const cited: CitedRow[] = [];
  const byAnchor: Record<string, number> = {};
  const derivedByLicense: Record<string, number> = {};
  const excludedByLicense: Record<string, number> = {};
  const fileLicensedFiles: string[] = [];
  let nodeFileCount = 0;
  let nodeRows = 0;
  let fileLicensedRows = 0;
  let scopeRows = 0;
  let derivedRows = 0;
  let sourceMatches = 0;
  let citedInScope = 0;

  for (const { file, node } of nodeFiles()) {
    const filePath = path.join(lexiconsDir, file);
    if (!fs.existsSync(filePath)) continue;
    nodeFileCount++;
    const rows = parseTsv(filePath);
    nodeRows += rows.length;
    if (hasFileLevelUpstream(file)) {
      fileLicensedFiles.push(file);
      fileLicensedRows += rows.length;
      continue;
    }
    for (const row of rows) {
      const license = (row["license"] ?? "").trim();
      const original = isOriginalWork(row, file);
      // Out of scope: a row that is not original work and whose licence is
      // already established by its own provenance. The curation is only about
      // rows whose licence is unresolved, plus the rows the rule itself claims.
      if (!original && license !== UNKNOWN_LICENSE) continue;

      scopeRows++;
      tally(scopeByFile, file, node);
      tally(scopeByNode, node, node);

      const sourceId = rowSourceId(row);
      if (sourceId === EXPORT_SOURCE) sourceMatches++;
      const citation = (row[CITATION_COLUMN] ?? "").trim();
      if (citation !== "") citedInScope++;

      const ref: RowRef = {
        file,
        id: (row["id"] ?? "").trim(),
        name: (row["name"] ?? row["hypothesis_name"] ?? "").trim(),
      };

      if (!original) {
        const anchors = anchorsOn(row);
        for (const column of Object.keys(anchors)) bump(byAnchor, column);
        bump(excludedByLicense, license);
        excluded.push({ ...ref, sourceId, license, anchors });
        tally(excludedByFile, file, node);
        continue;
      }

      derivedRows++;
      bump(derivedByLicense, license === "" ? "(unstamped)" : license);
      tally(derivedByFile, file, node);
      tally(derivedByNode, node, node);
      if (citation !== "") cited.push({ ...ref, citation });
    }
  }

  return {
    version: "1.0",
    rule: {
      sourceId: EXPORT_SOURCE,
      anchors: [...PROVENANCE_ANCHORS],
      fileLevelUpstreams: fileLicensedFiles,
      sentinel: UNKNOWN_LICENSE,
      dedicatedLicense: ORIGINAL_WORK_LICENSE,
      licenceIndependent:
        "The rule never reads the row's `license`. A rule keyed on the sentinel would " +
        "answer 'nothing is original work' the moment the dedication rewrote those cells; " +
        "this one is a property of the row's provenance, so it holds before and after, " +
        "and the `byLicense` breakdown is what moves.",
      citationsAreNotUpstreams:
        "A bibliographic citation supports a hand-authored claim; it does not trace " +
        "bytes taken from a licensed dataset, and the facts it vouches for are not " +
        "copyrightable. A citation therefore does not disqualify a row — an external " +
        "provenance anchor does. Every cited row in the derived set is listed with its " +
        "value so this judgement can be checked.",
    },
    scope: {
      nodeFiles: nodeFileCount,
      nodeRows,
      fileLicensedFiles,
      fileLicensedRows,
      rows: scopeRows,
      lexiconFiles: scopeByFile.size,
      nodeTypes: scopeByNode.size,
      byNodeType: bucketsFrom(scopeByNode),
      byFile: bucketsFrom(scopeByFile),
    },
    sourceCheck: {
      expected: EXPORT_SOURCE,
      rows: scopeRows,
      matching: sourceMatches,
      basis:
        "The canonical export stamps every node row's `source` with EXPORT_SOURCE; a " +
        "lexicon row has no `source` column because the curated corpus is that source, " +
        "so it resolves to the same id (see rowSourceId).",
    },
    originalWork: {
      rows: derivedRows,
      byLicense: sortedCounts(derivedByLicense),
      byNodeType: bucketsFrom(derivedByNode),
      byFile: bucketsFrom(derivedByFile),
    },
    excluded: {
      rows: excluded.length,
      byLicense: sortedCounts(excludedByLicense),
      byAnchor: Object.fromEntries(
        PROVENANCE_ANCHORS.filter((a) => byAnchor[a] !== undefined).map((a) => [a, byAnchor[a]]),
      ),
      byFile: bucketsFrom(excludedByFile),
      entries: excluded,
    },
    citations: {
      column: CITATION_COLUMN,
      exportColumn: "source_query",
      rowsInScope: citedInScope,
      rowsInDerivedSet: cited.length,
      entries: cited,
    },
  };
}

function countTable(counts: Readonly<Record<string, number>>): string[] {
  return Object.entries(counts).map(([key, rows]) => `| \`${key}\` | ${rows} |`);
}

/**
 * The `Status · Updated · Owner` banner the documentation standard requires of every file
 * under `docs/`. It is EMITTED, not hand-added: this document is generated, so a banner
 * edited into the committed markdown would be erased by the next regeneration — and the
 * "committed markdown matches a fresh render" test would go red first. Bump `UPDATED` when
 * the rendered content changes.
 */
const DOC_UPDATED = "2026-08-27";
const DOC_BANNER = `> **Status:** Current \u00b7 **Updated:** ${DOC_UPDATED} \u00b7 **Owner:** pinakes`;

/** Pure: the human-readable audit (deterministic). */
export function renderMarkdown(report: OriginalWorkReport): string {
  const { rule, scope, sourceCheck, originalWork, excluded, citations } = report;
  const lines: string[] = [];
  lines.push("# Original-work derivation");
  lines.push("");
  lines.push(DOC_BANNER);
  lines.push("");
  lines.push(
    "The node rows that are **original work** — authored in this repository rather than " +
      "taken from any provider — derived from a rule rather than judged row by row. " +
      "Generated by `scripts/original-work-report.ts`; machine-readable form in " +
      "[`original-work-report.json`](../reference/original-work-report.json).",
  );
  lines.push("");
  lines.push("## The rule");
  lines.push("");
  lines.push("A canonical node row is original work when **all three** hold:");
  lines.push("");
  lines.push(
    "1. its lexicon file has no documented single upstream " +
      `(${rule.fileLevelUpstreams.map((f) => `\`${f}\``).join(", ") || "none in scope"}` +
      " — a file-level licence is an established provenance, so nothing inside such a " +
      "file is this project's own work);",
  );
  lines.push(`2. its acquisition \`source\` is \`${rule.sourceId}\`; and`);
  lines.push(
    "3. it carries **no external provenance anchor** — every one of " +
      `${rule.anchors.map((a) => `\`${a}\``).join(", ")} is empty.`,
  );
  lines.push("");
  lines.push(
    `Original work is dedicated \`${rule.dedicatedLicense}\`. An in-scope row that fails ` +
      `the rule keeps the fail-closed \`${rule.sentinel}\` sentinel and is listed under ` +
      "[Excluded](#excluded--rows-the-rule-rejected) below.",
  );
  lines.push("");
  lines.push(`> ${rule.licenceIndependent}`);
  lines.push("");
  lines.push("### Why a bibliographic citation is not an upstream");
  lines.push("");
  lines.push(rule.citationsAreNotUpstreams);
  lines.push("");
  lines.push("## The population");
  lines.push("");
  lines.push(
    `The corpus holds **${scope.nodeRows} node rows across ${scope.nodeFiles} lexicon ` +
      `files**. ${scope.fileLicensedRows} of them sit in the ${scope.fileLicensedFiles.length} ` +
      "file-licensed files above and are out of scope by clause 1; a further slice is " +
      "already resolved by its own provenance anchor. What remains — **" +
      `${scope.rows} rows across ${scope.lexiconFiles} lexicon files / ${scope.nodeTypes} ` +
      "canonical node types** — is what this curation is about, and it is the same " +
      "count the published corpus reports as unresolved. Of it, " +
      `${sourceCheck.matching} of ${sourceCheck.rows} resolve to \`source: ` +
      `${sourceCheck.expected}\`.`,
  );
  lines.push("");
  lines.push(`> ${sourceCheck.basis}`);
  lines.push("");
  lines.push(
    `**${originalWork.rows} satisfy the rule** and are the derived set; ` +
      `**${excluded.rows} do not** and keep the sentinel.`,
  );
  lines.push("");
  lines.push("| Canonical node type | In scope | Original work | Excluded |");
  lines.push("|---|---:|---:|---:|");
  const derivedByNode = new Map(originalWork.byNodeType.map((b) => [b.key, b.rows]));
  for (const bucket of scope.byNodeType) {
    const derived = derivedByNode.get(bucket.key) ?? 0;
    lines.push(`| ${bucket.key} | ${bucket.rows} | ${derived} | ${bucket.rows - derived} |`);
  }
  lines.push(
    `| **total** | **${scope.rows}** | **${originalWork.rows}** | **${excluded.rows}** |`,
  );
  lines.push("");
  lines.push("### Where the derived set stands today");
  lines.push("");
  lines.push(
    "The rule is blind to the `license` column, so this is the one place the report " +
      "says what those rows currently carry — before the dedication every one of them " +
      "reads as the sentinel, after it every one reads " +
      `\`${rule.dedicatedLicense}\`.`,
  );
  lines.push("");
  lines.push("| Stored `license` | Original-work rows |");
  lines.push("|---|---:|");
  lines.push(...countTable(originalWork.byLicense));
  lines.push("");
  lines.push("## Per lexicon file");
  lines.push("");
  lines.push("| File | Node type | In scope | Original work | Excluded |");
  lines.push("|---|---|---:|---:|---:|");
  const derivedByFile = new Map(originalWork.byFile.map((b) => [b.key, b.rows]));
  for (const bucket of scope.byFile) {
    const derived = derivedByFile.get(bucket.key) ?? 0;
    lines.push(
      `| ${bucket.key} | ${bucket.node} | ${bucket.rows} | ${derived} | ` +
        `${bucket.rows - derived} |`,
    );
  }
  lines.push("");
  lines.push("## Excluded — rows the rule rejected");
  lines.push("");
  if (excluded.rows === 0) {
    lines.push("None: every in-scope row satisfies the rule.");
    lines.push("");
  } else {
    lines.push(
      `**${excluded.rows} rows keep the fail-closed sentinel.** They are named here ` +
        "rather than totalled, because an exclusion is a claim about a specific row and a " +
        "reader has to be able to check it. Anchors found (a row may carry several):",
    );
    lines.push("");
    lines.push("| Anchor column | Rows carrying it |");
    lines.push("|---|---:|");
    lines.push(...countTable(excluded.byAnchor));
    lines.push("");
    lines.push("| Stored `license` | Excluded rows |");
    lines.push("|---|---:|");
    lines.push(...countTable(excluded.byLicense));
    lines.push("");
    for (const bucket of excluded.byFile) {
      lines.push(`### \`${bucket.key}\` — ${bucket.rows} excluded`);
      lines.push("");
      lines.push("| id | name | anchors |");
      lines.push("|---|---|---|");
      for (const entry of excluded.entries.filter((e) => e.file === bucket.key)) {
        const anchors = Object.entries(entry.anchors)
          .map(([column, value]) => `\`${column}\`=${value}`)
          .join("<br>");
        lines.push(`| \`${entry.id}\` | ${entry.name} | ${anchors} |`);
      }
      lines.push("");
    }
  }
  lines.push("## Citations in the derived set");
  lines.push("");
  lines.push(
    `${citations.rowsInScope} in-scope rows carry a \`${citations.column}\` cell (the ` +
      `export's \`${citations.exportColumn}\`); **${citations.rowsInDerivedSet}** of them ` +
      "are in the derived set — the rest were excluded on an anchor. Each is listed with " +
      "its value so the judgement above can be audited against the actual text.",
  );
  lines.push("");
  lines.push("| File | id | Citation |");
  lines.push("|---|---|---|");
  for (const entry of citations.entries) {
    lines.push(`| ${entry.file} | \`${entry.id}\` | ${entry.citation.replace(/\|/g, "\\|")} |`);
  }
  lines.push("");
  lines.push(
    "*The derived set is counted, never listed: a hand-maintained list of ids is wrong the " +
      "first time a row is added. Re-run `npx tsx scripts/original-work-report.ts` to " +
      "re-derive it.*",
  );
  lines.push("");
  return lines.join("\n");
}

export function writeReport(report: OriginalWorkReport): void {
  fs.writeFileSync(JSON_OUT, `${JSON.stringify(report, null, 2)}\n`, "utf-8");
  fs.writeFileSync(MD_OUT, renderMarkdown(report), "utf-8");
}

// Run-as-CLI guard.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))
) {
  const report = buildOriginalWorkReport(LEXICONS_DIR);
  writeReport(report);
  console.log(
    `original work: ${report.originalWork.rows} of ${report.scope.rows} in-scope rows ` +
      `derived (${report.excluded.rows} excluded, ${report.citations.rowsInDerivedSet} ` +
      `cited) → ${path.relative(REPO_ROOT, JSON_OUT)}`,
  );
}

export { LEXICONS_DIR, JSON_OUT, MD_OUT };
