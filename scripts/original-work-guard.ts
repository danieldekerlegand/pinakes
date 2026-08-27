/**
 * Guard the original-work dedication against widening (140 US-3).
 *
 * US-1 derived which node rows are **original work** — authored here, not taken
 * from any provider — and US-2 wrote `CC0-1.0` into exactly those rows. That
 * reversed a deliberate fail-closed stance for 1,965 records, and the rule which
 * justified it is cheap to satisfy by accident: strip a row's provenance anchor,
 * or stamp `source: pinakes` on something acquired, and it reads as this project's
 * own copyright. This is the check that says no.
 *
 * THE INVARIANT: **no row may carry `CC0-1.0` without a justification.** Exactly
 * three justify it, and they are checked, not assumed:
 *
 *   1. `original-work` — the row satisfies {@link isOriginalWork}: no file-level
 *      upstream, `source` is `pinakes`, and no external provenance anchor. This
 *      project's own copyright, dedicated.
 *   2. `public-domain-upstream` — the row is anchored to an upstream that is
 *      itself public domain. Today that is Wikidata ({@link WIKIDATA_UPSTREAM}):
 *      a `wikidata_qid` **and** a `wikidata.org/entity/` `source_url`, the same
 *      pair `backfill-lexicon-licenses.ts` requires before it stamps CC0. 2,042
 *      rows sit here, and they are why the guard cannot simply be "a CC0 row has
 *      no anchor".
 *   3. `file-level-upstream` — the whole file has one documented CC0 upstream in
 *      `LICENSE_BY_FILE`. None today; checked so the rule stays complete if one
 *      is ever added.
 *
 * A CC0 row justified by none of those is a **violation**: it claims this
 * project's copyright over content that traces somewhere else. The guard names it
 * with the anchor or the `source` that disqualified it, because a violation is a
 * claim about a specific row and has to be checkable.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO: fail a row still carrying the `unknown`
 * sentinel. Fail-closed remains the default for everything whose licence is not
 * established — a new row from an unverified upstream is *supposed* to be
 * `unknown`, and 578 anchored rows keep the sentinel today. The guard is
 * one-directional: it constrains what may claim the dedication, never what may
 * decline it. The other direction — an originally-authored row that has *not*
 * been dedicated — is `dedicate-original-work.ts --check`, which is a to-do list
 * rather than a breach.
 *
 * THE RATCHET AGAINST QUIET WIDENING. No data-only check can see that a row's
 * anchor was deleted; what it can see is the derived set changing size. The
 * committed `docs/reference/original-work-report.json` is pinned against a fresh
 * derivation by `original-work-report.test.ts`, so a row entering the set moves a
 * committed artifact and shows up in review as a licence change rather than a
 * data edit. `original-work-guard.test.ts` ties the two together: the number of
 * rows justified `original-work` here must equal the derived-set size there.
 *
 * Pure over a directory of node lexicons, so it reads a fixture, a copy, or the
 * live corpus the same way:
 *
 *   npx tsx scripts/original-work-guard.ts [--json]
 */
import fs from "node:fs";
import path from "node:path";
import { nodeFiles } from "@contracts/lexicon-mapping";
import { LICENSE_BY_FILE } from "./backfill-lexicon-licenses.ts";
import { EXPORT_SOURCE } from "./export-for-engine.ts";
import {
  LEXICONS_DIR,
  ORIGINAL_WORK_LICENSE,
  anchorsOn,
  isOriginalWork,
  rowSourceId,
  type RowAnchors,
  type RowRef,
} from "./original-work-report.ts";

/**
 * An upstream whose own terms are public domain, so a row anchored to it may
 * carry CC0 without that being a claim about this project's authorship.
 *
 * The `source_url` clause is not decoration: a bare QID is a cross-reference that
 * any curated row may carry, while the entity URL is what
 * `backfill-lexicon-licenses.ts` requires before it stamps CC0 (`isWikidataRow`).
 * The guard admits exactly what the backfill admits, or it would bless rows the
 * backfill would have refused.
 */
export const WIKIDATA_UPSTREAM = {
  name: "Wikidata",
  license: ORIGINAL_WORK_LICENSE,
  anchor: "wikidata_qid",
  urlColumn: "source_url",
  urlPattern: /wikidata\.org\/entity\//i,
} as const;

/** Why a row is allowed to carry the dedication licence. */
export type JustificationKind =
  | "original-work"
  | "public-domain-upstream"
  | "file-level-upstream";

export interface Justification {
  readonly kind: JustificationKind;
  /** The upstream that licenses the row, for the two non-original-work kinds. */
  readonly upstream?: string;
}

/** A row carrying the dedication licence that nothing justifies. */
export interface LicenseViolation extends RowRef {
  readonly license: string;
  readonly source: string;
  readonly anchors: RowAnchors;
  readonly reason: string;
}

export interface GuardReport {
  readonly license: string;
  readonly filesChecked: number;
  readonly rowsChecked: number;
  /** Rows carrying {@link ORIGINAL_WORK_LICENSE}, whatever justifies them. */
  readonly dedicated: number;
  /** `{justification: rows}` over those — a violation counts under none. */
  readonly byJustification: Readonly<Record<string, number>>;
  readonly violations: readonly LicenseViolation[];
}

/** True when the row is anchored to Wikidata the way the backfill requires. */
export function hasPublicDomainUpstream(row: Readonly<Record<string, string>>): boolean {
  return (
    (row[WIKIDATA_UPSTREAM.anchor] ?? "").trim() !== "" &&
    WIKIDATA_UPSTREAM.urlPattern.test(row[WIKIDATA_UPSTREAM.urlColumn] ?? "")
  );
}

/**
 * What justifies this row carrying the dedication licence, or `null` if nothing
 * does. Blind to the row's stored `license` — the caller decides which rows to
 * ask about, and asking of a sentinel row is how a fixture proves the guard
 * reads provenance rather than the cell it is checking.
 */
export function justifyDedication(
  row: Readonly<Record<string, string>>,
  file: string,
): Justification | null {
  if (isOriginalWork(row, file)) return { kind: "original-work" };
  if (hasPublicDomainUpstream(row)) {
    return { kind: "public-domain-upstream", upstream: WIKIDATA_UPSTREAM.name };
  }
  if (LICENSE_BY_FILE[file] === ORIGINAL_WORK_LICENSE) {
    return { kind: "file-level-upstream", upstream: file };
  }
  return null;
}

/** The specific thing that disqualifies an unjustified row, named for the report. */
function reasonFor(
  row: Readonly<Record<string, string>>,
  file: string,
  anchors: RowAnchors,
): string {
  const source = rowSourceId(row);
  const parts: string[] = [];
  if (Object.prototype.hasOwnProperty.call(LICENSE_BY_FILE, file)) {
    parts.push(`\`${file}\` has the documented file-level upstream ${LICENSE_BY_FILE[file]}`);
  }
  if (source !== EXPORT_SOURCE) {
    parts.push(`\`source\` is \`${source}\`, not \`${EXPORT_SOURCE}\``);
  }
  const named = Object.entries(anchors).map(([column, value]) => `${column}=${value}`);
  if (named.length > 0) parts.push(`external provenance anchor ${named.join(", ")}`);
  if (parts.length === 0) parts.push("the original-work rule does not claim it");
  return `${parts.join("; ")} — and it is not anchored to a public-domain upstream`;
}

function parseHeader(lines: readonly string[]): readonly string[] | null {
  return lines.length === 0 ? null : lines[0].split("\t");
}

/** Pure: every unjustified dedication claim in a directory of node lexicons. */
export function findLicenseViolations(lexiconsDir: string): GuardReport {
  const violations: LicenseViolation[] = [];
  const byJustification: Record<string, number> = {};
  let filesChecked = 0;
  let rowsChecked = 0;
  let dedicated = 0;

  for (const { file } of nodeFiles()) {
    const filePath = path.join(lexiconsDir, file);
    if (!fs.existsSync(filePath)) continue;
    filesChecked++;
    const lines = fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "");
    const header = parseHeader(lines);
    if (header === null) continue;

    for (const line of lines.slice(1)) {
      const cells = line.split("\t");
      const row = Object.fromEntries(header.map((column, i) => [column, cells[i] ?? ""]));
      rowsChecked++;
      if ((row["license"] ?? "").trim() !== ORIGINAL_WORK_LICENSE) continue;
      dedicated++;

      const justification = justifyDedication(row, file);
      if (justification !== null) {
        byJustification[justification.kind] = (byJustification[justification.kind] ?? 0) + 1;
        continue;
      }
      const anchors = anchorsOn(row);
      violations.push({
        file,
        id: (row["id"] ?? "").trim(),
        name: (row["name"] ?? row["hypothesis_name"] ?? "").trim(),
        license: ORIGINAL_WORK_LICENSE,
        source: rowSourceId(row),
        anchors,
        reason: reasonFor(row, file, anchors),
      });
    }
  }

  return {
    license: ORIGINAL_WORK_LICENSE,
    filesChecked,
    rowsChecked,
    dedicated,
    byJustification: Object.fromEntries(
      Object.entries(byJustification).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    violations,
  };
}

/** The failure message a gate prints: every violation named, never a bare count. */
export function formatViolations(report: GuardReport): string {
  return [
    `original-work-guard: ${report.violations.length} rows claim ${report.license} ` +
      "without a justification — each either traces to an upstream or is not this " +
      "project's own work:",
    ...report.violations.map((v) => `  ${v.file} \`${v.id}\` ${v.name}: ${v.reason}`),
  ].join("\n");
}

export function summarise(report: GuardReport): string {
  const justified = Object.entries(report.byJustification)
    .map(([kind, rows]) => `${rows} ${kind}`)
    .join(", ");
  return (
    `original-work-guard: ${report.rowsChecked} node rows across ${report.filesChecked} ` +
    `lexicons; ${report.dedicated} carry ${report.license} (${justified || "none"}); ` +
    `${report.violations.length} unjustified`
  );
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const report = findLicenseViolations(LEXICONS_DIR);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(summarise(report));
  }
  if (report.violations.length > 0) {
    console.error(formatViolations(report));
    process.exit(1);
  }
}

export { LEXICONS_DIR, ORIGINAL_WORK_LICENSE };
