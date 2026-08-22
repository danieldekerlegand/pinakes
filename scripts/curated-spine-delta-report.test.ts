import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  LANGUOID_INDEX,
  SPINE_FIELD_AUTHORITY,
  STRUCTURAL_DEFAULTS,
  buildReport,
  matchRow,
  normaliseFamilyName,
  publishedValue,
  readLanguoidIndex,
  renderMarkdown,
  renderSchemaAuthoritySection,
  retainedCells,
  type ColumnAuthority,
  type LanguoidIndexEntry,
  type MatchTier,
} from "./curated-spine-delta-report";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const COMMITTED_MD = path.join(REPO_ROOT, "docs", "explanation", "curated-spine-delta-report.md");
const COMMITTED_JSON = path.join(REPO_ROOT, "docs", "reference", "curated-spine-delta-report.json");
const CANONICAL_SCHEMA = path.join(REPO_ROOT, "docs", "reference", "canonical-schema.md");

function entry(over: Partial<LanguoidIndexEntry> = {}): LanguoidIndexEntry {
  return {
    glottocode: "test1234",
    name: "Test",
    iso639_3: "tst",
    level: "language",
    parent_glottocode: "",
    family_glottocode: "",
    is_isolate: "",
    region: "",
    countries: "",
    latitude: "",
    longitude: "",
    ...over,
  };
}

const LANG_AUTHORITY = SPINE_FIELD_AUTHORITY["languages.tsv"] as readonly ColumnAuthority[];

describe("the languoid index — the committed substrate reference", () => {
  const index = readLanguoidIndex(path.join(REPO_ROOT, LANGUOID_INDEX));

  it("carries the whole Glottolog 5.3 catalogue, not just the appended rows", () => {
    expect(index.length).toBe(27177);
    const byLevel = index.reduce<Record<string, number>>((acc, e) => {
      acc[e.level] = (acc[e.level] ?? 0) + 1;
      return acc;
    }, {});
    expect(byLevel).toEqual({ family: 4853, language: 8618, dialect: 13706 });
  });

  it("is keyed uniquely on glottocode and sorted, so the file is deterministic", () => {
    const codes = index.map((e) => e.glottocode);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual([...codes].sort());
  });
});

describe("publishedValue", () => {
  it("takes the first non-empty evidence cell", () => {
    const e = entry({ parent_glottocode: "", family_glottocode: "fami1234" });
    expect(publishedValue(e, ["parent_glottocode", "family_glottocode"])).toBe("fami1234");
  });

  it("is empty when Glottolog publishes the column but holds no value", () => {
    expect(publishedValue(entry(), ["latitude", "longitude"])).toBe("");
  });
});

describe("matchRow — the lexicon-side cascade", () => {
  const byGlottocode = new Map([["test1234", [entry()]]]);
  const byIso = new Map([["tst", [entry()]]]);
  const key = (r: Record<string, string>): string => (r["iso639_2"] ?? "").trim().toLowerCase();
  const run = (
    row: Record<string, string>,
    shared: Map<string, number> = new Map(),
  ): { tier: MatchTier; matched: boolean } => {
    const m = matchRow(row, byGlottocode, byIso, key, shared, "iso639-3");
    return { tier: m.tier, matched: m.entry !== undefined };
  };

  it("prefers the glottocode", () => {
    expect(run({ glottocode: "test1234", iso639_2: "zzz" })).toEqual({
      tier: "glottocode",
      matched: true,
    });
  });

  it("falls back to ISO 639-3 when there is no glottocode", () => {
    expect(run({ glottocode: "", iso639_2: "tst" })).toEqual({ tier: "iso639-3", matched: true });
  });

  it("reports the tier the spec declares, not one inferred from the key", () => {
    const m = matchRow({ glottocode: "", iso639_2: "tst" }, byGlottocode, byIso, key, new Map(), "name");
    expect(m.tier).toBe("name");
  });

  it("refuses a key two lexicon rows share — ambiguous is never auto-merged", () => {
    expect(run({ glottocode: "", iso639_2: "tst" }, new Map([["tst", 2]]))).toEqual({
      tier: "ambiguous",
      matched: false,
    });
  });

  it("refuses a key resolving to two languoids", () => {
    const twoWay = new Map([["tst", [entry(), entry({ glottocode: "othr1234" })]]]);
    const m = matchRow({ glottocode: "", iso639_2: "tst" }, byGlottocode, twoWay, key, new Map(), "iso639-3");
    expect(m).toEqual({ entry: undefined, tier: "ambiguous" });
  });

  it("reports no counterpart when neither key hits", () => {
    expect(run({ glottocode: "", iso639_2: "" })).toEqual({ tier: "none", matched: false });
  });
});

describe("retainedCells — what a swap must preserve", () => {
  it("retains nothing when every cell is published (SUPERSEDED)", () => {
    const row = { id: "x", name: "Test", glottocode: "test1234", iso639_2: "tst", license: "CC-BY-4.0" };
    expect(retainedCells(row, entry(), LANG_AUTHORITY)).toEqual([]);
  });

  it("retains a column Glottolog does not publish", () => {
    const row = { id: "x", name: "Test", glottocode: "test1234", historical_context: "prose" };
    expect(retainedCells(row, entry(), LANG_AUTHORITY)).toEqual([
      { column: "historical_context", rows: 1, kind: "curated-only" },
    ]);
  });

  it("retains a published column the catalogue holds no value for", () => {
    const row = { id: "x", name: "Test", glottocode: "test1234", countries: "Atlantis" };
    expect(retainedCells(row, entry({ countries: "" }), LANG_AUTHORITY)).toEqual([
      { column: "countries", rows: 1, kind: "unpublished-value" },
    ]);
  });

  it("drops a published column the catalogue does carry", () => {
    const row = { id: "x", name: "Test", glottocode: "test1234", countries: "Atlantis" };
    expect(retainedCells(row, entry({ countries: "CN" }), LANG_AUTHORITY)).toEqual([]);
  });

  it("keeps a curated citation but not a Glottolog one", () => {
    const glottolog = { id: "x", sources: '["Glottolog 5.3"]' };
    expect(retainedCells(glottolog, entry(), LANG_AUTHORITY)).toEqual([]);
    const curated = { id: "x", sources: '["Ethnologue 27"]' };
    expect(retainedCells(curated, entry(), LANG_AUTHORITY)).toEqual([
      { column: "sources", rows: 1, kind: "curated-citation" },
    ]);
  });

  it("treats a structural default as carrying no curated value", () => {
    for (const [column, value] of Object.entries(STRUCTURAL_DEFAULTS)) {
      expect(retainedCells({ id: "x", [column]: value }, entry(), LANG_AUTHORITY)).toEqual([]);
    }
    // ...but a real coordinate the catalogue lacks IS retained.
    expect(retainedCells({ id: "x", latitude: "51.5" }, entry(), LANG_AUTHORITY)).toEqual([
      { column: "latitude", rows: 1, kind: "unpublished-value" },
    ]);
  });

  it("treats an unmapped column as curated rather than silently dropping it", () => {
    expect(retainedCells({ id: "x", brand_new_column: "v" }, entry(), LANG_AUTHORITY)).toEqual([
      { column: "brand_new_column", rows: 1, kind: "curated-only" },
    ]);
  });
});

describe("normaliseFamilyName", () => {
  it("folds case and whitespace, preserving punctuation (the family reconciler's key)", () => {
    expect(normaliseFamilyName("  East   Chadic A.2 ")).toBe("east chadic a.2");
  });
});

describe("the committed report against the live corpus", () => {
  const report = buildReport();

  it("the committed markdown matches a fresh render", () => {
    expect(fs.readFileSync(COMMITTED_MD, "utf-8")).toBe(renderMarkdown(report));
  });

  it("the committed JSON matches a fresh build (regenerable, deterministic)", () => {
    expect(JSON.parse(fs.readFileSync(COMMITTED_JSON, "utf-8"))).toEqual(
      JSON.parse(JSON.stringify(report)),
    );
  });

  it("classifies EVERY row of both spine lexicons", () => {
    for (const lexicon of report.lexicons) {
      const total =
        lexicon.byClass.SUPERSEDED + lexicon.byClass.ADDITIVE + lexicon.byClass.UNMATCHED;
      expect(total).toBe(lexicon.rows);
      expect(lexicon.ingestedRows + lexicon.curatedRows).toBe(lexicon.rows);
    }
  });

  it("reproduces the match counts 113 recorded from the Glottolog side", () => {
    const [languages, families] = report.lexicons;
    // engine/docs/glottolog-reconciliation.md: 907 of 1 099, 206 of 543.
    expect(languages.curatedRows).toBe(1099);
    expect(languages.curatedByClass.SUPERSEDED + languages.curatedByClass.ADDITIVE).toBe(907);
    expect(families.curatedRows).toBe(543);
    expect(families.curatedByClass.SUPERSEDED + families.curatedByClass.ADDITIVE).toBe(206);
  });

  it("finds every ingested row superseded — the ingest cannot better itself", () => {
    for (const lexicon of report.lexicons) {
      expect(lexicon.byClass.SUPERSEDED).toBeGreaterThanOrEqual(lexicon.ingestedRows);
    }
  });

  it("names per-field evidence for every ADDITIVE class it reports", () => {
    for (const lexicon of report.lexicons) {
      if (lexicon.curatedByClass.ADDITIVE === 0) continue;
      expect(lexicon.retainedFields.length).toBeGreaterThan(0);
      for (const field of lexicon.retainedFields) {
        expect(field.rows).toBeGreaterThan(0);
        expect(field.rows).toBeLessThanOrEqual(lexicon.curatedByClass.ADDITIVE);
      }
    }
  });
});

describe("the field-authority mapping is documented, not folklore", () => {
  it("covers every column of both spine lexicons", () => {
    for (const [file, columns] of Object.entries(SPINE_FIELD_AUTHORITY)) {
      const header = fs
        .readFileSync(path.join(REPO_ROOT, "data", "source", "lexicons", file), "utf-8")
        .split(/\r?\n/)[0]
        .split("\t");
      expect(columns.map((c) => c.column)).toEqual(header);
    }
  });

  it("gives every `glottolog` column an evidence cell and every other column none", () => {
    for (const columns of Object.values(SPINE_FIELD_AUTHORITY)) {
      for (const column of columns) {
        if (column.authority === "glottolog") expect(column.evidence.length).toBeGreaterThan(0);
        else expect(column.evidence).toEqual([]);
        expect(column.note).not.toBe("");
      }
    }
  });

  it("canonical-schema.md §9.4 is the rendered mapping, verbatim", () => {
    expect(fs.readFileSync(CANONICAL_SCHEMA, "utf-8")).toContain(renderSchemaAuthoritySection());
  });
});
