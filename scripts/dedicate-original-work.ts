/**
 * Dedicate the originally-authored corpus rows CC0-1.0 (140 US-2).
 *
 * The second half of the curation US-1 opened. `original-work-report.ts` derives
 * WHICH node rows are original work — authored in this repository rather than taken
 * from any provider — from a re-runnable rule; this writes `CC0-1.0` into exactly
 * those rows' `license` cell, replacing the fail-closed `unknown` sentinel
 * (`backfill-lexicon-licenses.ts`: "an unregistered SPDX id is treated as
 * all-rights-reserved by the engine") that stood while their licence was unresolved.
 *
 * WHY ROW-LEVEL AND NOT `LICENSE_BY_FILE`. The obvious instrument is the existing
 * file-level map, and it is the wrong one: 13 of the 16 affected canonical node
 * types are MIXED — `place` is 737 unresolved rows beside 476 licensed ones,
 * `language` 547 beside 8,151 — so adding those files to `LICENSE_BY_FILE` would
 * silently relicense thousands of rows that genuinely came from an upstream. The
 * discriminator has to be per row, and the rule is the only thing that knows it.
 *
 * BYTES, NOT ROWS. Every line the plan does not name is written back **verbatim**,
 * the original string, never a re-serialisation of a parse. A round trip through
 * split/join is where a TSV loses a trailing empty cell or a stray `\r`, and the
 * failure mode this story guards against is precisely "rows outside the set moved".
 * So the writer is a line rewriter: only a named line is rebuilt, and only its
 * `license` cell within that line.
 *
 * The set is re-derived on every run, never stored: {@link planDedication} calls
 * `isOriginalWork` directly, so the dedication and the audit cannot disagree, and a
 * row added tomorrow is covered without editing a list.
 *
 * IDEMPOTENT. The plan names only rows whose stored licence is not already
 * `CC0-1.0`, so a second run is a no-op and `--check` (which exits non-zero on a
 * non-empty plan) is a gate: any originally-authored row that appears later, or
 * regresses to the sentinel, fails it.
 *
 * The write path is chosen at run time, not assumed. Wikibase is the write authority
 * (chief/124) and `data/source/lexicons/` becomes a generated export the moment the
 * store is projected into it — {@link STORE_EXPORT_MANIFEST} present means the TSVs
 * are generated and editing them in place would be caught by
 * `assertStoreExportUnchanged`. So this refuses to touch a store-generated corpus
 * and says where the change belongs instead. Today the manifest is absent and the
 * TSVs are the authority.
 *
 *   npx tsx scripts/dedicate-original-work.ts [--check]
 *
 * After running: re-export (`npx tsx scripts/export-for-engine.ts`), re-derive the
 * audit (`npx tsx scripts/original-work-report.ts`) and regenerate the snapshots
 * scripts/CLAUDE.md's matrix lists for a data change.
 */
import fs from "node:fs";
import path from "node:path";
import { nodeFiles } from "@contracts/lexicon-mapping";
import { STORE_EXPORT_MANIFEST } from "./store-export-integrity.ts";
import {
  LEXICONS_DIR,
  ORIGINAL_WORK_LICENSE,
  isOriginalWork,
} from "./original-work-report.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LICENSE_COLUMN = "license";
const TAB = "\t";

/** One row the rule claims whose `license` cell does not yet read CC0-1.0. */
export interface PendingRow {
  /** Index into the file's raw lines (0 = header), so the writer needs no re-parse. */
  readonly line: number;
  readonly id: string;
  readonly from: string;
}

/** The rewrites owed in one lexicon file. */
export interface FilePlan {
  readonly file: string;
  readonly node: string;
  /** Rows the rule claims, whatever they currently carry. */
  readonly claimed: number;
  /** Of those, the ones needing a rewrite (`claimed` minus rows already CC0-1.0). */
  readonly pending: readonly PendingRow[];
}

export interface DedicationPlan {
  readonly license: string;
  /** Only files with at least one pending rewrite, in `nodeFiles()` order. */
  readonly files: readonly FilePlan[];
  readonly claimed: number;
  readonly pending: number;
  /** Rows the rule claims that already carry the dedication (a re-run's whole set). */
  readonly alreadyDedicated: number;
  /** `{previous SPDX id: rows}` — what the dedication replaces, so a surprise shows up. */
  readonly replacing: Readonly<Record<string, number>>;
}

export interface DedicationResult {
  readonly plan: DedicationPlan;
  readonly filesWritten: number;
  readonly rowsRewritten: number;
  /** Lines written back byte-for-byte — every line in every touched file bar the rewrites. */
  readonly linesUntouched: number;
}

/** A lexicons directory that is a generated store projection must not be edited here. */
export function assertWritableLexicons(lexiconsDir: string): void {
  if (fs.existsSync(path.join(lexiconsDir, STORE_EXPORT_MANIFEST))) {
    throw new Error(
      `dedicate-original-work: ${lexiconsDir} is a generated store export ` +
        `(${STORE_EXPORT_MANIFEST} present); Wikibase is the write authority — set the ` +
        "licence in the store and re-export, do not edit the TSV",
    );
  }
}

/** The `license` cell of a raw TSV line, or `""` when the line is short. */
function licenseCell(line: string, index: number): string {
  return (line.split(TAB)[index] ?? "").trim();
}

/** A line's trailing `\r`, so a CRLF corpus keeps its line endings byte-for-byte. */
function trailingCr(line: string): string {
  return line.endsWith("\r") ? "\r" : "";
}

/**
 * Rebuild one line with a new `license` cell, padding a short row to reach it.
 *
 * A trailing `\r` is carried across rather than split into the last cell: the whole
 * point of this writer is that nothing but the licence value moves, and silently
 * converting one row of a CRLF file to LF would be exactly that.
 */
export function rewriteLicenseCell(line: string, index: number, license: string): string {
  const cr = trailingCr(line);
  const cells = (cr === "" ? line : line.slice(0, -1)).split(TAB);
  while (cells.length <= index) cells.push("");
  cells[index] = license;
  return cells.join(TAB) + cr;
}

/**
 * Pure: what the dedication would rewrite, derived from the rule on every run.
 *
 * Walks raw lines rather than parsed rows so a {@link PendingRow} carries the line
 * to rewrite; blank lines are skipped exactly as the report's parser skips them, so
 * the two agree on which rows exist.
 */
export function planDedication(lexiconsDir: string): DedicationPlan {
  const files: FilePlan[] = [];
  const replacing: Record<string, number> = {};
  let claimedTotal = 0;
  let pendingTotal = 0;
  let alreadyDedicated = 0;

  for (const { file, node } of nodeFiles()) {
    const filePath = path.join(lexiconsDir, file);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    const headerIndex = lines.findIndex((line) => line.trim() !== "");
    if (headerIndex === -1) continue;
    const header = lines[headerIndex].split(TAB);
    const licenseIndex = header.indexOf(LICENSE_COLUMN);
    if (licenseIndex === -1) continue;
    const idIndex = header.indexOf("id");

    const pending: PendingRow[] = [];
    let claimed = 0;
    for (let line = headerIndex + 1; line < lines.length; line++) {
      const text = lines[line];
      if (text.trim() === "") continue;
      const cells = text.split(TAB);
      const row = Object.fromEntries(header.map((column, i) => [column, cells[i] ?? ""]));
      if (!isOriginalWork(row, file)) continue;
      claimed++;
      const stored = licenseCell(text, licenseIndex);
      if (stored === ORIGINAL_WORK_LICENSE) {
        alreadyDedicated++;
        continue;
      }
      replacing[stored === "" ? "(unstamped)" : stored] =
        (replacing[stored === "" ? "(unstamped)" : stored] ?? 0) + 1;
      pending.push({ line, id: (cells[idIndex] ?? "").trim(), from: stored });
    }

    claimedTotal += claimed;
    pendingTotal += pending.length;
    if (pending.length > 0) files.push({ file, node, claimed, pending });
  }

  return {
    license: ORIGINAL_WORK_LICENSE,
    files,
    claimed: claimedTotal,
    pending: pendingTotal,
    alreadyDedicated,
    replacing: Object.fromEntries(Object.entries(replacing).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

/**
 * Apply a plan, rewriting only the named lines' `license` cell.
 *
 * Every other line — header, blank, and every row outside the derived set — is the
 * original string put back unchanged, so a diff of the result can only ever show the
 * rewritten rows. The trailing newline is preserved as found rather than normalised.
 */
export function applyDedication(lexiconsDir: string, plan: DedicationPlan): DedicationResult {
  assertWritableLexicons(lexiconsDir);
  let rowsRewritten = 0;
  let linesUntouched = 0;

  for (const filePlan of plan.files) {
    const filePath = path.join(lexiconsDir, filePlan.file);
    const text = fs.readFileSync(filePath, "utf8");
    const lines = text.split("\n");
    const headerIndex = lines.findIndex((line) => line.trim() !== "");
    const licenseIndex = lines[headerIndex]
      .split(TAB)
      .map((column) => column.trim())
      .indexOf(LICENSE_COLUMN);
    const pendingByLine = new Map(filePlan.pending.map((row) => [row.line, row]));

    const rewritten = lines.map((line, index) => {
      if (!pendingByLine.has(index)) {
        linesUntouched++;
        return line;
      }
      rowsRewritten++;
      return rewriteLicenseCell(line, licenseIndex, plan.license);
    });

    fs.writeFileSync(filePath, rewritten.join("\n"), "utf8");
  }

  return { plan, filesWritten: plan.files.length, rowsRewritten, linesUntouched };
}

/** Derive and apply in one step (the CLI's non-`--check` path). */
export function runDedication(lexiconsDir: string = LEXICONS_DIR): DedicationResult {
  return applyDedication(lexiconsDir, planDedication(lexiconsDir));
}

export function summarise(plan: DedicationPlan): string {
  const replacing = Object.entries(plan.replacing)
    .map(([from, rows]) => `${rows} × ${from}`)
    .join(", ");
  return (
    `original work: ${plan.claimed} rows claimed by the rule; ${plan.pending} to dedicate ` +
    `${plan.license} across ${plan.files.length} files` +
    (replacing === "" ? "" : ` (replacing ${replacing})`) +
    `; ${plan.alreadyDedicated} already dedicated`
  );
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  assertWritableLexicons(LEXICONS_DIR);
  const plan = planDedication(LEXICONS_DIR);
  console.log(summarise(plan));
  if (process.argv.includes("--check")) {
    if (plan.pending > 0) {
      console.error(
        `dedicate-original-work: ${plan.pending} originally-authored rows are not dedicated ` +
          `${plan.license}; run 'npx tsx scripts/dedicate-original-work.ts'`,
      );
      process.exit(1);
    }
  } else {
    const result = applyDedication(LEXICONS_DIR, plan);
    console.log(
      `wrote ${result.rowsRewritten} licence cells across ${result.filesWritten} files ` +
        `(${result.linesUntouched} lines byte-unchanged) in ` +
        `${path.relative(REPO_ROOT, LEXICONS_DIR)}`,
    );
  }
}

export { LEXICONS_DIR };
