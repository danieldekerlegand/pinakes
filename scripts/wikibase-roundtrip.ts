/**
 * The csid ↔ Wikibase entity round-trip harness (chief/121 US-2).
 *
 * The one thing this migration may not break is identity. The `cs:` id-space is SHARED
 * DATA — with lugh, with the Insimul bridge, with the atlas client — and changing it is a
 * corpus migration, not a refactor (CLAUDE.md). Wikibase mints its own `Q<n>` and refuses
 * an imposed one, so the csid cannot BE the entity id; it is a statement, and resolution
 * is a query (`contracts/wikibase-mapping.json` → `identity`). That design is only worth
 * anything if `csid -> entity -> csid` is provably the identity function over the real
 * corpus, including the 16886 alias-minted rows a QID-keyed migration would silently lose.
 *
 * This module is pure — no Wikibase, no network. It models exactly the two things the
 * store does that can break identity:
 *
 *  1. **minting.** A csid the entity map has never seen gets a fresh `Q<n>`; a csid it has
 *     seen resolves to the recorded item and mints nothing. Stability is a property of the
 *     import path, not of Wikibase — the store would happily create a second item for the
 *     same csid, which is the failure this map exists to prevent.
 *  2. **resolution.** `csid -> entity` is total and single-valued. `QID -> entity` is not:
 *     a QID anchors at most one entity PER NODE TYPE (`cs:<type>:<QID>`), and 14 corpus
 *     QIDs are carried by rows of two types, so an unconstrained QID lookup is ambiguous
 *     for them. {@link entityForQid} returns the ambiguity rather than guessing.
 *
 * It also carries the licence half of US-2: the statements a row projects, the effective
 * redistribution tier of each (least-restrictive-reference wins), and the committed
 * SPARQL fixtures in `contracts/wikibase-queries/` that select the two partitions on a
 * live instance. The fixtures are templates — a deployment mints its own `P<n>`/`Q<n>` —
 * so {@link renderWikibaseQuery} substitutes an id map produced by chief/121 US-3's
 * bootstrap, and {@link queryClassPlaceholders} lets a test check the query text and the
 * contract's partition table still agree.
 */
import fs from "node:fs";
import path from "node:path";
import { nodeFiles, lexiconMappingByFile } from "@contracts/lexicon-mapping";
import { nodeTypeByName } from "@contracts/canonical-schema";
import {
  WIKIBASE_MAPPING,
  effectiveLicenceTier,
  licencePartitionFor,
} from "@contracts/wikibase-mapping";
import { mintCsid } from "./export-for-engine.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");

/** Where the committed SPARQL fixtures live. */
export const QUERIES_DIR = path.join(REPO_ROOT, "contracts", "wikibase-queries");

/** Read a cell, trimming whitespace; out-of-range indices yield `""`. */
function cell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return (row[idx] ?? "").trim();
}

/** Parse a TSV file into `{ headers, rows }`; missing files yield empties. */
function readTsv(filePath: string): { headers: string[]; rows: string[][] } {
  if (!fs.existsSync(filePath)) return { headers: [], rows: [] };
  const lines = fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
  if (lines.length === 0) return { headers: [], rows: [] };
  return {
    headers: lines[0].split("\t").map((h) => h.trim()),
    rows: lines.slice(1).map((line) => line.split("\t")),
  };
}

/** Column index (in `headers`) for the lexicon column mapped to canonical `target`. */
function targetColIndex(file: string, headers: string[], target: string): number {
  const mapping = lexiconMappingByFile(file);
  if (mapping === undefined) return -1;
  const col = mapping.columns.find((c) => c.target === target);
  return col ? headers.indexOf(col.column) : -1;
}

/** One canonical node row, reduced to what identity and licensing need. */
export interface CorpusIdentityRow {
  readonly csid: string;
  readonly nodeType: string;
  readonly pinakesId: string;
  /** `Q<n>`, or `""` for an alias-minted row. */
  readonly wikidataQid: string;
  /** The stored SPDX id, verbatim (the literal `unknown` placeholder included). */
  readonly license: string;
  readonly lexicon: string;
}

/** Which of the three `idScheme` minting paths produced a row's csid. */
export type CsidMintingPath = "qid-anchored" | "alias-anchored" | "name-anchored";

/** The path {@link mintCsid} took for this row. */
export function mintingPathFor(row: CorpusIdentityRow): CsidMintingPath {
  return row.wikidataQid === "" ? "alias-anchored" : "qid-anchored";
}

/**
 * Every canonical node row in `lexiconsDir`, with its csid minted by the SAME
 * {@link mintCsid} the canonical export uses — re-implementing it here would prove the
 * round trip of a second id-space rather than of the corpus's.
 */
export function loadNodeIdentityRows(
  lexiconsDir: string = LEXICONS_DIR,
): CorpusIdentityRow[] {
  const rows: CorpusIdentityRow[] = [];
  for (const { file, node } of nodeFiles()) {
    if (nodeTypeByName(node) === undefined) continue;
    const { headers, rows: lines } = readTsv(path.join(lexiconsDir, file));
    if (headers.length === 0) continue;
    const idIdx = targetColIndex(file, headers, "pinakes_id");
    const qidIdx = targetColIndex(file, headers, "wikidata_qid");
    const licenseIdx = targetColIndex(file, headers, "license");
    for (const line of lines) {
      const pinakesId = cell(line, idIdx);
      if (pinakesId === "") continue;
      const rawQid = cell(line, qidIdx);
      rows.push({
        csid: mintCsid(node, pinakesId, rawQid),
        nodeType: node,
        pinakesId,
        wikidataQid: /^Q\d+$/.test(rawQid.toUpperCase()) ? rawQid.toUpperCase() : "",
        license: cell(line, licenseIdx),
        lexicon: file,
      });
    }
  }
  return rows;
}

/** One Wikibase item, as the import path knows it. */
export interface WikibaseEntity {
  /** The minted handle. Deployment-local: never a downstream key. */
  readonly entityId: string;
  readonly csid: string;
  readonly nodeType: string;
  /** `""` when the row is alias-minted and carries no `wikidata-qid` statement. */
  readonly wikidataQid: string;
}

/** The csid → entity map, plus the reverse and QID indexes resolution needs. */
export interface EntityIndex {
  readonly entities: ReadonlyMap<string, WikibaseEntity>;
  /** csid → entity id. The persisted artifact (`build/wikibase-us2/entity-map.json`). */
  readonly byCsid: ReadonlyMap<string, string>;
  /** entity id → csid. Reconstructible from the store's `csid` statements. */
  readonly byEntity: ReadonlyMap<string, string>;
  /** QID → every entity carrying it. More than one means more than one node type. */
  readonly byQid: ReadonlyMap<string, readonly string[]>;
  /** Entity ids minted by THIS build (empty on an idempotent re-run). */
  readonly minted: readonly string[];
}

/** The next free `Q<n>`, given the ids an existing map already spent. */
function nextItemNumber(existing: Iterable<string>): number {
  let highest = 0;
  for (const id of existing) {
    const match = /^Q(\d+)$/.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

/**
 * Build the entity index for `rows`, reusing every csid → `Q<n>` binding `existing`
 * already records and minting only for csids it has never seen.
 *
 * A real Wikibase mints in creation order; this mints in csid order so a fresh build is
 * deterministic and diffable. Neither is a stable key — `knownLimitations.entity-id-not-csid`
 * — which is exactly why the reverse index is built from the csid statement rather than
 * from an assumption about the numbering.
 *
 * A duplicate csid is not a second entity: the second row is the same identity arriving
 * twice (two lexicon rows reconciled to one QID), so it folds onto the first item.
 */
export function buildEntityIndex(
  rows: readonly CorpusIdentityRow[],
  existing: Readonly<Record<string, string>> = {},
): EntityIndex {
  const entities = new Map<string, WikibaseEntity>();
  const byCsid = new Map<string, string>(Object.entries(existing));
  const byEntity = new Map<string, string>();
  const byQid = new Map<string, string[]>();
  const minted: string[] = [];
  let next = nextItemNumber(byCsid.values());

  for (const row of [...rows].sort((a, b) => (a.csid < b.csid ? -1 : a.csid > b.csid ? 1 : 0))) {
    let entityId = byCsid.get(row.csid);
    if (entityId === undefined) {
      entityId = `Q${next}`;
      next += 1;
      byCsid.set(row.csid, entityId);
      minted.push(entityId);
    }
    if (entities.has(entityId)) continue;
    entities.set(entityId, {
      entityId,
      csid: row.csid,
      nodeType: row.nodeType,
      wikidataQid: row.wikidataQid,
    });
    byEntity.set(entityId, row.csid);
    if (row.wikidataQid !== "") {
      const carriers = byQid.get(row.wikidataQid) ?? [];
      carriers.push(entityId);
      byQid.set(row.wikidataQid, carriers);
    }
  }

  return { entities, byCsid, byEntity, byQid, minted };
}

/** The persistable form of the index — the `csid -> Q<n>` map the loader writes. */
export function entityMap(index: EntityIndex): Record<string, string> {
  return Object.fromEntries([...index.byCsid.entries()].sort());
}

/** `csid -> entity`: total and single-valued over the admitted corpus. */
export function entityForCsid(index: EntityIndex, csid: string): string | undefined {
  return index.byCsid.get(csid);
}

/** `entity -> csid`: the reverse of the `csid` statement. */
export function csidForEntity(index: EntityIndex, entityId: string): string | undefined {
  return index.byEntity.get(entityId);
}

/**
 * `QID -> entity`, optionally constrained by node type.
 *
 * Unconstrained, this can be ambiguous: `cs:archaeological-culture:Q478805` and
 * `cs:culture:Q478805` are two entities anchored to one Wikidata item, which is not
 * corruption — an archaeological culture and the living culture named for it are two
 * canonical entities that reconcile to the same QID. The ambiguity is reported, never
 * resolved by picking one.
 */
export function entityForQid(
  index: EntityIndex,
  qid: string,
  nodeType?: string,
): { readonly entityId?: string; readonly candidates: readonly string[] } {
  let candidates = index.byQid.get(qid) ?? [];
  if (nodeType !== undefined) {
    candidates = candidates.filter(
      (id) => index.entities.get(id)?.nodeType === nodeType,
    );
  }
  return {
    entityId: candidates.length === 1 ? candidates[0] : undefined,
    candidates,
  };
}

/** What a round trip over the corpus found. */
export interface RoundTripReport {
  readonly rows: number;
  readonly entities: number;
  /** csids that survived `csid -> entity -> csid` unchanged. */
  readonly roundTripped: number;
  readonly qidAnchored: number;
  readonly aliasMinted: number;
  /** QID-anchored csids where both keys reached the one entity. */
  readonly bothKeysAgree: number;
  /** QIDs carried by entities of more than one node type. */
  readonly ambiguousQids: readonly string[];
  /** Every way the round trip failed. Empty is the only acceptable value. */
  readonly failures: readonly string[];
}

/**
 * Run `csid -> entity -> csid` over every row and check the QID anchor besides.
 *
 * Failures are collected rather than thrown so one report names every broken row, which
 * is what a migration needs — a proof that stops at the first counterexample tells you
 * nothing about the size of the problem.
 */
export function roundTripIdentity(
  rows: readonly CorpusIdentityRow[],
  index: EntityIndex = buildEntityIndex(rows),
): RoundTripReport {
  const failures: string[] = [];
  let roundTripped = 0;
  let qidAnchored = 0;
  let aliasMinted = 0;
  let bothKeysAgree = 0;

  for (const row of rows) {
    const entityId = entityForCsid(index, row.csid);
    if (entityId === undefined) {
      failures.push(`${row.csid}: no entity (${row.lexicon})`);
      continue;
    }
    const back = csidForEntity(index, entityId);
    if (back !== row.csid) {
      failures.push(`${row.csid}: round-tripped to ${back ?? "nothing"} via ${entityId}`);
      continue;
    }
    roundTripped += 1;

    if (row.wikidataQid === "") {
      aliasMinted += 1;
      // An alias-minted row must NOT be reachable by a QID it does not carry.
      if (row.csid !== `cs:${row.nodeType}:${row.pinakesId}`) {
        failures.push(`${row.csid}: alias-minted csid does not match its pinakes id`);
      }
      continue;
    }
    qidAnchored += 1;
    // A known QID *is* the identity, so it must also be the csid's local part.
    if (row.csid !== `cs:${row.nodeType}:${row.wikidataQid}`) {
      failures.push(`${row.csid}: QID-anchored csid does not carry ${row.wikidataQid}`);
      continue;
    }
    const byQid = entityForQid(index, row.wikidataQid, row.nodeType);
    if (byQid.entityId !== entityId) {
      failures.push(
        `${row.csid}: QID ${row.wikidataQid} reached ${byQid.candidates.join(", ") || "nothing"}, not ${entityId}`,
      );
      continue;
    }
    bothKeysAgree += 1;
  }

  const ambiguousQids = [...index.byQid.entries()]
    .filter(([, carriers]) => carriers.length > 1)
    .map(([qid]) => qid)
    .sort();

  return {
    rows: rows.length,
    entities: index.entities.size,
    roundTripped,
    qidAnchored,
    aliasMinted,
    bothKeysAgree,
    ambiguousQids,
    failures,
  };
}

/** A statement, reduced to the licence question: which tiers warrant it. */
export interface HarnessStatement {
  readonly id: string;
  readonly subject: string;
  readonly property: string;
  /** One tier per reference block. Empty is refused at import, never admitted. */
  readonly referenceTiers: readonly string[];
}

/** SPDX id → the 117 stored tier, mirroring `license_gate.admission_for`. */
export function licenceTierForSpdx(spdx: string): string {
  const id = spdx.trim().toUpperCase();
  if (id === "") return "unstamped";
  if (/^(CC0|CC-PDDC|LICENSEREF-PUBLICDOMAIN)/.test(id)) return "core";
  if (/(^|-)NC(-|$)/.test(id)) return "non-commercial";
  if (/(^|-)SA(-|$)/.test(id)) return "share-alike";
  if (/^CC-BY/.test(id)) return "core";
  return "unknown";
}

/**
 * The statements one corpus row projects, in the shape the licence queries select on:
 * the anchor `instance of` claim plus the identity statements, which share the anchor's
 * reference block (`identity.resolution.referenceRule`) rather than standing unsourced.
 */
export function statementsForRow(row: CorpusIdentityRow): HarnessStatement[] {
  const tiers = [licenceTierForSpdx(row.license)];
  const statements: HarnessStatement[] = [
    {
      id: `${row.csid}#anchor`,
      subject: row.csid,
      property: WIKIBASE_MAPPING.anchorStatement.property,
      referenceTiers: tiers,
    },
    {
      id: `${row.csid}#csid`,
      subject: row.csid,
      property: WIKIBASE_MAPPING.identity.csidProperty,
      referenceTiers: tiers,
    },
  ];
  if (row.wikidataQid !== "") {
    statements.push({
      id: `${row.csid}#qid`,
      subject: row.csid,
      property: WIKIBASE_MAPPING.identity.qidAnchorProperty,
      referenceTiers: tiers,
    });
  }
  return statements;
}

/**
 * Partition statements the way the two committed queries do: by the EFFECTIVE tier, the
 * least restrictive among a statement's reference blocks. A statement rescued by a freer
 * second source is redistributable — the restricted reference block is dropped, not the
 * claim (`licenceModel.statementTierRule`).
 *
 * A statement with no reference block has no partition at all; the provenance model
 * refuses it at import rather than admitting it as unsourced-but-equal, so it is reported
 * under `unreferenced` rather than silently counted as permissive.
 */
export function partitionStatements(
  statements: readonly HarnessStatement[],
): Record<string, HarnessStatement[]> & { unreferenced: HarnessStatement[] } {
  const partitions: Record<string, HarnessStatement[]> = {};
  for (const name of Object.keys(WIKIBASE_MAPPING.licenceModel.partitions)) {
    partitions[name] = [];
  }
  const unreferenced: HarnessStatement[] = [];
  for (const statement of statements) {
    const tier = effectiveLicenceTier(statement.referenceTiers);
    if (tier === undefined) {
      unreferenced.push(statement);
      continue;
    }
    const partition = licencePartitionFor(tier);
    if (partition === undefined) {
      throw new Error(`wikibase-roundtrip: licence tier ${tier} is in no partition`);
    }
    partitions[partition].push(statement);
  }
  return { ...partitions, unreferenced };
}

/** The `PREFIX` block the fixtures expand `{{PREFIXES}}` into, rooted on `concept`. */
export function sparqlPrefixes(concept: string): string {
  const base = concept.replace(/\/+$/, "");
  return [
    `PREFIX wd: <${base}/entity/>`,
    `PREFIX wdt: <${base}/prop/direct/>`,
    `PREFIX p: <${base}/prop/>`,
    `PREFIX ps: <${base}/prop/statement/>`,
    `PREFIX pq: <${base}/prop/qualifier/>`,
    `PREFIX pr: <${base}/prop/reference/>`,
    "PREFIX wikibase: <http://wikiba.se/ontology#>",
    "PREFIX prov: <http://www.w3.org/ns/prov#>",
    "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>",
  ].join("\n");
}

/** The per-deployment ids a query template is rendered against. */
export interface WikibaseIdMap {
  readonly concept: string;
  /** Registry property key → the `P<n>` this deployment minted. */
  readonly properties: Readonly<Record<string, string>>;
  /** `<group>:<key>` → the `Q<n>` this deployment minted for that class item. */
  readonly items: Readonly<Record<string, string>>;
  /** Caller-supplied bindings for `{{V:…}}` (a csid, a QID, a class id). */
  readonly bindings?: Readonly<Record<string, string>>;
}

/** Read a committed query template by file name (`permissive-core-statements.rq`). */
export function loadWikibaseQuery(name: string): string {
  return fs.readFileSync(path.join(QUERIES_DIR, name), "utf8");
}

/**
 * Substitute a template's `{{PREFIXES}}`, `{{P:…}}`, `{{Q:…}}` and `{{V:…}}` placeholders.
 * Throws on one that does not resolve: a renamed property must break the query loudly
 * here rather than quietly return an empty result set on the live instance.
 */
export function renderWikibaseQuery(template: string, ids: WikibaseIdMap): string {
  return template.replace(
    /\{\{(PREFIXES|[PQV]:[^}]+)\}\}/g,
    (_match, token: string) => {
      if (token === "PREFIXES") return sparqlPrefixes(ids.concept);
      const kind = token.slice(0, 1);
      const key = token.slice(2);
      const table =
        kind === "P" ? ids.properties : kind === "Q" ? ids.items : (ids.bindings ?? {});
      const value = table[key];
      if (value === undefined) {
        throw new Error(`wikibase-roundtrip: no ${kind} id for ${key}`);
      }
      return value;
    },
  );
}

/**
 * The `{{Q:<group>:<key>}}` class placeholders in a template, split by whether they sit
 * inside a `FILTER NOT EXISTS { … }` block. `selected` is what the query returns;
 * `excluded` is what it deliberately withholds — the distinction a test needs to check
 * the query and `licenceModel.partitions` still say the same thing.
 */
export function queryClassPlaceholders(template: string): {
  readonly selected: string[];
  readonly excluded: string[];
} {
  const classesIn = (text: string): string[] => [
    ...new Set(
      [...text.matchAll(/\{\{Q:([^}]+)\}\}/g)].map((match) => match[1]),
    ),
  ];
  let excludedText = "";
  let rest = template;
  const marker = "FILTER NOT EXISTS {";
  for (let start = rest.indexOf(marker); start >= 0; start = rest.indexOf(marker)) {
    let depth = 0;
    let end = start + marker.length - 1;
    for (let i = start + marker.length - 1; i < rest.length; i += 1) {
      if (rest[i] === "{") depth += 1;
      if (rest[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    excludedText += rest.slice(start, end + 1);
    rest = rest.slice(0, start) + rest.slice(end + 1);
  }
  const excluded = classesIn(excludedText);
  return {
    selected: classesIn(rest).filter((key) => !excluded.includes(key)),
    excluded,
  };
}

// Run-as-CLI guard: print the round trip over the live corpus.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))
) {
  const rows = loadNodeIdentityRows();
  const report = roundTripIdentity(rows);
  const partitions = partitionStatements(rows.flatMap(statementsForRow));
  console.log(
    `wikibase-roundtrip: ${report.roundTripped}/${report.rows} csids round-tripped ` +
      `(${report.qidAnchored} QID-anchored, ${report.aliasMinted} alias-minted), ` +
      `${report.failures.length} failures`,
  );
  for (const [name, statements] of Object.entries(partitions)) {
    console.log(`  ${name}: ${statements.length} statements`);
  }
  if (report.failures.length > 0) {
    for (const failure of report.failures.slice(0, 20)) console.error(`  ${failure}`);
    process.exitCode = 1;
  }
}
