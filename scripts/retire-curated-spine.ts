/**
 * Retire the Glottolog-covered part of the hand-curated spine.
 *
 * Matched rows remain in the same lexicon (preserving csid/id and every curated
 * overlay cell), but Glottolog-published identity and genealogy cells are replaced
 * from the committed languoid index. Rows with no counterpart are retained with an
 * explicit `curation_status=UNMATCHED_CURATED` marker.
 *
 * Run: `npx tsx scripts/retire-curated-spine.ts`
 */
import fs from "node:fs";
import path from "node:path";
import {
  LANGUOID_INDEX,
  SPINE_FIELD_AUTHORITY,
  matchRow,
  normaliseFamilyName,
  readLanguoidIndex,
  readRecords,
  retainedCells,
  type LanguoidIndexEntry,
} from "./curated-spine-delta-report";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const SCRIPT_DATA_DIR = path.join(REPO_ROOT, "scripts", "data");
const COVERAGE_OUT = path.join(REPO_ROOT, "docs", "reference", "curated-spine-coverage.json");

export const CURATION_STATUS_COLUMN = "curation_status";
export const CURATION_STATUS = {
  INGESTED: "INGESTED",
  INGESTED_OVERLAY: "INGESTED_OVERLAY",
  UNMATCHED: "UNMATCHED_CURATED",
} as const;

export interface SpineMigrationResult {
  readonly file: string;
  readonly rows: number;
  readonly ingested: number;
  readonly overlay: number;
  readonly unmatched: number;
  readonly records: readonly Record<string, string>[];
}

interface Spec {
  readonly file: "languages.tsv" | "families.tsv";
  readonly additions: string;
  readonly level: string;
  readonly secondary: (row: Record<string, string>) => string;
  readonly indexSecondary: (entry: LanguoidIndexEntry) => string;
}

const SPECS: readonly Spec[] = [
  {
    file: "languages.tsv",
    additions: "glottolog-languages-additions.tsv",
    level: "language",
    secondary: (row) => (row.iso639_2 ?? "").trim().toLowerCase(),
    indexSecondary: (entry) => entry.iso639_3.trim().toLowerCase(),
  },
  {
    file: "families.tsv",
    additions: "glottolog-families-additions.tsv",
    level: "family",
    secondary: (row) => normaliseFamilyName(row.name ?? ""),
    indexSecondary: (entry) => normaliseFamilyName(entry.name),
  },
];

function indexBy<T>(values: readonly T[], key: (value: T) => string): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const value of values) {
    const k = key(value);
    if (k === "") continue;
    result.set(k, [...(result.get(k) ?? []), value]);
  }
  return result;
}

function uniqueIndex(
  values: readonly LanguoidIndexEntry[],
  key: (value: LanguoidIndexEntry) => string,
): Map<string, LanguoidIndexEntry[]> {
  return indexBy(values, key);
}

function replaceGlottologFields(
  row: Record<string, string>,
  entry: LanguoidIndexEntry,
  familyIds: ReadonlyMap<string, string>,
  languageIds: ReadonlyMap<string, string>,
  file: Spec["file"],
): Record<string, string> {
  const out = { ...row };
  out.name = entry.name;
  out.glottocode = entry.glottocode;
  out.region = entry.region;
  if (file === "languages.tsv") {
    out.iso639_2 = entry.iso639_3;
    out.countries = entry.countries;
    out.latitude = entry.latitude;
    out.longitude = entry.longitude;
    out.is_dialect = entry.level === "dialect" ? "true" : "false";
    out.family_id = familyIds.get(entry.parent_glottocode) ?? familyIds.get(entry.family_glottocode) ?? "";
    out.parent_language_id = languageIds.get(entry.parent_glottocode) ?? "";
    out.classification = entry.family_glottocode;
  } else {
    out.parent_id = familyIds.get(entry.parent_glottocode) ?? "";
    out.taxonomic_level = entry.level;
  }
  return out;
}

function serialise(headers: readonly string[], rows: readonly Record<string, string>[]): string {
  const clean = (value: string): string => value.replace(/[\t\r\n]+/g, " ").trim();
  return [headers.join("\t"), ...rows.map((row) => headers.map((h) => clean(row[h] ?? "")).join("\t"))].join("\n") + "\n";
}

/** Pure migration over parsed lexicon records and a committed Glottolog index. */
export function migrateSpine(
  rowsByFile: Readonly<Record<string, readonly Record<string, string>[]>>,
  additionsByFile: Readonly<Record<string, ReadonlySet<string>>>,
  index: readonly LanguoidIndexEntry[],
): SpineMigrationResult[] {
  const familyRows = rowsByFile["families.tsv"] ?? [];
  const languageRows = rowsByFile["languages.tsv"] ?? [];
  const familyIndex = index.filter((entry) => entry.level === "family");
  const languageIndex = index.filter((entry) => entry.level === "language");
  const familyByCode = new Map<string, string>();
  const languageByCode = new Map<string, string>();
  for (const row of familyRows) if (row.glottocode) familyByCode.set(row.glottocode.toLowerCase(), row.id ?? "");
  for (const entry of familyIndex) {
    const candidates = familyRows.filter((row) => normaliseFamilyName(row.name ?? "") === normaliseFamilyName(entry.name));
    if (candidates.length === 1) familyByCode.set(entry.glottocode.toLowerCase(), candidates[0]?.id ?? "");
  }
  for (const row of languageRows) if (row.glottocode) languageByCode.set(row.glottocode.toLowerCase(), row.id ?? "");

  return SPECS.map((spec) => {
    const rows = rowsByFile[spec.file] ?? [];
    const ingestedIds = additionsByFile[spec.file] ?? new Set<string>();
    const substrate = spec.level === "family" ? familyIndex : languageIndex;
    const byCode = uniqueIndex(substrate, (entry) => entry.glottocode.toLowerCase());
    const bySecondary = uniqueIndex(substrate, spec.indexSecondary);
    const curatedRows = rows.filter((row) => !ingestedIds.has(row.id ?? ""));
    const shared = new Map<string, number>();
    for (const row of curatedRows) {
      const key = spec.secondary(row);
      if (key) shared.set(key, (shared.get(key) ?? 0) + 1);
    }
    let overlay = 0;
    let unmatched = 0;
    let ingested = 0;
    const records = rows.map((row) => {
      if (ingestedIds.has(row.id ?? "")) {
        ingested++;
        return { ...row, [CURATION_STATUS_COLUMN]: CURATION_STATUS.INGESTED };
      }
      const match = matchRow(row, byCode, bySecondary, spec.secondary, shared, spec.level === "family" ? "name" : "iso639-3");
      if (!match.entry) {
        unmatched++;
        return { ...row, [CURATION_STATUS_COLUMN]: CURATION_STATUS.UNMATCHED };
      }
      const migrated = replaceGlottologFields(row, match.entry, familyByCode, languageByCode, spec.file);
      if (retainedCells(row, match.entry, SPINE_FIELD_AUTHORITY[spec.file] ?? []).length === 0) {
        ingested++;
        return { ...migrated, [CURATION_STATUS_COLUMN]: CURATION_STATUS.INGESTED };
      }
      overlay++;
      return { ...migrated, [CURATION_STATUS_COLUMN]: CURATION_STATUS.INGESTED_OVERLAY };
    });
    return {
      file: spec.file,
      rows: records.length,
      ingested,
      overlay,
      unmatched,
      records,
    };
  });
}

export function runMigration(
  lexiconsDir: string = LEXICONS_DIR,
  scriptDataDir: string = SCRIPT_DATA_DIR,
  indexPath: string = path.join(REPO_ROOT, LANGUOID_INDEX),
): SpineMigrationResult[] {
  const rowsByFile: Record<string, readonly Record<string, string>[]> = {};
  const additionsByFile: Record<string, ReadonlySet<string>> = {};
  for (const spec of SPECS) {
    rowsByFile[spec.file] = readRecords(path.join(lexiconsDir, spec.file));
    additionsByFile[spec.file] = new Set(readRecords(path.join(scriptDataDir, spec.additions)).map((row) => row.id ?? ""));
  }
  const results = migrateSpine(rowsByFile, additionsByFile, readLanguoidIndex(indexPath));
  for (const result of results) {
    const existingHeaders = Object.keys(rowsByFile[result.file]?.[0] ?? {});
    const headers = existingHeaders.includes(CURATION_STATUS_COLUMN)
      ? existingHeaders
      : existingHeaders.concat(CURATION_STATUS_COLUMN);
    fs.writeFileSync(path.join(lexiconsDir, result.file), serialise(headers, result.records), "utf8");
  }
  fs.writeFileSync(
    COVERAGE_OUT,
    `${JSON.stringify({
      generatedBy: "scripts/retire-curated-spine.ts",
      statuses: Object.fromEntries(results.map((result) => [result.file, {
        rows: result.rows,
        ingested: result.ingested,
        ingestedOverlay: result.overlay,
        unmatchedCurated: result.unmatched,
      }])),
      residualUnmatchedCurated: results.reduce((total, result) => total + result.unmatched, 0),
    }, null, 2)}\n`,
    "utf8",
  );
  return results;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  for (const result of runMigration()) {
    console.log(`retire-curated-spine: ${result.file} — ${result.rows} rows; ${result.overlay} overlays / ${result.unmatched} unmatched`);
  }
}
