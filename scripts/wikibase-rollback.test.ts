import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildExport } from "./export-for-engine.ts";
import {
  exportStoreToTsv,
  importTsvToStore,
  storeSnapshot,
  type StoreEntity,
} from "./wikibase-rollback.ts";

const FIXTURE: StoreEntity[] = [
  {
    csid: "cs:language:Q42",
    nodeType: "language",
    lexicon: "languages.tsv",
    columns: {
      id: "english",
      wikidata_qid: "Q42",
      name: "English",
      source: "wikidata",
      source_url: "https://www.wikidata.org/entity/Q42",
      retrieved_at: "2026-08-18",
      confidence: "0.9",
      license: "CC0-1.0",
    },
    statements: [
      {
        property: "instance-of",
        value: "Q34770",
        references: [["source", "wikidata"]],
        qualifiers: [["valid-at", "2026"]],
        rank: "preferred",
      },
    ],
  },
  {
    csid: "cs:language:proto-germanic",
    nodeType: "language",
    lexicon: "languages.tsv",
    columns: {
      id: "proto-germanic",
      wikidata_qid: "",
      name: "Proto-Germanic",
      source: "glottolog",
      source_url: "https://glottolog.org/resource/languoid/id/indo1319",
      retrieved_at: "2026-08-18",
      confidence: "0.7",
      license: "CC-BY-4.0",
    },
    statements: [
      {
        property: "instance-of",
        value: "Q25295",
        references: [["source", "glottolog"]],
        rank: "normal",
      },
    ],
  },
];

describe("Wikibase rollback TSV projection", () => {
  it("round-trips identity, provenance, and licence while reporting store-only loss", () => {
    const original = storeSnapshot(FIXTURE);
    const projection = exportStoreToTsv(original);
    const restored = importTsvToStore(projection.files, { "languages.tsv": "language" });

    expect(restored.entities.map(({ csid }) => csid)).toEqual(
      original.entities.map(({ csid }) => csid),
    );
    for (const entity of restored.entities) {
      const source = original.entities.find((candidate) => candidate.csid === entity.csid)!;
      expect(entity.columns.source).toBe(source.columns.source);
      expect(entity.columns.source_url).toBe(source.columns.source_url);
      expect(entity.columns.retrieved_at).toBe(source.columns.retrieved_at);
      expect(entity.columns.license).toBe(source.columns.license);
    }
    expect(projection.lostStatementFields).toEqual([
      "statement references",
      "statement qualifiers",
      "statement ranks",
    ]);
  });

  it("is deterministic and keeps alias-minted csids stable", () => {
    const projection = exportStoreToTsv(storeSnapshot(FIXTURE));
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "wikibase-rollback-"));
    try {
      for (const [name, content] of projection.files) fs.writeFileSync(path.join(legacyDir, name), content);
      const rebuilt = buildExport(legacyDir);
      expect(rebuilt.nodeGroups.get("language")).toHaveLength(2);
    } finally {
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
    expect(exportStoreToTsv(storeSnapshot([...FIXTURE].reverse())).files).toEqual(projection.files);
    const restored = importTsvToStore(projection.files, { "languages.tsv": "language" });
    expect(restored.entities.find((entity) => entity.columns.id === "proto-germanic")?.csid).toBe(
      "cs:language:proto-germanic",
    );
  });
});
