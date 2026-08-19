/**
 * Tests for the Glottolog additions curation (113 US-1).
 *
 * The builder is pure over in-memory languoids + an in-memory "existing corpus", so
 * these drive it directly — no filesystem, no engine build, no network. What they pin
 * is the part that is easy to get quietly wrong: only the two spine levels land,
 * foreign keys resolve **through** the reconciliation (never raw glottocodes), and
 * every conservative withholding (`matched` / `ambiguous` / name collision) is counted
 * rather than silently dropped.
 */

import { describe, it, expect } from "vitest";
import {
  buildGlottologAdditions,
  normaliseFamilyName,
  readCorpusNodes,
  type ExistingCorpus,
  type LanguoidNode,
} from "./acquire-glottolog-additions";

const EMPTY: ExistingCorpus = { languages: [], families: [], nodeIds: new Set() };

function node(over: Partial<LanguoidNode> & { glottocode: string; name: string; level: string }): LanguoidNode {
  return {
    iso: "",
    parentCode: "",
    macroarea: "Eurasia",
    countries: "CN",
    lat: "",
    lon: "",
    license: "CC-BY-4.0",
    sourceUrl: `https://glottolog.org/resource/languoid/id/${over.glottocode}`,
    retrievedAt: "2026-08-19T00:00:00+00:00",
    confidence: "0.8",
    ...over,
  };
}

const SINO = node({ glottocode: "sino1245", name: "Sino-Tibetan", level: "family" });
const MANDARINIC = node({
  glottocode: "mand1471",
  name: "Mandarinic",
  level: "family",
  parentCode: "sino1245",
});
const MANDARIN = node({
  glottocode: "mand1415",
  name: "Mandarin Chinese",
  level: "language",
  iso: "cmn",
  parentCode: "mand1471",
});
const BEIJING = node({
  glottocode: "beij1234",
  name: "Beijing Mandarin",
  level: "dialect",
  parentCode: "mand1415",
});

describe("buildGlottologAdditions", () => {
  it("appends only the family + language spine, never dialects", () => {
    const built = buildGlottologAdditions([SINO, MANDARINIC, MANDARIN, BEIJING], EMPTY);
    expect(built.families.map((r) => r.name)).toEqual(["Sino-Tibetan", "Mandarinic"]);
    expect(built.languages.map((r) => r.name)).toEqual(["Mandarin Chinese"]);
    expect(built.report.dialectsNotAppended).toBe(1);
    expect(built.report.byLevel).toEqual({ family: 2, language: 1, dialect: 1 });
  });

  it("resolves a foreign key to the minted lexicon id of the parent, not its glottocode", () => {
    const existing: ExistingCorpus = { ...EMPTY, nodeIds: new Set(["mand1471"]) };
    const built = buildGlottologAdditions([SINO, MANDARINIC, MANDARIN], existing);
    // `mand1471` is taken corpus-wide, so the family is minted as `glot-mand1471`...
    expect(built.families[1].id).toBe("glot-mand1471");
    // ...and the language's family_id must follow it, or the edge would dangle.
    expect(built.languages[0].family_id).toBe("glot-mand1471");
    expect(built.report.family.idCollisions).toBe(1);
  });

  it("points a foreign key at the CURATED row when the parent already exists", () => {
    const existing: ExistingCorpus = {
      languages: [],
      families: [{ id: "sino_tibetan__mandarinic", name: "Mandarinic", glottocode: "", iso: "" }],
      nodeIds: new Set(["sino_tibetan__mandarinic"]),
    };
    const built = buildGlottologAdditions([MANDARINIC, MANDARIN], existing);
    expect(built.families).toHaveLength(0);
    expect(built.report.family.matched).toBe(1);
    expect(built.languages[0].family_id).toBe("sino_tibetan__mandarinic");
  });

  it("never re-adds a language the lexicon already has, by glottocode or by ISO", () => {
    const existing: ExistingCorpus = {
      ...EMPTY,
      languages: [
        { id: "cmn", name: "Mandarin", glottocode: "mand1415", iso: "" },
        { id: "mya", name: "Burmese", glottocode: "", iso: "mya" },
      ],
    };
    const burmese = node({ glottocode: "nucl1310", name: "Burmese (Glottolog)", level: "language", iso: "mya" });
    const built = buildGlottologAdditions([MANDARIN, burmese], existing);
    expect(built.languages).toHaveLength(0);
    expect(built.report.language.matched).toBe(2);
  });

  it("withholds an ambiguous parent and writes a BLANK foreign key rather than guessing", () => {
    const existing: ExistingCorpus = {
      ...EMPTY,
      families: [
        { id: "a", name: "Mandarinic", glottocode: "", iso: "" },
        { id: "b", name: "Mandarinic", glottocode: "", iso: "" },
      ],
    };
    const built = buildGlottologAdditions([MANDARINIC, MANDARIN], existing);
    expect(built.report.family.ambiguous).toBe(1);
    expect(built.families).toHaveLength(0);
    expect(built.languages[0].family_id).toBe("");
    expect(built.report.language.unresolvedParents).toBe(1);
  });

  it("withholds a candidate the write-back would skip as a duplicate name, and counts it", () => {
    const existing: ExistingCorpus = {
      ...EMPTY,
      // Different glottocode, but `normaliseName` folds "Mandarin Chinese" to the same key.
      languages: [{ id: "mandarin-chinese", name: "Mandarin, Chinese", glottocode: "xxxx1234", iso: "" }],
    };
    const built = buildGlottologAdditions([MANDARIN], existing);
    expect(built.languages).toHaveLength(0);
    expect(built.report.language.nameCollisions).toBe(1);
    expect(built.report.language.new).toBe(0);
  });

  it("carries the verified licence and a real Glottolog URL onto every emitted row", () => {
    const built = buildGlottologAdditions([SINO, MANDARIN], EMPTY);
    for (const row of [...built.families, ...built.languages]) {
      expect(row.license).toBe("CC-BY-4.0");
      expect(row.source_url).toBe(`https://glottolog.org/resource/languoid/id/${row.glottocode}`);
      expect(row.retrieved_at).not.toBe("");
      expect(row.confidence).toBe("0.8");
      expect(row.wikidata_qid).toBe("");
    }
    expect(built.report.licenses).toEqual({ "CC-BY-4.0": 2 });
  });

  it("marks a top-level family Family and a nested one Subfamily", () => {
    const built = buildGlottologAdditions([SINO, MANDARINIC], EMPTY);
    expect(built.families.map((r) => [r.name, r.taxonomic_level, r.parent_id])).toEqual([
      ["Sino-Tibetan", "Family", ""],
      ["Mandarinic", "Subfamily", "sino1245"],
    ]);
  });
});

describe("readCorpusNodes", () => {
  it("reads the level out of the overflow and strips Neo4j header suffixes", () => {
    const tsv = [
      "csid:ID\t:LABEL\tname\tlang\tlat:float\tlon:float\tlanguage_code\tsource_url\tretrieved_at\tconfidence:float\tlicense\tparent_code\textra",
      [
        "cs:language:x",
        "Language",
        "Mandarin Chinese",
        "cmn",
        "34.0",
        "113.0",
        "mand1415",
        "https://glottolog.org/resource/languoid/id/mand1415",
        "2026-08-19T00:00:00+00:00",
        "0.8",
        "CC-BY-4.0",
        "mand1471",
        JSON.stringify({ Level: "language", Macroarea: "Eurasia", Countries: "CN" }),
      ].join("\t"),
    ].join("\n");
    expect(readCorpusNodes(tsv)).toEqual([
      {
        glottocode: "mand1415",
        name: "Mandarin Chinese",
        iso: "cmn",
        level: "language",
        parentCode: "mand1471",
        macroarea: "Eurasia",
        countries: "CN",
        lat: "34.0",
        lon: "113.0",
        license: "CC-BY-4.0",
        sourceUrl: "https://glottolog.org/resource/languoid/id/mand1415",
        retrievedAt: "2026-08-19T00:00:00+00:00",
        confidence: "0.8",
      },
    ]);
  });
});

describe("normaliseFamilyName", () => {
  it("folds case and whitespace but keeps hyphens, which are meaning-bearing", () => {
    expect(normaliseFamilyName("  Sino-Tibetan ")).toBe("sino-tibetan");
    expect(normaliseFamilyName("Ta-Ne-Omotic")).not.toBe(normaliseFamilyName("Tane Omotic"));
  });
});
