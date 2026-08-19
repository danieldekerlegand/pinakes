/**
 * Curate the ingested Glottolog languoid corpus into the two committed additions TSVs
 * (`scripts/data/glottolog-{languages,families}-additions.tsv`) that grow
 * `data/source/lexicons/{languages,families}.tsv` (tasklist 113 US-1, Decision D4(a)).
 *
 * This is the **replay-source producer** of the Glottolog substrate run. The networked
 * step is upstream of it and happens once, human-side:
 *
 *   1. download a Glottolog CLDF release (`glottolog/glottolog-cldf`, v5.3 here);
 *   2. `uv run python engine/scripts/prepare_glottolog_release.py --release <cldf> --out
 *      engine/out/glottolog/release` — materialises the immediate-parent column the
 *      release does not ship (see that script);
 *   3. `uv run pinakes_engine run inputs/jobs/glottolog.yml` (from `engine/`, with
 *      `categories/glottolog.yml`'s `source.query` pointed at the prepared release) —
 *      the 107 spec, at substrate scale.
 *
 * This script then reads the **built corpus** (`engine/out/glottolog/corpus/nodes/language.tsv`,
 * gitignored) and emits the two TSVs. Everything downstream — `--add-rows`, the QA gate,
 * CI — replays those committed TSVs and never touches the network.
 *
 * Curation rules:
 *  - **Only Glottolog's own two spine levels land in the lexicons.** `family` rows go to
 *    `families.tsv`, `language` rows to `languages.tsv`. Dialect-level languoids are
 *    ingested into the graph corpus but are NOT appended: the curated spine 119 audits is
 *    languages + families, and `languages.tsv` is not a dialect register.
 *  - **Reconcile first, add only what is genuinely new.** Languages run the glottocode →
 *    ISO 639-3 cascade, families the glottocode → normalised-name cascade (the curated
 *    family rows carry no code) — the same cascades `pinakes_engine.schema.glottolog_reconcile`
 *    runs, so the two reports agree. `matched` rows are never re-added and never overwritten;
 *    `ambiguous` is withheld for triage, never auto-merged (Guiding Principle #8).
 *  - **Foreign keys are resolved through the reconciliation, never emitted raw.** A new
 *    language's `family_id` points at the *lexicon id* of its immediate Glottolog parent —
 *    the parent's existing curated id when the parent matched, its minted glottocode id when
 *    the parent is new, and **blank** when the parent resolved to nothing addressable. No
 *    dangling endpoint is ever written.
 *  - **Ids are deduped across the WHOLE corpus**, not just the target file: the export's
 *    `ambiguousPinakesIds` ratchet keys on the raw `pinakes_id` across every node type.
 *  - **Names are pre-checked against the write-back's own normalisation**, so a candidate the
 *    `--add-rows` step would silently skip as `duplicate-name` is withheld here and counted,
 *    rather than showing up as an unexplained gap between candidates and added rows.
 *  - Every emitted row carries `license=CC-BY-4.0` (verified in
 *    `engine/src/pinakes_engine/schema/cldf_licenses.py`), the languoid's real Glottolog URL,
 *    `retrieved_at`, `confidence` and `sources`. No URL is fabricated — the corpus node's own
 *    `source_url` is carried through.
 *
 * Run:  npx tsx scripts/acquire-glottolog-additions.ts [--corpus <language.tsv>] [--out-dir <dir>]
 */

import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const DEFAULT_CORPUS_NODES = path.join(
  REPO_ROOT,
  "engine",
  "out",
  "glottolog",
  "corpus",
  "nodes",
  "language.tsv",
);
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, "scripts", "data");

/** Glottolog languoid levels. Only these two reach the curated lexicons. */
const FAMILY_LEVEL = "family";
const LANGUAGE_LEVEL = "language";

/**
 * The citation every emitted row carries. Deliberately compact — it repeats on ~12k rows,
 * and the full bibliographic form ("Hammarström, Harald & Forkel, Robert & Haspelmath,
 * Martin & Bank, Sebastian. 2026. Glottolog 5.3. Leipzig: Max Planck Institute for
 * Evolutionary Anthropology.") lives once, with the licence evidence, in
 * `docs/explanation/ATTRIBUTION.md` and `engine/src/pinakes_engine/schema/cldf_licenses.py`.
 */
const GLOTTOLOG_SOURCES = JSON.stringify([
  "Glottolog 5.3 (Hammarström, Forkel, Haspelmath & Bank 2026; glottolog/glottolog-cldf v5.3)",
]);

/** One languoid, reduced to what the lexicons need. */
export interface LanguoidNode {
  readonly glottocode: string;
  readonly name: string;
  readonly iso: string;
  readonly level: string;
  readonly parentCode: string;
  readonly macroarea: string;
  readonly countries: string;
  readonly lat: string;
  readonly lon: string;
  readonly license: string;
  readonly sourceUrl: string;
  readonly retrievedAt: string;
  readonly confidence: string;
}

/** An existing lexicon row, reduced to its reconciliation keys. */
export interface ExistingRow {
  readonly id: string;
  readonly name: string;
  readonly glottocode: string;
  readonly iso: string;
}

/** The existing corpus this run reconciles against. */
export interface ExistingCorpus {
  readonly languages: readonly ExistingRow[];
  readonly families: readonly ExistingRow[];
  /** Every `id` in every node lexicon — ids must be unique corpus-wide, not per file. */
  readonly nodeIds: ReadonlySet<string>;
}

/** How one languoid was classified against the curated lexicon. */
export type Outcome = "matched" | "ambiguous" | "new" | "name-collision";

/** Per-level reconciliation counts, mirroring the engine reconciler's report shape. */
export interface LevelReport {
  readonly incoming: number;
  readonly existing: number;
  readonly matched: number;
  readonly ambiguous: number;
  readonly new: number;
  readonly nameCollisions: number;
  readonly emitted: number;
  readonly idCollisions: number;
  readonly unresolvedParents: number;
}

/** The whole run's record — deterministic, printed and written beside the TSVs. */
export interface AdditionsBuild {
  readonly languages: readonly Record<string, string>[];
  readonly families: readonly Record<string, string>[];
  readonly languageColumns: readonly string[];
  readonly familyColumns: readonly string[];
  readonly report: {
    readonly languoidsIngested: number;
    readonly byLevel: Record<string, number>;
    readonly language: LevelReport;
    readonly family: LevelReport;
    readonly dialectsNotAppended: number;
    readonly licenses: Record<string, number>;
  };
}

// --------------------------------------------------------------------------- readers

/** Strip a Neo4j import header suffix (`csid:ID` → `csid`, `lat:float` → `lat`). */
function stripHeader(cell: string): string {
  if (cell.startsWith(":")) return cell;
  return cell.split(":")[0] ?? cell;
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

/** Read a built `corpus/nodes/language.tsv` as {@link LanguoidNode}s. */
export function readCorpusNodes(content: string): LanguoidNode[] {
  const lines = content.split(/\r?\n/).filter((l) => l !== "");
  if (lines.length === 0) return [];
  const headers = lines[0].split("\t").map(stripHeader);
  const idx = new Map(headers.map((h, i) => [h, i]));
  const at = (cells: string[], name: string): string =>
    (cells[idx.get(name) ?? -1] ?? "").trim();
  const nodes: LanguoidNode[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split("\t");
    const extra = overflowOf(at(cells, "extra"));
    const glottocode = at(cells, "language_code");
    if (glottocode === "") continue;
    nodes.push({
      glottocode,
      name: at(cells, "name"),
      iso: at(cells, "lang"),
      level: (extra["Level"] ?? "").trim().toLowerCase(),
      parentCode: at(cells, "parent_code"),
      macroarea: (extra["Macroarea"] ?? "").trim(),
      countries: (extra["Countries"] ?? "").trim(),
      lat: at(cells, "lat"),
      lon: at(cells, "lon"),
      license: at(cells, "license"),
      sourceUrl: at(cells, "source_url"),
      retrievedAt: at(cells, "retrieved_at"),
      confidence: at(cells, "confidence"),
    });
  }
  return nodes;
}

/** Every lexicon file that maps to a canonical node type (for corpus-wide id dedup). */
function nodeLexiconFiles(): string[] {
  const mapping = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "contracts", "lexicon-mapping.json"), "utf8"),
  ) as { files: { file: string; kind: string }[] };
  return mapping.files.filter((f) => f.kind === "node").map((f) => f.file);
}

function readLexiconRows(abs: string): { headers: string[]; rows: string[][] } {
  if (!fs.existsSync(abs)) return { headers: [], rows: [] };
  const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/).filter((l) => l !== "");
  if (lines.length === 0) return { headers: [], rows: [] };
  return { headers: lines[0].split("\t"), rows: lines.slice(1).map((l) => l.split("\t")) };
}

function toExistingRows(
  abs: string,
  glottocodeColumn: string,
  isoColumn: string,
): ExistingRow[] {
  const { headers, rows } = readLexiconRows(abs);
  const idx = new Map(headers.map((h, i) => [h, i]));
  const at = (cells: string[], name: string): string =>
    (cells[idx.get(name) ?? -1] ?? "").trim();
  return rows
    .map((cells) => ({
      id: at(cells, "id"),
      name: at(cells, "name"),
      glottocode: at(cells, glottocodeColumn).toLowerCase(),
      iso: at(cells, isoColumn).toLowerCase(),
    }))
    .filter((r) => r.name !== "");
}

/** Load the existing curated corpus this run reconciles against. */
export function loadExistingCorpus(lexiconsDir: string = LEXICONS_DIR): ExistingCorpus {
  const nodeIds = new Set<string>();
  for (const file of nodeLexiconFiles()) {
    const { headers, rows } = readLexiconRows(path.join(lexiconsDir, file));
    const i = headers.indexOf("id");
    if (i < 0) continue;
    for (const cells of rows) {
      const id = (cells[i] ?? "").trim();
      if (id !== "") nodeIds.add(id);
    }
  }
  return {
    languages: toExistingRows(path.join(lexiconsDir, "languages.tsv"), "glottocode", "iso639_2"),
    families: toExistingRows(path.join(lexiconsDir, "families.tsv"), "glottocode", ""),
    nodeIds,
  };
}

// --------------------------------------------------------------------------- matching

/**
 * The write-back's own duplicate-name normalisation, transcribed so this script withholds
 * exactly what `buildCultureAdditions` would skip. Keep the two in step — see
 * `normaliseName` in `import-from-engine.ts`.
 */
export function normaliseName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** The family reconciler's name key: case + whitespace folded, punctuation preserved. */
export function normaliseFamilyName(name: string): string {
  return name.toLowerCase().split(/\s+/).filter((p) => p !== "").join(" ");
}

function indexBy(rows: readonly ExistingRow[], key: (r: ExistingRow) => string): Map<string, ExistingRow[]> {
  const out = new Map<string, ExistingRow[]>();
  for (const row of rows) {
    const k = key(row);
    if (k === "") continue;
    const bucket = out.get(k);
    if (bucket) bucket.push(row);
    else out.set(k, [row]);
  }
  return out;
}

/** One languoid's classification plus the lexicon id a foreign key to it must use. */
interface Resolution {
  readonly outcome: Outcome;
  /** The lexicon id this languoid is addressable by, or "" when it is not addressable. */
  readonly lexiconId: string;
  /** Whether a row must be emitted for it. */
  readonly emit: boolean;
}

// --------------------------------------------------------------------------- builder

const LANGUAGE_COLUMNS = [
  "id",
  "name",
  "wikidata_qid",
  "source_url",
  "retrieved_at",
  "confidence",
  "sources",
  "glottocode",
  "iso639_2",
  "family_id",
  "region",
  "countries",
  "latitude",
  "longitude",
  "is_dialect",
  "license",
] as const;

const FAMILY_COLUMNS = [
  "id",
  "name",
  "wikidata_qid",
  "source_url",
  "retrieved_at",
  "confidence",
  "sources",
  "glottocode",
  "parent_id",
  "taxonomic_level",
  "region",
  "license",
] as const;

/**
 * Classify + curate the ingested languoids into appendable rows. Pure over its inputs
 * (no filesystem, no network) so tests drive it with in-memory nodes.
 */
export function buildGlottologAdditions(
  nodes: readonly LanguoidNode[],
  existing: ExistingCorpus,
): AdditionsBuild {
  const byLevel: Record<string, number> = {};
  const licenses: Record<string, number> = {};
  for (const n of nodes) {
    byLevel[n.level] = (byLevel[n.level] ?? 0) + 1;
    licenses[n.license] = (licenses[n.license] ?? 0) + 1;
  }

  const usedIds = new Set(existing.nodeIds);
  const mintId = (glottocode: string): { id: string; collided: boolean } => {
    if (!usedIds.has(glottocode)) return { id: glottocode, collided: false };
    let candidate = `glot-${glottocode}`;
    let n = 2;
    while (usedIds.has(candidate)) candidate = `glot-${glottocode}-${n++}`;
    return { id: candidate, collided: true };
  };

  // --- families first: a language's foreign key resolves through their lexicon ids.
  const famByGlottocode = indexBy(existing.families, (r) => r.glottocode);
  const famByName = indexBy(existing.families, (r) => normaliseFamilyName(r.name));
  const famTakenNames = new Set(existing.families.map((r) => normaliseName(r.name)));
  const familyNodes = nodes.filter((n) => n.level === FAMILY_LEVEL);

  const resolution = new Map<string, Resolution>();
  const familyRows: Record<string, string>[] = [];
  let famMatched = 0;
  let famAmbiguous = 0;
  let famNew = 0;
  let famNameCollisions = 0;
  let famIdCollisions = 0;

  for (const node of familyNodes) {
    const candidates =
      famByGlottocode.get(node.glottocode) ?? famByName.get(normaliseFamilyName(node.name));
    if (candidates && candidates.length === 1) {
      famMatched++;
      resolution.set(node.glottocode, {
        outcome: "matched",
        lexiconId: candidates[0].id,
        emit: false,
      });
      continue;
    }
    if (candidates && candidates.length > 1) {
      famAmbiguous++;
      resolution.set(node.glottocode, { outcome: "ambiguous", lexiconId: "", emit: false });
      continue;
    }
    const nn = normaliseName(node.name);
    if (famTakenNames.has(nn)) {
      famNameCollisions++;
      resolution.set(node.glottocode, { outcome: "name-collision", lexiconId: "", emit: false });
      continue;
    }
    famTakenNames.add(nn);
    famNew++;
    const minted = mintId(node.glottocode);
    if (minted.collided) famIdCollisions++;
    usedIds.add(minted.id);
    resolution.set(node.glottocode, { outcome: "new", lexiconId: minted.id, emit: true });
    familyRows.push({ ...emptyRow(FAMILY_COLUMNS), ...familyCells(node, minted.id) });
  }

  // Parent links, now that every family has a lexicon id (second pass — a parent may sort
  // after its child).
  let famUnresolvedParents = 0;
  for (const [i, node] of familyNodes.filter((n) => resolution.get(n.glottocode)?.emit).entries()) {
    const parent = node.parentCode === "" ? undefined : resolution.get(node.parentCode);
    const row = familyRows[i];
    if (node.parentCode !== "" && (parent === undefined || parent.lexiconId === "")) {
      famUnresolvedParents++;
    }
    row["parent_id"] = parent?.lexiconId ?? "";
    row["taxonomic_level"] = node.parentCode === "" ? "Family" : "Subfamily";
  }

  // --- languages.
  const langByGlottocode = indexBy(existing.languages, (r) => r.glottocode);
  const langByIso = indexBy(existing.languages, (r) => r.iso);
  const langTakenNames = new Set(existing.languages.map((r) => normaliseName(r.name)));
  const languageNodes = nodes.filter((n) => n.level === LANGUAGE_LEVEL);

  const languageRows: Record<string, string>[] = [];
  let langMatched = 0;
  let langAmbiguous = 0;
  let langNew = 0;
  let langNameCollisions = 0;
  let langIdCollisions = 0;
  let langUnresolvedParents = 0;

  for (const node of languageNodes) {
    const candidates =
      langByGlottocode.get(node.glottocode) ?? (node.iso === "" ? undefined : langByIso.get(node.iso));
    if (candidates && candidates.length === 1) {
      langMatched++;
      continue;
    }
    if (candidates && candidates.length > 1) {
      langAmbiguous++;
      continue;
    }
    const nn = normaliseName(node.name);
    if (langTakenNames.has(nn)) {
      langNameCollisions++;
      continue;
    }
    langTakenNames.add(nn);
    langNew++;
    const minted = mintId(node.glottocode);
    if (minted.collided) langIdCollisions++;
    usedIds.add(minted.id);
    const parent = node.parentCode === "" ? undefined : resolution.get(node.parentCode);
    if (node.parentCode !== "" && (parent === undefined || parent.lexiconId === "")) {
      langUnresolvedParents++;
    }
    languageRows.push({
      ...emptyRow(LANGUAGE_COLUMNS),
      ...languageCells(node, minted.id),
      family_id: parent?.lexiconId ?? "",
    });
  }

  return {
    languages: languageRows,
    families: familyRows,
    languageColumns: [...LANGUAGE_COLUMNS],
    familyColumns: [...FAMILY_COLUMNS],
    report: {
      languoidsIngested: nodes.length,
      byLevel,
      language: {
        incoming: languageNodes.length,
        existing: existing.languages.length,
        matched: langMatched,
        ambiguous: langAmbiguous,
        new: langNew,
        nameCollisions: langNameCollisions,
        emitted: languageRows.length,
        idCollisions: langIdCollisions,
        unresolvedParents: langUnresolvedParents,
      },
      family: {
        incoming: familyNodes.length,
        existing: existing.families.length,
        matched: famMatched,
        ambiguous: famAmbiguous,
        new: famNew,
        nameCollisions: famNameCollisions,
        emitted: familyRows.length,
        idCollisions: famIdCollisions,
        unresolvedParents: famUnresolvedParents,
      },
      dialectsNotAppended: nodes.filter(
        (n) => n.level !== FAMILY_LEVEL && n.level !== LANGUAGE_LEVEL,
      ).length,
      licenses,
    },
  };
}

function emptyRow(columns: readonly string[]): Record<string, string> {
  return Object.fromEntries(columns.map((c) => [c, ""]));
}

function languageCells(node: LanguoidNode, id: string): Record<string, string> {
  return {
    id,
    name: node.name,
    wikidata_qid: "",
    source_url: node.sourceUrl,
    retrieved_at: node.retrievedAt,
    confidence: node.confidence,
    sources: GLOTTOLOG_SOURCES,
    glottocode: node.glottocode,
    iso639_2: node.iso,
    region: node.macroarea,
    countries: node.countries.split(/[,\s]+/).filter((c) => c !== "").join(";"),
    latitude: node.lat,
    longitude: node.lon,
    is_dialect: "false",
    license: node.license,
  };
}

function familyCells(node: LanguoidNode, id: string): Record<string, string> {
  return {
    id,
    name: node.name,
    wikidata_qid: "",
    source_url: node.sourceUrl,
    retrieved_at: node.retrievedAt,
    confidence: node.confidence,
    sources: GLOTTOLOG_SOURCES,
    glottocode: node.glottocode,
    region: node.macroarea,
    license: node.license,
  };
}

// --------------------------------------------------------------------------- fs side

function serialise(columns: readonly string[], rows: readonly Record<string, string>[]): string {
  const cell = (v: string): string => v.replace(/[\t\r\n]+/g, " ").trim();
  const out = [columns.join("\t")];
  for (const row of rows) out.push(columns.map((c) => cell(row[c] ?? "")).join("\t"));
  return out.join("\n") + "\n";
}

/** Build from the live corpus + lexicons and write both committed TSVs. */
export function runAcquire(
  corpusNodes: string = DEFAULT_CORPUS_NODES,
  outDir: string = DEFAULT_OUT_DIR,
  lexiconsDir: string = LEXICONS_DIR,
): AdditionsBuild {
  if (!fs.existsSync(corpusNodes)) {
    throw new Error(
      `corpus nodes not found at ${corpusNodes}\n` +
        "build them first: prepare the release, then `uv run pinakes_engine run inputs/jobs/glottolog.yml` from engine/.",
    );
  }
  const built = buildGlottologAdditions(
    readCorpusNodes(fs.readFileSync(corpusNodes, "utf8")),
    loadExistingCorpus(lexiconsDir),
  );
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "glottolog-languages-additions.tsv"),
    serialise(built.languageColumns, built.languages),
    "utf8",
  );
  fs.writeFileSync(
    path.join(outDir, "glottolog-families-additions.tsv"),
    serialise(built.familyColumns, built.families),
    "utf8",
  );
  return built;
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))
) {
  const argv = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const built = runAcquire(flag("corpus") ?? DEFAULT_CORPUS_NODES, flag("out-dir") ?? DEFAULT_OUT_DIR);
  console.log(JSON.stringify(built.report, null, 2));
  console.log(
    `wrote ${built.languages.length} language + ${built.families.length} family addition rows`,
  );
}
