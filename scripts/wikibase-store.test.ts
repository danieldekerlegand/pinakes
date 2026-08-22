import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildExport } from "./export-for-engine.ts";
import { assertStoreExportUnchanged, writeStoreExport } from "./wikibase-store.ts";
import { storeSnapshot, type StoreEntity } from "./wikibase-rollback.ts";

const FIXTURE: StoreEntity = {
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
  statements: [{
    property: "instance-of",
    value: "Q34770",
    references: [["source", "wikidata"]],
    rank: "preferred",
  }],
};

describe("Wikibase store TSV projection", () => {
  it("exports a deterministic corpus and verifies it before consumption", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wikibase-store-"));
    try {
      const snapshot = storeSnapshot([FIXTURE]);
      const first = writeStoreExport(snapshot, dir);
      const firstBytes = fs.readFileSync(path.join(dir, "languages.tsv"), "utf8");
      expect(first.files["languages.tsv"]).toMatch(/^[a-f0-9]{64}$/);
      expect(assertStoreExportUnchanged(dir)).toEqual(first);
      writeStoreExport(storeSnapshot([FIXTURE]), dir);
      expect(fs.readFileSync(path.join(dir, "languages.tsv"), "utf8")).toBe(firstBytes);
      expect(buildExport(dir).nodeGroups.get("language")).toHaveLength(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects a hand edit instead of absorbing it as a store write", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wikibase-store-"));
    try {
      writeStoreExport(storeSnapshot([FIXTURE]), dir);
      fs.appendFileSync(path.join(dir, "languages.tsv"), "\n");
      expect(() => assertStoreExportUnchanged(dir)).toThrow(/generated TSV was edited/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
