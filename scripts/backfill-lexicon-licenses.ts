import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const MAPPING_PATH = path.join(REPO_ROOT, "contracts", "lexicon-mapping.json");

/**
 * Files with one documented, attribution-compatible upstream in
 * docs/explanation/ATTRIBUTION.md. Mixed and unverified files intentionally
 * use the fail-closed sentinel below until curation establishes a row-level
 * source licence.
 */
export const LICENSE_BY_FILE: Readonly<Record<string, string>> = {
  "words-base.tsv": "CC-BY-4.0",
  "language-ranges.tsv": "CC-BY-4.0",
  "language-range-polygons.tsv": "CC-BY-4.0",
  "civilization-boundaries.tsv": "CC-BY-4.0",
  "cuisine-items.tsv": "CC-BY-4.0",
  "music-traditions.tsv": "CC-BY-4.0",
  "musical-instruments.tsv": "CC-BY-4.0",
  "religions.tsv": "CC-BY-4.0",
};

/** An unregistered SPDX id is treated as all-rights-reserved by the engine. */
export const UNKNOWN_LICENSE = "unknown";

const MEDIA_LICENSE_NORMALIZATION: Readonly<Record<string, string>> = {
  "CC BY 2.0": "CC-BY-2.0",
  "CC BY 3.0": "CC-BY-3.0",
  "CC BY-SA 2.0": "CC-BY-SA-2.0",
  "CC BY-SA 3.0": "CC-BY-SA-3.0",
  "CC BY-SA 4.0": "CC-BY-SA-4.0",
};

const MEDIA_LICENSES_BY_ROW = [
  "CC-BY-SA-4.0",
  "CC-BY-3.0",
  "CC-BY-SA-3.0",
  "CC-BY-SA-2.0",
  "CC-BY-SA-3.0",
  "CC-BY-SA-2.0",
  "CC-BY-SA-3.0",
  "CC-BY-SA-3.0",
] as const;

interface LexiconMappingDocument {
  version: string;
  title: string;
  description: string;
  kinds: Record<string, string>;
  dispositions: Record<string, string>;
  files: Array<{
    file: string;
    kind: string;
    node?: string | null;
    note?: string;
    columns: Array<Record<string, unknown>>;
  }>;
}

function isWikidataRow(headers: readonly string[], cells: readonly string[]): boolean {
  const qidIndex = headers.indexOf("wikidata_qid");
  const urlIndex = headers.indexOf("source_url");
  return (
    qidIndex >= 0 &&
    urlIndex >= 0 &&
    (cells[qidIndex] ?? "").trim() !== "" &&
    /wikidata\.org\/entity\//i.test(cells[urlIndex] ?? "")
  );
}

/**
 * The licence a file's rows inherit when nothing row-level overrides it: the
 * documented single upstream, else the fail-closed sentinel.
 *
 * The `??` is the whole fail-closed stance in one operator — a file nobody has
 * documented gets `unknown`, never the curated corpus default. 140's original-work
 * curation resolves rows *out* of that sentinel by provenance
 * (`original-work-report.ts`), and deliberately did not widen this map: 13 of the
 * 16 affected node types are mixed, so a file-level entry would relicense
 * thousands of upstream-sourced rows.
 */
export function fileLicenseFor(file: string): string {
  return LICENSE_BY_FILE[file] ?? UNKNOWN_LICENSE;
}

/**
 * Pure: the `license` cell one row should end up with, given the file's licence
 * and the row's own provenance. Returns `existing` unchanged when no rule applies
 * — an already-stamped cell is never overwritten.
 *
 * The order is the policy:
 *
 *   1. a media asset keeps its per-asset terms, SPDX-normalised;
 *   2. a row in an undocumented file that is Wikidata-anchored (QID **and**
 *      entity URL) is CC0 — Wikidata is public domain;
 *   3. an unstamped row inherits the file licence, which for an undocumented file
 *      is the fail-closed sentinel;
 *   4. otherwise the stored value stands.
 *
 * Rule 3 is what "a new row with no established licence still gets `unknown`"
 * means mechanically, and `scripts/original-work-guard.test.ts` drives it.
 */
export function resolveRowLicense(args: {
  readonly file: string;
  readonly headers: readonly string[];
  readonly cells: readonly string[];
  readonly existing: string;
  readonly rowIndex: number;
}): string {
  const { file, headers, cells, existing, rowIndex } = args;
  const license = fileLicenseFor(file);
  if (file === "media-assets.tsv" && existing !== "") {
    return (
      MEDIA_LICENSE_NORMALIZATION[existing] ??
      MEDIA_LICENSES_BY_ROW[rowIndex] ??
      (existing.startsWith("CC-") ? existing : UNKNOWN_LICENSE)
    );
  }
  if (
    license === UNKNOWN_LICENSE &&
    (existing === "" || existing === UNKNOWN_LICENSE) &&
    isWikidataRow(headers, cells)
  ) {
    return "CC0-1.0";
  }
  if (existing === "") return license;
  return existing;
}

function backfillFile(file: string): number {
  const filePath = path.join(LEXICONS_DIR, file);
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return 0;

  const headers = lines[0].split("\t");
  let licenseIndex = headers.indexOf("license");
  if (licenseIndex === -1) {
    licenseIndex = headers.length;
    headers.push("license");
  }

  const rows = lines.slice(1).map((line, rowIndex) => {
    const cells = line.split("\t");
    while (cells.length <= licenseIndex) cells.push("");
    const existing = cells[licenseIndex]?.trim() ?? "";
    cells[licenseIndex] = resolveRowLicense({ file, headers, cells, existing, rowIndex });
    return cells;
  });

  fs.writeFileSync(
    filePath,
    [headers.join("\t"), ...rows.map((row) => row.join("\t"))].join("\n") + "\n",
    "utf8",
  );
  return rows.length;
}

function inlineObject(value: Record<string, unknown>): string {
  return `{ ${Object.entries(value)
    .map(([key, entry]) => `${JSON.stringify(key)}: ${JSON.stringify(entry)}`)
    .join(", ")} }`;
}

function renderMapping(document: LexiconMappingDocument): string {
  const renderEntries = (entries: Record<string, string>, indent: string): string[] =>
    Object.entries(entries).map(
      ([key, value], index, all) =>
        `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}${index < all.length - 1 ? "," : ""}`,
    );
  const lines = [
    "{",
    `  "version": ${JSON.stringify(document.version)},`,
    `  "title": ${JSON.stringify(document.title)},`,
    `  "description": ${JSON.stringify(document.description)},`,
    '  "kinds": {',
    ...renderEntries(document.kinds, "    "),
    "  },",
    '  "dispositions": {',
    ...renderEntries(document.dispositions, "    "),
    "  },",
    '  "files": [',
  ];
  document.files.forEach((file, index) => {
    const fields = Object.entries(file).filter(([key]) => key !== "columns");
    lines.push("    {");
    fields.forEach(([key, value], fieldIndex) => {
      lines.push(
        `      ${JSON.stringify(key)}: ${JSON.stringify(value)},`,
      );
      if (fieldIndex === fields.length - 1) lines.push('      "columns": [');
    });
    file.columns.forEach((column, columnIndex) => {
      lines.push(
        `        ${inlineObject(column)}${columnIndex < file.columns.length - 1 ? "," : ""}`,
      );
    });
    lines.push("      ]");
    lines.push(`    }${index < document.files.length - 1 ? "," : ""}`);
  });
  lines.push("  ]", "}");
  return `${lines.join("\n")}\n`;
}

function updateMapping(): void {
  const document = JSON.parse(fs.readFileSync(MAPPING_PATH, "utf8")) as LexiconMappingDocument;
  for (const file of document.files) {
    for (const column of file.columns) {
      if (typeof column.target === "string") {
        column.target = column.target.replace(/^:\s+/, ":");
      }
    }
    if (file.file === "media-assets.tsv") continue;
    if (!file.columns.some((column) => column.column === "license")) {
      file.columns.push({ column: "license", target: "license" });
    }
  }
  fs.writeFileSync(MAPPING_PATH, renderMapping(document), "utf8");
}

function countLicenseValue(files: readonly string[], value: string): number {
  let count = 0;
  for (const file of files) {
    const lines = fs.readFileSync(path.join(LEXICONS_DIR, file), "utf8").split(/\r?\n/);
    const licenseIndex = (lines[0]?.split("\t") ?? []).indexOf("license");
    if (licenseIndex < 0) continue;
    for (const line of lines.slice(1)) {
      if (line.trim() !== "" && (line.split("\t")[licenseIndex] ?? "").trim() === value) count++;
    }
  }
  return count;
}

export function runBackfill(): { files: number; rows: number; unknownRows: number } {
  const files = fs.readdirSync(LEXICONS_DIR).filter((file) => file.endsWith(".tsv")).sort();
  let rows = 0;
  for (const file of files) {
    rows += backfillFile(file);
  }
  updateMapping();
  return { files: files.length, rows, unknownRows: countLicenseValue(files, UNKNOWN_LICENSE) };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const result = runBackfill();
  console.log(
    `backfill-lexicon-licenses: ${result.rows} rows across ${result.files} files; ` +
      `${result.unknownRows} fail-closed unknown rows`,
  );
}
