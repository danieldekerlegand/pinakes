import fs from "node:fs";
import path from "node:path";
import { mintCsid } from "./export-for-engine.ts";

export interface StoreStatement {
  readonly property: string;
  readonly value: string;
  readonly references: readonly (readonly [string, string])[];
  readonly rank: "preferred" | "normal" | "deprecated";
  readonly qualifiers?: readonly (readonly [string, string])[];
}

export interface StoreEntity {
  readonly csid: string;
  readonly nodeType: string;
  readonly lexicon: string;
  readonly columns: Readonly<Record<string, string>>;
  readonly statements: readonly StoreStatement[];
}

export interface StoreSnapshot {
  readonly version: 1;
  readonly entities: readonly StoreEntity[];
}

export interface RollbackExport {
  readonly files: ReadonlyMap<string, string>;
  readonly lostStatementFields: readonly string[];
}

function cell(value: string | undefined): string {
  return (value ?? "").replace(/[\t\r\n]/g, " ").trim();
}

function parseLine(line: string): string[] {
  return line.split("\t").map((value) => value.trim());
}

export function storeSnapshot(entities: readonly StoreEntity[]): StoreSnapshot {
  return {
    version: 1,
    entities: [...entities].sort((a, b) => a.csid.localeCompare(b.csid)),
  };
}

export function readStoreSnapshot(filePath: string): StoreSnapshot {
  const snapshot = JSON.parse(fs.readFileSync(filePath, "utf8")) as StoreSnapshot;
  if (snapshot.version !== 1 || !Array.isArray(snapshot.entities)) {
    throw new Error("wikibase-rollback: unsupported store snapshot");
  }
  return snapshot;
}

/** Project store claims back to the legacy row shape; statements remain store-only. */
export function exportStoreToTsv(snapshot: StoreSnapshot): RollbackExport {
  const grouped = new Map<string, StoreEntity[]>();
  for (const entity of snapshot.entities) {
    const rows = grouped.get(entity.lexicon) ?? [];
    rows.push(entity);
    grouped.set(entity.lexicon, rows);
  }

  const files = new Map<string, string>();
  for (const [lexicon, entities] of [...grouped.entries()].sort()) {
    const headers = [...new Set(entities.flatMap((entity) => Object.keys(entity.columns)))].sort();
    const ordered = [...entities].sort((a, b) => a.csid.localeCompare(b.csid));
    const lines = [headers.join("\t")];
    for (const entity of ordered) {
      lines.push(headers.map((header) => cell(entity.columns[header])).join("\t"));
    }
    files.set(lexicon, `${lines.join("\n")}\n`);
  }

  return {
    files,
    lostStatementFields: ["statement references", "statement qualifiers", "statement ranks"],
  };
}

export function importTsvToStore(
  files: ReadonlyMap<string, string>,
  nodeTypes: Readonly<Record<string, string>>,
): StoreSnapshot {
  const entities: StoreEntity[] = [];
  for (const [lexicon, text] of [...files.entries()].sort()) {
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
    if (lines.length < 2) continue;
    const headers = parseLine(lines[0]);
    const nodeType = nodeTypes[lexicon];
    if (nodeType === undefined) throw new Error(`wikibase-rollback: no node type for ${lexicon}`);
    for (const line of lines.slice(1)) {
      const values = parseLine(line);
      const columns = Object.fromEntries(headers.map((header, i) => [header, cell(values[i])]));
      const pinakesId = columns.pinakes_id ?? columns.id;
      if (pinakesId === undefined || pinakesId === "") {
        throw new Error(`wikibase-rollback: ${lexicon} row has no pinakes_id or id`);
      }
      const qid = columns.wikidata_qid ?? "";
      const csid = mintCsid(nodeType, pinakesId, qid);
      entities.push({ csid, nodeType, lexicon, columns, statements: [] });
    }
  }
  return storeSnapshot(entities);
}

export function writeRollbackExport(result: RollbackExport, outDir: string): void {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [lexicon, content] of result.files) {
    fs.writeFileSync(path.join(outDir, lexicon), content, "utf8");
  }
  fs.writeFileSync(
    path.join(outDir, "rollback-report.json"),
    `${JSON.stringify({ files: [...result.files.keys()].sort(), lostStatementFields: result.lostStatementFields }, null, 2)}\n`,
    "utf8",
  );
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const [storePath, outDir] = process.argv.slice(2);
  if (storePath === undefined || outDir === undefined) {
    throw new Error("usage: tsx scripts/wikibase-rollback.ts <store-snapshot.json> <tsv-output-dir>");
  }
  writeRollbackExport(exportStoreToTsv(readStoreSnapshot(storePath)), outDir);
}
