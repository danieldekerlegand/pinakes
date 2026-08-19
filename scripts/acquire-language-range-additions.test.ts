/**
 * Tests for the Glottography range-polygon additions curation (113 US-2).
 *
 * The builder is pure over in-memory speaker areas + an in-memory "existing corpus",
 * so these drive it directly — no filesystem, no engine build, no network. What they
 * pin is what is easy to get quietly wrong on an attribute ingest: a polygon is only
 * emitted when it can name exactly one language, `family_id` comes from the matched
 * lexicon row rather than the release's family *name*, a curated polygon is never
 * re-stated, and every withholding is counted rather than silently dropped.
 */

import { describe, it, expect } from "vitest";
import {
  buildRangeAdditions,
  decodeCell,
  readCorpusNodes,
  type ExistingCorpus,
  type RangeNode,
} from "./acquire-language-range-additions";

const EMPTY: ExistingCorpus = {
  languages: [],
  polygons: new Map(),
  usedIds: new Set(),
};

function corpus(over: Partial<ExistingCorpus>): ExistingCorpus {
  return { ...EMPTY, ...over };
}

function area(over: Partial<RangeNode> & { glottocode: string; name: string }): RangeNode {
  return {
    iso: "",
    geometry: '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}',
    rangeType: "current",
    timePeriodStart: "2007",
    timePeriodLabel: "Contemporary speaker area (Asher & Moseley 2007)",
    sources: '["Asher & Moseley 2007"]',
    sourceMaps: "Map 72 Sudan and the Horn of Africa [106]",
    tolerance: "0.01",
    license: "CC-BY-4.0",
    sourceUrl: "https://github.com/Glottography/asher2007world",
    retrievedAt: "2026-08-19T00:00:00+00:00",
    ...over,
  };
}

const AARI = area({ glottocode: "aari1239", name: "Aari" });
const MANDARIN = area({ glottocode: "mand1415", name: "Mandarin Chinese", iso: "cmn" });

describe("buildRangeAdditions", () => {
  it("emits a polygon only when its glottocode names exactly one lexicon row", () => {
    const built = buildRangeAdditions(
      [AARI, MANDARIN],
      corpus({
        languages: [{ id: "aari", glottocode: "aari1239", iso: "aiw", familyId: "omotic" }],
      }),
    );
    expect(built.rows.map((r) => r.language_id)).toEqual(["aari"]);
    expect(built.report.matchedByGlottocode).toBe(1);
    // Mandarin's area has no lexicon row at all — withheld, and counted.
    expect(built.report.unmatched).toBe(1);
    expect(built.report.emitted).toBe(1);
  });

  it("falls back to the ISO tier when the lexicon row carries no glottocode", () => {
    const built = buildRangeAdditions(
      [MANDARIN],
      corpus({
        languages: [{ id: "cmn", glottocode: "", iso: "cmn", familyId: "sino_tibetan" }],
      }),
    );
    expect(built.report.matchedByIso).toBe(1);
    expect(built.rows[0].language_id).toBe("cmn");
  });

  it("withholds an area whose code is claimed by two lexicon rows", () => {
    const built = buildRangeAdditions(
      [AARI],
      corpus({
        languages: [
          { id: "aari", glottocode: "aari1239", iso: "", familyId: "omotic" },
          { id: "aari-2", glottocode: "aari1239", iso: "", familyId: "omotic" },
        ],
      }),
    );
    expect(built.rows).toEqual([]);
    expect(built.report.ambiguous).toBe(1);
  });

  it("takes family_id from the matched row, never from the release's family name", () => {
    const built = buildRangeAdditions(
      [AARI],
      corpus({
        languages: [
          { id: "aari", glottocode: "aari1239", iso: "", familyId: "south_omotic" },
        ],
      }),
    );
    expect(built.rows[0].family_id).toBe("south_omotic");
    expect(built.report.withoutFamily).toBe(0);
  });

  it("never displaces a curated polygon of the same range type", () => {
    const existing = corpus({
      languages: [{ id: "aari", glottocode: "aari1239", iso: "", familyId: "omotic" }],
      polygons: new Map([["aari", new Set(["current"])]]),
    });
    expect(buildRangeAdditions([AARI], existing).rows).toEqual([]);
    expect(buildRangeAdditions([AARI], existing).report.alreadyCovered).toBe(1);

    // ...but a different range type IS new coverage for the same language.
    const historical = area({
      glottocode: "aari1239",
      name: "Aari",
      rangeType: "historical",
    });
    const built = buildRangeAdditions([historical], existing);
    expect(built.rows.map((r) => r.range_type)).toEqual(["historical"]);
  });

  it("suffixes an id that collides with one already in the corpus", () => {
    const built = buildRangeAdditions(
      [AARI],
      corpus({
        languages: [{ id: "aari", glottocode: "aari1239", iso: "", familyId: "" }],
        usedIds: new Set(["aari1239-current-range"]),
      }),
    );
    expect(built.rows[0].id).toBe("aari1239-current-range-2");
    expect(built.report.idCollisions).toBe(1);
    expect(built.report.withoutFamily).toBe(1);
  });

  it("carries the licence, the citation and the simplification onto every row", () => {
    const built = buildRangeAdditions(
      [AARI],
      corpus({
        languages: [{ id: "aari", glottocode: "aari1239", iso: "", familyId: "omotic" }],
      }),
    );
    const row = built.rows[0];
    expect(row.license).toBe("CC-BY-4.0");
    expect(row.sources).toBe('["Asher & Moseley 2007"]');
    expect(row.source_url).toBe("https://github.com/Glottography/asher2007world");
    expect(row.confidence).toBe("80");
    expect(row.notes).toContain("Map 72");
    expect(row.notes).toContain("simplified at 0.01°");
    expect(built.report.licenses).toEqual({ "CC-BY-4.0": 1 });
    // The write-back keys duplicate detection on the name; the glottocode is what
    // keeps two same-titled areas apart.
    expect(row.name).toBe("Aari speaker area (aari1239)");
  });
});

describe("readCorpusNodes", () => {
  /** What `schema/tsvio.py` writes: every backslash doubled, tabs/newlines escaped. */
  const encodeCell = (value: string): string =>
    value.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\n/g, "\\n");

  const HEADER =
    "csid:ID\t:LABEL\tname\tlang\tlanguage_code\tsource\tsource_url\tretrieved_at\tlicense\textra";

  it("lifts the geometry and range metadata back out of the node overflow", () => {
    const extra = encodeCell(
      JSON.stringify({
        geometry: '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}',
        range_type: "current",
        time_period_start: "2007",
        time_period_label: "Contemporary",
        sources: '["Asher & Moseley 2007"]',
        source_maps: "Map 72",
        simplified_tolerance_degrees: "0.01",
      }),
    );
    const nodes = readCorpusNodes(
      `${HEADER}\n` +
        [
          "cs:language:aari-1",
          "Language",
          "Aari",
          "",
          "aari1239",
          "glottography-asher2007world",
          "https://github.com/Glottography/asher2007world",
          "2026-08-19T00:00:00+00:00",
          "CC-BY-4.0",
          extra,
        ].join("\t") +
        "\n",
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0].glottocode).toBe("aari1239");
    expect(nodes[0].tolerance).toBe("0.01");
    expect(JSON.parse(nodes[0].geometry).type).toBe("Polygon");
  });

  it("decodes tsvio's cell escape before parsing the overflow JSON", () => {
    // What the engine actually writes: `schema/tsvio.py` doubles every backslash,
    // so the nested geometry's `\"` arrives as `\\"` and a raw JSON.parse throws.
    const escaped = encodeCell(
      JSON.stringify({
        geometry: '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}',
        range_type: "current",
      }),
    );
    expect(() => JSON.parse(escaped)).toThrow();
    expect(decodeCell("a\\tb")).toBe("a\tb");
    expect(decodeCell("plain")).toBe("plain");

    const nodes = readCorpusNodes(
      `${HEADER}\n` +
        [
          "cs:language:aari-1",
          "Language",
          "Aari",
          "",
          "aari1239",
          "glottography-asher2007world",
          "https://github.com/Glottography/asher2007world",
          "2026-08-19T00:00:00+00:00",
          "CC-BY-4.0",
          escaped,
        ].join("\t") +
        "\n",
    );
    expect(nodes).toHaveLength(1);
    expect(JSON.parse(nodes[0].geometry).type).toBe("Polygon");
  });

  it("skips the synthetic hub nodes, which carry no geometry", () => {
    const hub = [
      "cs:type:language",
      "Type",
      "Language",
      "",
      "",
      "glottography-asher2007world",
      "",
      "",
      "",
      "",
    ].join("\t");
    expect(readCorpusNodes(`${HEADER}\n${hub}\n`)).toEqual([]);
  });
});
