/**
 * Curate the ingested Glottography speaker areas into the committed additions TSV
 * (`scripts/data/language-range-polygons-additions.tsv`) that grows
 * `data/source/lexicons/language-range-polygons.tsv` (tasklist 113 US-2, closing the
 * ROADMAP §8.4 gap 109 opened).
 *
 * Third instance of the **engine-derived additions producer** shape
 * (`acquire-glottolog-additions.ts` is the first — see `scripts/CLAUDE.md`). The
 * networked step is upstream and human-side:
 *
 *   1. download a Glottography release (`Glottography/asher2007world`, whose
 *      `cldf/contemporary` + `cldf/traditional` are the world's language areas);
 *   2. `uv run python engine/scripts/prepare_glottography_release.py --release
 *      <cldf/contemporary> --out <dir>` — joins `languages.csv` onto the polygons and
 *      rewrites the rendering-vocabulary properties into the ones the category maps,
 *      simplifying the geometry at a stated tolerance;
 *   3. `uv run pinakes_engine run inputs/jobs/language-ranges.yml` (from `engine/`,
 *      with `categories/language-range-polygons.yml`'s `source.query` pointed at the
 *      prepared file).
 *
 * This script then reads the **built corpus**
 * (`engine/out/language-ranges/corpus/nodes/language.tsv`, gitignored) and emits the
 * TSV. Everything downstream — `--add-rows`, the QA gate, CI — replays the committed
 * TSV and never touches the network.
 *
 * Curation rules:
 *  - **A range polygon is an ATTRIBUTE of a language**, so it is emitted only when its
 *    glottocode resolves to exactly one `languages.tsv` row (the glottocode → ISO 639-3
 *    cascade `pinakes_engine.schema.glottolog_reconcile` runs). An area whose language
 *    is not in the lexicon, or whose code is claimed by two rows, is **withheld and
 *    counted** — never written with a dangling or guessed `language_id`.
 *  - **`family_id` comes from the matched language row**, never from the release's own
 *    family *name* ("South Omotic" is not a lexicon id). Blank when the language row
 *    carries no family.
 *  - **A curated polygon is never displaced.** A language that already has a polygon of
 *    the same `range_type` is skipped (Guiding Principle #8) and counted; the ingest
 *    grows the coverage rather than re-stating it.
 *  - **The simplification rides on the row.** Every emitted `notes` cell records the
 *    Douglas-Peucker tolerance its geometry was simplified at, so the transformation is
 *    legible in the corpus itself.
 *  - Every row carries `license=CC-BY-4.0` (verified in
 *    `engine/src/pinakes_engine/schema/cldf_licenses.py` as
 *    `glottography-asher2007world`), the dataset URL, `retrieved_at`, `confidence` and
 *    the atlas citation in `sources`. No URL is fabricated — Glottography publishes no
 *    per-area landing page, so the record's own dataset URL is carried through.
 *
 * Run:  npx tsx scripts/acquire-language-range-additions.ts [--corpus <language.tsv>]
 *       [--out-dir <dir>] [--range-type current]
 */

import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const DEFAULT_CORPUS_NODES = path.join(
  REPO_ROOT,
  "engine",
  "out",
  "language-ranges",
  "corpus",
  "nodes",
  "language.tsv",
);
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, "scripts", "data");
const OUT_FILE = "language-range-polygons-additions.tsv";

/** The target lexicon's own confidence scale is 0-100, not 0-1 (see `scripts/CLAUDE.md`). */
const LEXICON_CONFIDENCE = "80";

/** One ingested speaker area, reduced to what the lexicon needs. */
export interface RangeNode {
  readonly glottocode: string;
  readonly name: string;
  readonly iso: string;
  readonly geometry: string;
  readonly rangeType: string;
  readonly timePeriodStart: string;
  readonly timePeriodLabel: string;
  readonly sources: string;
  readonly sourceMaps: string;
  readonly tolerance: string;
  readonly license: string;
  readonly sourceUrl: string;
  readonly retrievedAt: string;
}

/** An existing `languages.tsv` row, reduced to its reconciliation keys. */
export interface ExistingLanguage {
  readonly id: string;
  readonly glottocode: string;
  readonly iso: string;
  readonly familyId: string;
}

/** The curated corpus this run reconciles against. */
export interface ExistingCorpus {
  readonly languages: readonly ExistingLanguage[];
  /** `language_id` → the `range_type`s it already carries a polygon for. */
  readonly polygons: ReadonlyMap<string, ReadonlySet<string>>;
  /** Every id already used by the target lexicon or any node lexicon. */
  readonly usedIds: ReadonlySet<string>;
}

/** The run's record — deterministic, printed and written beside the TSV. */
export interface RangeAdditionsBuild {
  readonly rows: readonly Record<string, string>[];
  readonly columns: readonly string[];
  readonly report: {
    readonly incoming: number;
    readonly existingLanguages: number;
    readonly existingPolygons: number;
    readonly matchedByGlottocode: number;
    readonly matchedByIso: number;
    readonly ambiguous: number;
    readonly unmatched: number;
    readonly alreadyCovered: number;
    readonly emitted: number;
    readonly idCollisions: number;
    readonly withoutFamily: number;
    readonly licenses: Record<string, number>;
  };
}

// --------------------------------------------------------------------------- readers

/** Strip a Neo4j import header suffix (`csid:ID` → `csid`, `lat:float` → `lat`). */
function stripHeader(cell: string): string {
  if (cell.startsWith(":")) return cell;
  return cell.split(":")[0] ?? cell;
}

/**
 * Reverse `schema/tsvio.py`'s cell escape (`\\` → `\`, `\t` → TAB, `\r`, `\n`).
 *
 * GOTCHA the Glottolog producer never hit: the engine's corpus TSVs are written
 * through that lossless escape, and this ingest is the first whose `extra` overflow
 * carries **nested JSON** (the geometry). Its quotes arrive as `\\"`, so a raw
 * `JSON.parse` of the overflow cell throws and every area reads as "no geometry" —
 * silently, because `overflowOf` falls back to an empty object. Decode first.
 */
export function decodeCell(cell: string): string {
  if (!cell.includes("\\")) return cell;
  const decoded: string[] = [];
  for (let i = 0; i < cell.length; i++) {
    if (cell[i] !== "\\" || i + 1 >= cell.length) {
      decoded.push(cell[i]);
      continue;
    }
    const next = cell[++i];
    decoded.push(
      next === "t" ? "\t" : next === "r" ? "\r" : next === "n" ? "\n" : next,
    );
  }
  return decoded.join("");
}

function overflowOf(cell: string): Record<string, string> {
  if (cell.trim() === "") return {};
  try {
    const parsed: unknown = JSON.parse(cell);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      out[k] = v === null || v === undefined ? "" : String(v);
    }
    return out;
  } catch {
    return {};
  }
}

/** Read a built `corpus/nodes/language.tsv` as {@link RangeNode}s. */
export function readCorpusNodes(content: string): RangeNode[] {
  const lines = content.split("\n").filter((l) => l !== "");
  if (lines.length === 0) return [];
  const headers = lines[0].split("\t").map(stripHeader);
  const idx = new Map(headers.map((h, i) => [h, i]));
  const at = (cells: string[], name: string): string =>
    decodeCell((cells[idx.get(name) ?? -1] ?? "").trim());
  const nodes: RangeNode[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split("\t");
    const extra = overflowOf(at(cells, "extra"));
    const glottocode = at(cells, "language_code");
    const geometry = (extra["geometry"] ?? "").trim();
    // The synthetic type/category hubs carry neither, and are not speaker areas.
    if (glottocode === "" || geometry === "") continue;
    nodes.push({
      glottocode,
      name: at(cells, "name"),
      iso: at(cells, "lang"),
      geometry,
      rangeType: (extra["range_type"] ?? "").trim(),
      timePeriodStart: (extra["time_period_start"] ?? "").trim(),
      timePeriodLabel: (extra["time_period_label"] ?? "").trim(),
      sources: (extra["sources"] ?? "").trim(),
      sourceMaps: (extra["source_maps"] ?? "").trim(),
      tolerance: (extra["simplified_tolerance_degrees"] ?? "").trim(),
      license: at(cells, "license"),
      sourceUrl: at(cells, "source_url"),
      retrievedAt: at(cells, "retrieved_at"),
    });
  }
  return nodes;
}

function readLexiconRows(abs: string): { headers: string[]; rows: string[][] } {
  if (!fs.existsSync(abs)) return { headers: [], rows: [] };
  const lines = fs
    .readFileSync(abs, "utf8")
    .split(/\r?\n/)
    .filter((l) => l !== "");
  if (lines.length === 0) return { headers: [], rows: [] };
  return { headers: lines[0].split("\t"), rows: lines.slice(1).map((l) => l.split("\t")) };
}

/** Every lexicon file that maps to a canonical node type (for corpus-wide id dedup). */
function nodeLexiconFiles(): string[] {
  const mapping = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "contracts", "lexicon-mapping.json"), "utf8"),
  ) as { files: { file: string; kind: string }[] };
  return mapping.files.filter((f) => f.kind === "node").map((f) => f.file);
}

/** Load the curated corpus this run reconciles against. */
export function loadExistingCorpus(lexiconsDir: string = LEXICONS_DIR): ExistingCorpus {
  const usedIds = new Set<string>();
  for (const file of [...nodeLexiconFiles(), "language-range-polygons.tsv"]) {
    const { headers, rows } = readLexiconRows(path.join(lexiconsDir, file));
    const i = headers.indexOf("id");
    if (i < 0) continue;
    for (const cells of rows) {
      const id = (cells[i] ?? "").trim();
      if (id !== "") usedIds.add(id);
    }
  }

  const languagesFile = readLexiconRows(path.join(lexiconsDir, "languages.tsv"));
  const langIdx = new Map(languagesFile.headers.map((h, i) => [h, i]));
  const langAt = (cells: string[], name: string): string =>
    (cells[langIdx.get(name) ?? -1] ?? "").trim();
  const languages = languagesFile.rows
    .map((cells) => ({
      id: langAt(cells, "id"),
      glottocode: langAt(cells, "glottocode").toLowerCase(),
      iso: langAt(cells, "iso639_2").toLowerCase(),
      familyId: langAt(cells, "family_id"),
    }))
    .filter((row) => row.id !== "");

  const polygonsFile = readLexiconRows(path.join(lexiconsDir, "language-range-polygons.tsv"));
  const polyIdx = new Map(polygonsFile.headers.map((h, i) => [h, i]));
  const polygons = new Map<string, Set<string>>();
  for (const cells of polygonsFile.rows) {
    const languageId = (cells[polyIdx.get("language_id") ?? -1] ?? "").trim();
    if (languageId === "") continue;
    const rangeType = (cells[polyIdx.get("range_type") ?? -1] ?? "").trim().toLowerCase();
    const bucket = polygons.get(languageId);
    if (bucket) bucket.add(rangeType);
    else polygons.set(languageId, new Set([rangeType]));
  }

  return { languages, polygons, usedIds };
}

// --------------------------------------------------------------------------- builder

function indexBy(
  rows: readonly ExistingLanguage[],
  key: (row: ExistingLanguage) => string,
): Map<string, ExistingLanguage[]> {
  const out = new Map<string, ExistingLanguage[]>();
  for (const row of rows) {
    const k = key(row);
    if (k === "") continue;
    const bucket = out.get(k);
    if (bucket) bucket.push(row);
    else out.set(k, [row]);
  }
  return out;
}

const COLUMNS = [
  "id",
  "name",
  "wikidata_qid",
  "source_url",
  "retrieved_at",
  "confidence",
  "sources",
  "language_id",
  "family_id",
  "geometry",
  "range_type",
  "time_period_start",
  "time_period_end",
  "time_period_label",
  "notes",
  "license",
] as const;

/**
 * Classify + curate the ingested speaker areas into appendable rows. Pure over its
 * inputs (no filesystem, no network) so tests drive it with in-memory nodes.
 */
export function buildRangeAdditions(
  nodes: readonly RangeNode[],
  existing: ExistingCorpus,
): RangeAdditionsBuild {
  const byGlottocode = indexBy(existing.languages, (row) => row.glottocode);
  const byIso = indexBy(existing.languages, (row) => row.iso);
  const usedIds = new Set(existing.usedIds);
  const covered = new Map<string, Set<string>>();
  for (const [languageId, types] of existing.polygons) {
    covered.set(languageId, new Set(types));
  }

  const licenses: Record<string, number> = {};
  const rows: Record<string, string>[] = [];
  let matchedByGlottocode = 0;
  let matchedByIso = 0;
  let ambiguous = 0;
  let unmatched = 0;
  let alreadyCovered = 0;
  let idCollisions = 0;
  let withoutFamily = 0;

  for (const node of nodes) {
    licenses[node.license] = (licenses[node.license] ?? 0) + 1;

    const glottoMatches = byGlottocode.get(node.glottocode.toLowerCase());
    const isoMatches = node.iso === "" ? undefined : byIso.get(node.iso.toLowerCase());
    const candidates = glottoMatches ?? isoMatches;
    if (candidates === undefined) {
      unmatched++;
      continue;
    }
    if (candidates.length > 1) {
      // A code claimed by two lexicon rows cannot address one language.
      ambiguous++;
      continue;
    }
    if (glottoMatches) matchedByGlottocode++;
    else matchedByIso++;

    const language = candidates[0];
    const rangeType = node.rangeType === "" ? "current" : node.rangeType;
    const already = covered.get(language.id);
    if (already?.has(rangeType.toLowerCase())) {
      alreadyCovered++;
      continue;
    }

    let id = `${node.glottocode}-${rangeType}-range`;
    if (usedIds.has(id)) {
      idCollisions++;
      let n = 2;
      while (usedIds.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    usedIds.add(id);
    if (already) already.add(rangeType.toLowerCase());
    else covered.set(language.id, new Set([rangeType.toLowerCase()]));
    if (language.familyId === "") withoutFamily++;

    rows.push({
      id,
      // The target lexicon has no `name` column; the write-back still requires a
      // non-empty, non-duplicate name, and the glottocode is what makes it unique.
      name: `${node.name} speaker area (${node.glottocode})`,
      wikidata_qid: "",
      source_url: node.sourceUrl,
      retrieved_at: node.retrievedAt,
      confidence: LEXICON_CONFIDENCE,
      sources: node.sources,
      language_id: language.id,
      family_id: language.familyId,
      geometry: node.geometry,
      range_type: rangeType,
      time_period_start: node.timePeriodStart,
      time_period_end: "null",
      time_period_label: node.timePeriodLabel,
      notes: notesFor(node),
      license: node.license,
    });
  }

  return {
    rows,
    columns: [...COLUMNS],
    report: {
      incoming: nodes.length,
      existingLanguages: existing.languages.length,
      existingPolygons: [...existing.polygons.values()].reduce(
        (total, types) => total + types.size,
        0,
      ),
      matchedByGlottocode,
      matchedByIso,
      ambiguous,
      unmatched,
      alreadyCovered,
      emitted: rows.length,
      idCollisions,
      withoutFamily,
      licenses,
    },
  };
}

/** The per-row provenance of the transformation, not just of the source. */
function notesFor(node: RangeNode): string {
  const parts = [
    node.sourceMaps === ""
      ? "Digitised speaker area (Glottography)"
      : `Digitised speaker area (Glottography, ${node.sourceMaps})`,
  ];
  if (node.tolerance !== "") {
    parts.push(`Douglas-Peucker simplified at ${node.tolerance}°`);
  }
  return parts.join("; ");
}

// --------------------------------------------------------------------------- fs side

function serialise(
  columns: readonly string[],
  rows: readonly Record<string, string>[],
): string {
  const cell = (value: string): string => value.replace(/[\t\r\n]+/g, " ").trim();
  const out = [columns.join("\t")];
  for (const row of rows) out.push(columns.map((c) => cell(row[c] ?? "")).join("\t"));
  return out.join("\n") + "\n";
}

/** Build from the live corpus + lexicons and write the committed TSV. */
export function runAcquire(
  corpusNodes: string = DEFAULT_CORPUS_NODES,
  outDir: string = DEFAULT_OUT_DIR,
  lexiconsDir: string = LEXICONS_DIR,
): RangeAdditionsBuild {
  if (!fs.existsSync(corpusNodes)) {
    throw new Error(
      `corpus nodes not found at ${corpusNodes}\n` +
        "build them first: prepare a Glottography release, then " +
        "`uv run pinakes_engine run inputs/jobs/language-ranges.yml` from engine/.",
    );
  }
  const built = buildRangeAdditions(
    readCorpusNodes(fs.readFileSync(corpusNodes, "utf8")),
    loadExistingCorpus(lexiconsDir),
  );
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, OUT_FILE), serialise(built.columns, built.rows), "utf8");
  return built;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const argv = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const built = runAcquire(
    flag("corpus") ?? DEFAULT_CORPUS_NODES,
    flag("out-dir") ?? DEFAULT_OUT_DIR,
  );
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(built.report, null, 2));
  // eslint-disable-next-line no-console
  console.log(`wrote ${built.rows.length} range-polygon addition rows`);
}
