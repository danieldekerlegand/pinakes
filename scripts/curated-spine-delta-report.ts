/**
 * Curated-spine delta report (D4(a), tasklist 119 US-1) — the evidence the
 * retirement decision is made ON, rather than assumed.
 *
 * 113 landed Glottolog 5.3 as the language/family SUBSTRATE: `languages.tsv` grew
 * 1 099 → 8 698 rows and `families.tsv` 543 → 5 150. This report answers the
 * question that decides what happens to the 1 099 + 543 rows that were there
 * first: **for every row of the two spine lexicons, what does it hold that the
 * ingest does not?** Every row is classified as one of
 *
 *   - `SUPERSEDED` — every non-empty cell is matched or bettered by the ingest.
 *     Nothing about the row is lost by taking it from Glottolog instead.
 *   - `ADDITIVE`   — it matched a languoid, but carries at least one cell the
 *     ingest cannot supply: either a column Glottolog does not publish at all
 *     (`historical_context`, `time_origin`, `native_speakers`, a curated `sources`
 *     citation, …) or a column it does publish but holds no value for.
 *   - `UNMATCHED`  — no Glottolog counterpart at all: reconstructed proto-languages,
 *     historical variants, and rows whose only key is shared with another row and is
 *     therefore never auto-merged.
 *
 * ## Where the substrate comes from
 *
 * The ingest APPENDS only the languoids that reconciled as *new*, so
 * `scripts/data/glottolog-{languages,families}-additions.tsv` — the committed replay
 * source — cannot say what Glottolog holds about a curated row it **matched** (907
 * language rows and 206 family rows, exactly the rows this audit is about). The
 * substrate reference is therefore the flat **languoid index**,
 * `scripts/data/glottolog-languoid-index.tsv`: one row per languoid in the release,
 * carrying only the fields Glottolog publishes. It is written by
 * `engine/scripts/prepare_glottolog_release.py --index` from a downloaded release —
 * the one networked step — and committed, so this report is network-free.
 *
 * ## Matching
 *
 * The cascade mirrors `pinakes_engine.schema.glottolog_reconcile` exactly:
 * **languages** run glottocode → ISO 639-3 against Glottolog's *language-level*
 * languoids; **families** run glottocode → normalised name against its *family-level*
 * ones (`families.tsv` carries no ISO code). A key shared by more than one lexicon
 * row, or resolving to more than one languoid, is `ambiguous` — never auto-merged,
 * and counted as `UNMATCHED` here for the same reason. Run lexicon-side (one verdict
 * per lexicon row) this reproduces the Glottolog-side counts 113 recorded: **907 of
 * 1 099** language rows and **206 of 543** family rows matched.
 *
 * Emits two committed artifacts so the delta is diffable + reviewable:
 *   - docs/reference/curated-spine-delta-report.json  (deterministic; pinned by a test)
 *   - docs/explanation/curated-spine-delta-report.md  (human-readable tables)
 *
 * The per-column authority the report asserts is the same table written into
 * `docs/reference/canonical-schema.md` §9.4 — it is generated from {@link SPINE_FIELD_AUTHORITY}
 * so the document and the classifier cannot disagree about which side owns a column.
 *
 *   npx tsx scripts/curated-spine-delta-report.ts
 */
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const SCRIPT_DATA_DIR = path.join(REPO_ROOT, "scripts", "data");
const JSON_OUT = path.join(REPO_ROOT, "docs", "reference", "curated-spine-delta-report.json");
const MD_OUT = path.join(REPO_ROOT, "docs", "explanation", "curated-spine-delta-report.md");

/** The committed, network-free substrate reference (see the module docstring). */
export const LANGUOID_INDEX = "scripts/data/glottolog-languoid-index.tsv";

// --------------------------------------------------------------------------- shapes

/** One languoid of the Glottolog release, reduced to what the catalogue publishes. */
export interface LanguoidIndexEntry {
  readonly glottocode: string;
  readonly name: string;
  readonly iso639_3: string;
  /** `family` | `language` | `dialect`. */
  readonly level: string;
  readonly parent_glottocode: string;
  readonly family_glottocode: string;
  readonly is_isolate: string;
  readonly region: string;
  readonly countries: string;
  readonly latitude: string;
  readonly longitude: string;
}

/** Which side owns a lexicon column once the swap has happened. */
export type FieldAuthority =
  /** Glottolog publishes it; after the swap the ingest is the source of truth. */
  | "glottolog"
  /** Nobody publishes it — it is what the curation budget bought. */
  | "curated"
  /** Citation / retrieval / licence metadata, replaced wholesale with the ingest's. */
  | "provenance"
  /** The row key. Not content; never compared. */
  | "structural";

/** One lexicon column's authority, and the index cells that evidence it. */
export interface ColumnAuthority {
  readonly column: string;
  readonly authority: FieldAuthority;
  /**
   * For a `glottolog` column: the languoid-index cells that carry the published
   * value, first non-empty wins. Empty for every other authority.
   */
  readonly evidence: readonly (keyof LanguoidIndexEntry)[];
  readonly note: string;
}

/** The three classes the audit assigns, plus how the row got there. */
export type SpineClass = "SUPERSEDED" | "ADDITIVE" | "UNMATCHED";

/** Which key of the cascade found the counterpart (or why none was found). */
export type MatchTier = "glottocode" | "iso639-3" | "name" | "ambiguous" | "none";

/** A column that survived the swap on at least one row, and why. */
export interface RetainedField {
  readonly column: string;
  readonly rows: number;
  /**
   * `curated-only` — Glottolog does not publish the column at all.
   * `unpublished-value` — it publishes the column but holds no value for this languoid.
   * `curated-citation` — a `sources`/`source_url` cell that is not a Glottolog citation.
   */
  readonly kind: "curated-only" | "unpublished-value" | "curated-citation";
}

/** The audit of one spine lexicon. */
export interface LexiconDelta {
  readonly file: string;
  readonly rows: number;
  readonly ingestedRows: number;
  readonly curatedRows: number;
  /** The Glottolog level the cascade matches against. */
  readonly matchLevel: string;
  readonly cascade: readonly MatchTier[];
  readonly byClass: Record<SpineClass, number>;
  /** The same three counts over the curated rows alone — what 119 US-2 acts on. */
  readonly curatedByClass: Record<SpineClass, number>;
  readonly curatedByTier: Record<MatchTier, number>;
  readonly retainedFields: readonly RetainedField[];
  readonly authority: readonly ColumnAuthority[];
}

export interface SpineDeltaReport {
  readonly substrate: {
    readonly index: string;
    readonly languoids: number;
    readonly byLevel: Record<string, number>;
  };
  readonly lexicons: readonly LexiconDelta[];
}

// --------------------------------------------------------------------------- authority

/**
 * Which side owns which spine column after the swap — the report's central claim,
 * and the source of the table in `docs/reference/canonical-schema.md` §9.4.
 *
 * A column is `glottolog` when the *published catalogue* carries it (the evidence
 * cells name where), `curated` when no CLDF release does, `provenance` when it is
 * citation metadata that travels with whichever side supplied the row, and
 * `structural` when it is the row key.
 */
export const SPINE_FIELD_AUTHORITY: Readonly<Record<string, readonly ColumnAuthority[]>> = {
  "languages.tsv": [
    { column: "id", authority: "structural", evidence: [], note: "the lexicon row key" },
    { column: "name", authority: "glottolog", evidence: ["name"], note: "Glottolog's languoid name" },
    { column: "native_name", authority: "curated", evidence: [], note: "the release publishes no endonym" },
    { column: "iso639_1", authority: "curated", evidence: [], note: "Glottolog publishes ISO 639-3 only" },
    { column: "iso639_2", authority: "glottolog", evidence: ["iso639_3"], note: "the languoid's ISO 639-3 code" },
    {
      column: "family_id",
      authority: "glottolog",
      evidence: ["parent_glottocode", "family_glottocode"],
      note: "genealogy — the immediate parent, else the family root",
    },
    { column: "parent_language_id", authority: "glottolog", evidence: ["parent_glottocode"], note: "genealogy — the immediate parent languoid" },
    { column: "region", authority: "glottolog", evidence: ["region"], note: "Glottolog macroarea" },
    { column: "countries", authority: "glottolog", evidence: ["countries"], note: "ISO 3166 country codes" },
    { column: "native_speakers", authority: "curated", evidence: [], note: "no speaker counts in the release" },
    { column: "total_speakers", authority: "curated", evidence: [], note: "no speaker counts in the release" },
    { column: "status", authority: "curated", evidence: [], note: "vitality is a separate CLDF dataset, not this one" },
    { column: "time_origin", authority: "curated", evidence: [], note: "no temporal extent in the catalogue" },
    { column: "time_end", authority: "curated", evidence: [], note: "no temporal extent in the catalogue" },
    { column: "classification", authority: "glottolog", evidence: ["family_glottocode"], note: "the genealogy path IS the classification" },
    { column: "writing_system", authority: "curated", evidence: [], note: "the catalogue carries no script" },
    { column: "is_historical_variant", authority: "curated", evidence: [], note: "a pinakes distinction Glottolog does not draw" },
    { column: "is_dialect", authority: "glottolog", evidence: ["level"], note: "Glottolog's languoid level" },
    { column: "chronological_order", authority: "curated", evidence: [], note: "a pinakes presentation order" },
    { column: "historical_context", authority: "curated", evidence: [], note: "curated prose — the clearest thing nobody publishes" },
    { column: "latitude", authority: "glottolog", evidence: ["latitude"], note: "the languoid's point coordinate" },
    { column: "longitude", authority: "glottolog", evidence: ["longitude"], note: "the languoid's point coordinate" },
    { column: "confidence", authority: "provenance", evidence: [], note: "rides with whichever side supplied the row" },
    { column: "endangerment_status", authority: "curated", evidence: [], note: "Glottolog's AES ships in a different CLDF dataset" },
    { column: "retrieved_at", authority: "provenance", evidence: [], note: "rides with whichever side supplied the row" },
    { column: "source_url", authority: "provenance", evidence: [], note: "a non-Glottolog URL is a curated citation and is kept" },
    { column: "sources", authority: "provenance", evidence: [], note: "a non-Glottolog citation is curated and is kept" },
    { column: "wikidata_qid", authority: "curated", evidence: [], note: "the release publishes no QID — pinakes's anchor is its own" },
    { column: "glottocode", authority: "glottolog", evidence: ["glottocode"], note: "Glottolog's own primary identifier" },
    { column: "license", authority: "provenance", evidence: [], note: "stored at admission; never re-derived" },
    { column: "curation_status", authority: "structural", evidence: [], note: "retirement marker, not corpus content" },
  ],
  "families.tsv": [
    { column: "id", authority: "structural", evidence: [], note: "the lexicon row key" },
    { column: "name", authority: "glottolog", evidence: ["name"], note: "Glottolog's languoid name" },
    { column: "parent_id", authority: "glottolog", evidence: ["parent_glottocode"], note: "genealogy — the immediate parent family" },
    { column: "description", authority: "curated", evidence: [], note: "curated prose — the catalogue carries none" },
    { column: "taxonomic_level", authority: "glottolog", evidence: ["level"], note: "Glottolog's languoid level" },
    { column: "region", authority: "glottolog", evidence: ["region"], note: "Glottolog macroarea" },
    { column: "total_speakers", authority: "curated", evidence: [], note: "no speaker counts in the release" },
    { column: "language_count", authority: "curated", evidence: [], note: "derivable from the tree, but not published as a column" },
    { column: "license", authority: "provenance", evidence: [], note: "stored at admission; never re-derived" },
    { column: "wikidata_qid", authority: "curated", evidence: [], note: "the release publishes no QID" },
    { column: "source_url", authority: "provenance", evidence: [], note: "a non-Glottolog URL is a curated citation and is kept" },
    { column: "retrieved_at", authority: "provenance", evidence: [], note: "rides with whichever side supplied the row" },
    { column: "confidence", authority: "provenance", evidence: [], note: "rides with whichever side supplied the row" },
    { column: "sources", authority: "provenance", evidence: [], note: "a non-Glottolog citation is curated and is kept" },
    { column: "glottocode", authority: "glottolog", evidence: ["glottocode"], note: "Glottolog's own primary identifier" },
    { column: "curation_status", authority: "structural", evidence: [], note: "retirement marker, not corpus content" },
  ],
};

/**
 * Cells that carry no curated information even though they are non-empty: the
 * column's structural default. `latitude`/`longitude` `0` is the corpus's
 * "coordinate unknown" placeholder (982 of the 1 099 curated language rows hold
 * it), and a `false`/`0` flag is the schema's default rather than a curated
 * judgement. Treating them as content would make every row additive on a cell
 * nobody ever curated.
 */
export const STRUCTURAL_DEFAULTS: Readonly<Record<string, string>> = {
  latitude: "0",
  longitude: "0",
  is_dialect: "false",
  is_historical_variant: "false",
  chronological_order: "0",
};

// --------------------------------------------------------------------------- io

interface Table {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

function readTsv(abs: string): Table {
  if (!fs.existsSync(abs)) return { headers: [], rows: [] };
  const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/).filter((l) => l !== "");
  if (lines.length === 0) return { headers: [], rows: [] };
  return { headers: lines[0].split("\t"), rows: lines.slice(1).map((l) => l.split("\t")) };
}

/** A table as `column -> value` records, so a caller reads by name. */
export function readRecords(abs: string): Record<string, string>[] {
  const { headers, rows } = readTsv(abs);
  return rows.map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((h, i) => {
      record[h] = (cells[i] ?? "").trim();
    });
    return record;
  });
}

export function readLanguoidIndex(abs: string): LanguoidIndexEntry[] {
  return readRecords(abs) as unknown as LanguoidIndexEntry[];
}

// --------------------------------------------------------------------------- matching

/** The family reconciler's name key — case + whitespace folded (mirrors the acquire script). */
export function normaliseFamilyName(name: string): string {
  return name.toLowerCase().split(/\s+/).filter((p) => p !== "").join(" ");
}

/** The value of the first evidence cell that is non-empty, or `""`. */
export function publishedValue(
  entry: LanguoidIndexEntry,
  evidence: readonly (keyof LanguoidIndexEntry)[],
): string {
  for (const cell of evidence) {
    const value = (entry[cell] ?? "").trim();
    if (value !== "") return value;
  }
  return "";
}

/** One row's verdict: the languoid it matched (if any) and the tier that found it. */
export interface Match {
  readonly entry: LanguoidIndexEntry | undefined;
  readonly tier: MatchTier;
}

/** Index a languoid slice by a key, keeping collisions so ambiguity is visible. */
function bucket(
  entries: readonly LanguoidIndexEntry[],
  key: (e: LanguoidIndexEntry) => string,
): Map<string, LanguoidIndexEntry[]> {
  const out = new Map<string, LanguoidIndexEntry[]>();
  for (const entry of entries) {
    const k = key(entry);
    if (k === "") continue;
    const existing = out.get(k);
    if (existing) existing.push(entry);
    else out.set(k, [entry]);
  }
  return out;
}

/** How many lexicon rows share each secondary key — the other half of ambiguity. */
function keyCounts(
  rows: readonly Record<string, string>[],
  key: (r: Record<string, string>) => string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const k = key(row);
    if (k === "") continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** The two-key cascade, run lexicon-side: one verdict per lexicon row. */
export function matchRow(
  row: Record<string, string>,
  byGlottocode: Map<string, LanguoidIndexEntry[]>,
  bySecondary: Map<string, LanguoidIndexEntry[]>,
  secondaryKey: (r: Record<string, string>) => string,
  secondaryShared: Map<string, number>,
  secondaryTier: MatchTier,
): Match {
  const glottocode = (row["glottocode"] ?? "").trim().toLowerCase();
  const strong = glottocode === "" ? undefined : byGlottocode.get(glottocode);
  if (strong && strong.length === 1) return { entry: strong[0], tier: "glottocode" };
  if (strong && strong.length > 1) return { entry: undefined, tier: "ambiguous" };

  const key = secondaryKey(row);
  const weak = key === "" ? undefined : bySecondary.get(key);
  if (weak === undefined) return { entry: undefined, tier: "none" };
  // A key resolving to two languoids, or shared by two lexicon rows, is never
  // auto-merged (glottolog_reconcile.py's rule) — so it is not a counterpart.
  if (weak.length > 1 || (secondaryShared.get(key) ?? 0) > 1) {
    return { entry: undefined, tier: "ambiguous" };
  }
  return { entry: weak[0], tier: secondaryTier };
}

// --------------------------------------------------------------------------- classification

/** The cells of *row* the ingest cannot supply — empty means SUPERSEDED. */
export function retainedCells(
  row: Record<string, string>,
  entry: LanguoidIndexEntry,
  authority: readonly ColumnAuthority[],
): RetainedField[] {
  const byColumn = new Map(authority.map((a) => [a.column, a]));
  const retained: RetainedField[] = [];
  for (const [column, raw] of Object.entries(row)) {
    const value = (raw ?? "").trim();
    if (value === "") continue;
    if (STRUCTURAL_DEFAULTS[column] === value) continue;
    const owner = byColumn.get(column);
    // An unmapped column is curated by default: an audit must not silently drop a
    // cell just because the authority table has not caught up with the schema.
    const kind = owner?.authority ?? "curated";
    if (kind === "structural") continue;
    if (kind === "curated") {
      retained.push({ column, rows: 1, kind: "curated-only" });
    } else if (kind === "glottolog") {
      if (publishedValue(entry, owner?.evidence ?? []) === "") {
        retained.push({ column, rows: 1, kind: "unpublished-value" });
      }
    } else if (column === "sources" || column === "source_url") {
      if (!value.toLowerCase().includes("glottolog")) {
        retained.push({ column, rows: 1, kind: "curated-citation" });
      }
    }
  }
  return retained;
}

const EMPTY_CLASSES: Record<SpineClass, number> = { SUPERSEDED: 0, ADDITIVE: 0, UNMATCHED: 0 };
const EMPTY_TIERS: Record<MatchTier, number> = {
  glottocode: 0,
  "iso639-3": 0,
  name: 0,
  ambiguous: 0,
  none: 0,
};

interface LexiconSpec {
  readonly file: string;
  readonly additions: string;
  readonly matchLevel: string;
  readonly cascade: readonly MatchTier[];
  readonly secondaryKey: (row: Record<string, string>) => string;
  readonly secondaryIndexKey: (entry: LanguoidIndexEntry) => string;
}

const LEXICON_SPECS: readonly LexiconSpec[] = [
  {
    file: "languages.tsv",
    additions: "glottolog-languages-additions.tsv",
    matchLevel: "language",
    cascade: ["glottocode", "iso639-3"],
    secondaryKey: (row) => (row["iso639_2"] ?? "").trim().toLowerCase(),
    secondaryIndexKey: (entry) => (entry.iso639_3 ?? "").trim().toLowerCase(),
  },
  {
    file: "families.tsv",
    additions: "glottolog-families-additions.tsv",
    matchLevel: "family",
    cascade: ["glottocode", "name"],
    secondaryKey: (row) => normaliseFamilyName(row["name"] ?? ""),
    secondaryIndexKey: (entry) => normaliseFamilyName(entry.name ?? ""),
  },
];

export function buildLexiconDelta(
  spec: LexiconSpec,
  lexiconRows: readonly Record<string, string>[],
  ingestedIds: ReadonlySet<string>,
  index: readonly LanguoidIndexEntry[],
): LexiconDelta {
  const authority = SPINE_FIELD_AUTHORITY[spec.file] ?? [];
  const slice = index.filter((e) => e.level === spec.matchLevel);
  const byGlottocode = bucket(slice, (e) => e.glottocode.trim().toLowerCase());
  const bySecondary = bucket(slice, spec.secondaryIndexKey);
  const curatedRows = lexiconRows.filter((r) => !ingestedIds.has(r["id"] ?? ""));
  const secondaryShared = keyCounts(curatedRows, spec.secondaryKey);

  const byClass = { ...EMPTY_CLASSES };
  const curatedByClass = { ...EMPTY_CLASSES };
  const curatedByTier = { ...EMPTY_TIERS };
  const retained = new Map<string, RetainedField>();

  for (const row of lexiconRows) {
    const isIngested = ingestedIds.has(row["id"] ?? "");
    // An ingested row's own key is unique by construction, so the shared-key test
    // applies to the curated side only — otherwise the ingest would shadow itself.
    const shared = isIngested ? new Map<string, number>() : secondaryShared;
    const match = matchRow(
      row,
      byGlottocode,
      bySecondary,
      spec.secondaryKey,
      shared,
      spec.cascade[1] ?? "none",
    );
    if (!isIngested) curatedByTier[match.tier] += 1;
    if (match.entry === undefined) {
      byClass.UNMATCHED += 1;
      if (!isIngested) curatedByClass.UNMATCHED += 1;
      continue;
    }
    const cells = retainedCells(row, match.entry, authority);
    const verdict: SpineClass = cells.length === 0 ? "SUPERSEDED" : "ADDITIVE";
    byClass[verdict] += 1;
    if (!isIngested) {
      curatedByClass[verdict] += 1;
      for (const cell of cells) {
        const key = `${cell.column} ${cell.kind}`;
        const seen = retained.get(key);
        retained.set(key, { column: cell.column, kind: cell.kind, rows: (seen?.rows ?? 0) + 1 });
      }
    }
  }

  return {
    file: spec.file,
    rows: lexiconRows.length,
    ingestedRows: lexiconRows.length - curatedRows.length,
    curatedRows: curatedRows.length,
    matchLevel: spec.matchLevel,
    cascade: spec.cascade,
    byClass,
    curatedByClass,
    curatedByTier,
    retainedFields: [...retained.values()].sort(
      (a, b) => b.rows - a.rows || a.column.localeCompare(b.column),
    ),
    authority,
  };
}

export function buildReport(
  lexiconsDir: string = LEXICONS_DIR,
  scriptDataDir: string = SCRIPT_DATA_DIR,
): SpineDeltaReport {
  const index = readLanguoidIndex(path.join(REPO_ROOT, LANGUOID_INDEX));
  const byLevel: Record<string, number> = {};
  for (const entry of index) byLevel[entry.level] = (byLevel[entry.level] ?? 0) + 1;

  const lexicons = LEXICON_SPECS.map((spec) => {
    const rows = readRecords(path.join(lexiconsDir, spec.file));
    const ingestedIds = new Set(
      readRecords(path.join(scriptDataDir, spec.additions)).map((r) => r["id"] ?? ""),
    );
    return buildLexiconDelta(spec, rows, ingestedIds, index);
  });

  return {
    substrate: {
      index: LANGUOID_INDEX,
      languoids: index.length,
      byLevel: Object.fromEntries(Object.entries(byLevel).sort(([a], [b]) => a.localeCompare(b))),
    },
    lexicons,
  };
}

// --------------------------------------------------------------------------- render

const CLASS_MEANING: Record<SpineClass, string> = {
  SUPERSEDED: "every non-empty cell is matched or bettered by the ingest",
  ADDITIVE: "matched a languoid, but carries a cell the ingest cannot supply",
  UNMATCHED: "no Glottolog counterpart — nobody publishes this row",
};

const KIND_MEANING: Record<RetainedField["kind"], string> = {
  "curated-only": "Glottolog does not publish this column",
  "unpublished-value": "Glottolog publishes the column but holds no value here",
  "curated-citation": "a citation that is not Glottolog's",
};

const AUTHORITY_LABEL: Record<FieldAuthority, string> = {
  glottolog: "**Glottolog** (ingest)",
  curated: "**curated** (pinakes)",
  provenance: "provenance",
  structural: "structural",
};

/**
 * The `Status · Updated · Owner` banner the documentation standard requires of every file
 * under `docs/`. It is EMITTED, not hand-added: this document is generated, so a banner
 * edited into the committed markdown would be erased by the next regeneration — and the
 * "committed markdown matches a fresh render" test would go red first. Bump `UPDATED` when
 * the rendered content changes.
 */
const DOC_UPDATED = "2026-08-21";
const DOC_BANNER = `> **Status:** Current \u00b7 **Updated:** ${DOC_UPDATED} \u00b7 **Owner:** pinakes`;

/** Pure: renders the delta report as a Markdown document (deterministic). */
export function renderMarkdown(report: SpineDeltaReport): string {
  const lines: string[] = [];
  lines.push("# Curated-spine delta report");
  lines.push("");
  lines.push(DOC_BANNER);
  lines.push("");
  lines.push(
    "What the hand-curated language and family spine still holds that the Glottolog " +
      "ingest does not — the evidence tasklist 119's retirement decision is made ON " +
      "(Decision D4(a) §2–3). Generated by " +
      "[`scripts/curated-spine-delta-report.ts`](../../scripts/curated-spine-delta-report.ts); " +
      "regenerate with `npx tsx scripts/curated-spine-delta-report.ts`. The machine-readable " +
      "form is [`docs/reference/curated-spine-delta-report.json`](../reference/curated-spine-delta-report.json).",
  );
  lines.push("");
  lines.push("## The substrate this is measured against");
  lines.push("");
  lines.push(
    `[\`${report.substrate.index}\`](../../${report.substrate.index}) — **${report.substrate.languoids.toLocaleString("en-US")} languoids** ` +
      `(${Object.entries(report.substrate.byLevel)
        .map(([level, count]) => `${count.toLocaleString("en-US")} ${level}-level`)
        .join(", ")}), one row per languoid carrying only the fields Glottolog publishes. ` +
      "The ingest appends only the languoids that reconciled as *new*, so the " +
      "`glottolog-*-additions.tsv` replay TSVs cannot say what the catalogue holds about a " +
      "curated row it **matched** — which is every row this audit is about. The index can, " +
      "and it is committed, so this report is network-free. It is written by " +
      "[`engine/scripts/prepare_glottolog_release.py`](../../engine/scripts/prepare_glottolog_release.py) " +
      "`--index` from a downloaded release (the one networked step).",
  );
  lines.push("");
  lines.push("## Classes");
  lines.push("");
  lines.push("| Class | Meaning |");
  lines.push("|---|---|");
  for (const [name, meaning] of Object.entries(CLASS_MEANING)) {
    lines.push(`| \`${name}\` | ${meaning} |`);
  }
  lines.push("");

  for (const lexicon of report.lexicons) {
    lines.push(`## \`${lexicon.file}\``);
    lines.push("");
    lines.push(
      `${lexicon.rows.toLocaleString("en-US")} rows — ${lexicon.ingestedRows.toLocaleString("en-US")} ingested by 113, ` +
        `${lexicon.curatedRows.toLocaleString("en-US")} curated before it. Cascade: ` +
        `${lexicon.cascade.map((t) => `\`${t}\``).join(" → ")}, against Glottolog's ` +
        `**${lexicon.matchLevel}-level** languoids.`,
    );
    lines.push("");
    lines.push("| Class | All rows | Curated rows |");
    lines.push("|---|---:|---:|");
    for (const name of Object.keys(CLASS_MEANING) as SpineClass[]) {
      lines.push(`| \`${name}\` | ${lexicon.byClass[name]} | ${lexicon.curatedByClass[name]} |`);
    }
    lines.push("");
    lines.push("How the curated rows resolved against the catalogue:");
    lines.push("");
    lines.push("| Match tier | Curated rows |");
    lines.push("|---|---:|");
    for (const tier of Object.keys(EMPTY_TIERS) as MatchTier[]) {
      if (lexicon.curatedByTier[tier] === 0) continue;
      lines.push(`| \`${tier}\` | ${lexicon.curatedByTier[tier]} |`);
    }
    lines.push("");
    if (lexicon.retainedFields.length === 0) {
      lines.push("No curated cell survives the swap: every matched row is `SUPERSEDED`.");
      lines.push("");
    } else {
      lines.push(
        "**Per-field evidence** — the cells that make a matched row `ADDITIVE`, i.e. exactly " +
          "what a swap must preserve. Counted over curated rows only.",
      );
      lines.push("");
      lines.push("| Column | Rows | Why it survives |");
      lines.push("|---|---:|---|");
      for (const field of lexicon.retainedFields) {
        lines.push(`| \`${field.column}\` | ${field.rows} | ${KIND_MEANING[field.kind]} |`);
      }
      lines.push("");
    }
    lines.push(`### Column authority after the swap — \`${lexicon.file}\``);
    lines.push("");
    lines.push("| Column | Authoritative side | Evidence in the languoid index | Note |");
    lines.push("|---|---|---|---|");
    for (const column of lexicon.authority) {
      const evidence =
        column.evidence.length === 0
          ? "—"
          : column.evidence.map((cell) => `\`${cell}\``).join(" › ");
      lines.push(
        `| \`${column.column}\` | ${AUTHORITY_LABEL[column.authority]} | ${evidence} | ${column.note} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Cells that carry no curated information");
  lines.push("");
  lines.push(
    "A non-empty cell holding its column's structural default is not a curated value, and " +
      "counting it as one would make every row additive on something nobody ever curated. " +
      "The declared defaults:",
  );
  lines.push("");
  lines.push("| Column | Default |");
  lines.push("|---|---|");
  for (const [column, value] of Object.entries(STRUCTURAL_DEFAULTS)) {
    lines.push(`| \`${column}\` | \`${value}\` |`);
  }
  lines.push("");
  lines.push(
    "*The column-authority tables above are the same statement as " +
      "[`docs/reference/canonical-schema.md`](../reference/canonical-schema.md) §9.4 — both are " +
      "rendered from `SPINE_FIELD_AUTHORITY`, so the schema reference and the classifier cannot " +
      "disagree about which side owns a column.*",
  );
  lines.push("");
  return lines.join("\n");
}

/**
 * Pure: renders §9.4 of `docs/reference/canonical-schema.md` — the spine's per-column
 * authority after the D4(a) swap.
 *
 * The schema reference states this mapping and the classifier enforces it, so both are
 * rendered from {@link SPINE_FIELD_AUTHORITY} and a test asserts the committed document
 * contains this exact block. Editing the doc by hand is therefore a red test, not a
 * silent divergence between what the schema says and what the audit counts.
 */
export function renderSchemaAuthoritySection(): string {
  const lines: string[] = [];
  lines.push("### 9.4 Languoid field authority — Glottolog vs curated (D4(a), tasklist 119)");
  lines.push("");
  lines.push(
    "§9.2 settles pinakes-vs-graph. This settles **pinakes-vs-published-catalogue** for the two",
  );
  lines.push(
    "spine lexicons, which is a different question: 113 landed Glottolog 5.3 as the language/family",
  );
  lines.push(
    "substrate, so for every column below there is now an answer to *which side is authoritative*.",
  );
  lines.push(
    "**What a published CLDF release covers is INGESTED, never hand-curated**; the curated columns",
  );
  lines.push(
    "are what the curation budget is actually for. The counts behind the mapping are in",
  );
  lines.push(
    "[`docs/explanation/curated-spine-delta-report.md`](../explanation/curated-spine-delta-report.md).",
  );
  lines.push("");
  lines.push(
    "`provenance` columns ride with whichever side supplied the row — except a `sources`/`source_url`",
  );
  lines.push(
    "cell that does **not** cite Glottolog, which is a curated citation and is kept.",
  );
  for (const [file, columns] of Object.entries(SPINE_FIELD_AUTHORITY)) {
    lines.push("");
    lines.push(`**\`data/source/lexicons/${file}\`**`);
    lines.push("");
    lines.push("| Column | Authoritative side | Evidence in the languoid index | Note |");
    lines.push("|---|---|---|---|");
    for (const column of columns) {
      const evidence =
        column.evidence.length === 0
          ? "\u2014"
          : column.evidence.map((cell) => `\`${cell}\``).join(" \u203a ");
      lines.push(
        `| \`${column.column}\` | ${AUTHORITY_LABEL[column.authority]} | ${evidence} | ${column.note} |`,
      );
    }
  }
  lines.push("");
  lines.push(
    "Rendered from `SPINE_FIELD_AUTHORITY` in",
  );
  lines.push(
    "[`scripts/curated-spine-delta-report.ts`](../../scripts/curated-spine-delta-report.ts) and pinned",
  );
  lines.push(
    "by `scripts/curated-spine-delta-report.test.ts`, so the reference and the audit cannot disagree",
  );
  lines.push("about which side owns a column.");
  return lines.join("\n");
}

export function writeReport(report: SpineDeltaReport): void {
  fs.writeFileSync(JSON_OUT, `${JSON.stringify(report, null, 2)}\n`, "utf-8");
  fs.writeFileSync(MD_OUT, renderMarkdown(report), "utf-8");
}

// Run-as-CLI guard.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))
) {
  if (process.argv.includes("--schema-section")) {
    console.log(renderSchemaAuthoritySection());
    process.exit(0);
  }
  const report = buildReport();
  writeReport(report);
  for (const lexicon of report.lexicons) {
    const c = lexicon.curatedByClass;
    console.log(
      `curated-spine-delta-report: ${lexicon.file} — ${lexicon.rows} rows; curated ` +
        `${lexicon.curatedRows} = ${c.SUPERSEDED} superseded / ${c.ADDITIVE} additive / ${c.UNMATCHED} unmatched`,
    );
  }
  console.log(`  wrote ${path.relative(REPO_ROOT, JSON_OUT)} + ${path.relative(REPO_ROOT, MD_OUT)}`);
}
