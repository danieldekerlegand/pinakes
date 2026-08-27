import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  PROVENANCE_ANCHORS,
  ORIGINAL_WORK_LICENSE,
  anchorsOn,
  buildOriginalWorkReport,
  hasFileLevelUpstream,
  isOriginalWork,
  renderMarkdown,
  rowSourceId,
} from "./original-work-report";

const LEXICONS_DIR = path.resolve(import.meta.dirname, "../data/source/lexicons");
const COMMITTED_JSON = path.resolve(
  import.meta.dirname,
  "../docs/reference/original-work-report.json",
);
const COMMITTED_MD = path.resolve(
  import.meta.dirname,
  "../docs/explanation/original-work-report.md",
);

/** A lexicon row with only the columns a test cares about. */
function row(cells: Record<string, string>): Record<string, string> {
  return { id: "x", name: "X", license: "unknown", sources: "", ...cells };
}

/** Writes TSV fixtures under real node-lexicon filenames into a temp dir. */
function fixtureDir(files: Record<string, string[][]>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "original-work-"));
  for (const [file, rows] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, file), rows.map((r) => r.join("\t")).join("\n") + "\n");
  }
  return dir;
}

describe("the rule", () => {
  it("accepts an unanchored pinakes row", () => {
    expect(isOriginalWork(row({}), "battles.tsv")).toBe(true);
  });

  it("rejects a row carrying any one external provenance anchor", () => {
    for (const anchor of PROVENANCE_ANCHORS) {
      expect(isOriginalWork(row({ [anchor]: "some-value" }), "battles.tsv")).toBe(false);
    }
  });

  it("ignores a blank anchor cell — a column is only an anchor when it is filled", () => {
    const blanks = Object.fromEntries(PROVENANCE_ANCHORS.map((a) => [a, "  "]));
    expect(anchorsOn(blanks)).toEqual({});
    expect(isOriginalWork(row(blanks), "battles.tsv")).toBe(true);
  });

  it("rejects a row acquired from another source", () => {
    expect(isOriginalWork(row({ source: "glottolog" }), "battles.tsv")).toBe(false);
    expect(rowSourceId(row({ source: "glottolog" }))).toBe("glottolog");
  });

  it("resolves a lexicon row with no source column to pinakes (the export's stamp)", () => {
    expect(rowSourceId(row({}))).toBe("pinakes");
  });

  it("rejects every row of a file with a documented single upstream", () => {
    expect(hasFileLevelUpstream("religions.tsv")).toBe(true);
    expect(isOriginalWork(row({}), "religions.tsv")).toBe(false);
  });

  it("accepts a row whose only stated provenance is a bibliographic citation", () => {
    // The one judgement in the rule: a citation supports a hand-authored claim,
    // it does not trace a licensed dataset.
    expect(isOriginalWork(row({ sources: '["White 2008","Higham 2002"]' }), "battles.tsv")).toBe(
      true,
    );
  });

  it("does not read the licence — the set survives the dedication it feeds", () => {
    expect(isOriginalWork(row({ license: "unknown" }), "battles.tsv")).toBe(true);
    expect(isOriginalWork(row({ license: ORIGINAL_WORK_LICENSE }), "battles.tsv")).toBe(true);
  });

  it("names every anchor a row carries, in declared order", () => {
    expect(anchorsOn({ retrieved_at: "2026-01-01", glottocode: "abcd1234" })).toEqual({
      glottocode: "abcd1234",
      retrieved_at: "2026-01-01",
    });
  });
});

describe("buildOriginalWorkReport over a fixture corpus", () => {
  const header = ["id", "name", "license", "sources", "wikidata_qid", "glottocode", "source"];
  const dir = fixtureDir({
    "battles.tsv": [
      header,
      ["plain", "Plain", "unknown", "", "", "", ""],
      ["cited", "Cited", "unknown", '["White 2008"]', "", "", ""],
      ["anchored", "Anchored", "unknown", "", "Q42", "", ""],
      ["dedicated", "Dedicated", ORIGINAL_WORK_LICENSE, "", "", "", ""],
      ["resolved", "Resolved", "CC-BY-4.0", "", "", "abcd1234", ""],
      ["foreign", "Foreign", "unknown", "", "", "", "glottolog"],
    ],
    // A documented single upstream: out of scope whatever its rows look like.
    "religions.tsv": [header, ["faith", "Faith", "unknown", "", "", "", ""]],
  });
  const report = buildOriginalWorkReport(dir);

  it("scopes out a file-licensed lexicon entirely", () => {
    expect(report.scope.fileLicensedFiles).toEqual(["religions.tsv"]);
    expect(report.scope.fileLicensedRows).toBe(1);
    expect(report.scope.byFile.map((b) => b.key)).toEqual(["battles.tsv"]);
  });

  it("scopes out a row already resolved by its own anchor", () => {
    // `resolved` is anchored AND carries a real licence — nothing to curate.
    expect(report.scope.rows).toBe(5);
    expect(report.excluded.entries.map((e) => e.id)).toEqual(["anchored", "foreign"]);
  });

  it("derives the original-work set regardless of the licence already stored", () => {
    expect(report.originalWork.rows).toBe(3);
    expect(report.originalWork.byLicense).toEqual({ "CC0-1.0": 1, unknown: 2 });
  });

  it("reports the cited rows with their values", () => {
    expect(report.citations.entries).toEqual([
      { file: "battles.tsv", id: "cited", name: "Cited", citation: '["White 2008"]' },
    ]);
  });

  it("records why each excluded row failed", () => {
    expect(report.excluded.entries[0].anchors).toEqual({ wikidata_qid: "Q42" });
    expect(report.excluded.entries[1].sourceId).toBe("glottolog");
    expect(report.excluded.entries[1].anchors).toEqual({});
  });

  it("renders a markdown audit naming every excluded row", () => {
    const md = renderMarkdown(report);
    expect(md).toContain("| `anchored` | Anchored | `wikidata_qid`=Q42 |");
    expect(md).toContain("## Excluded — rows the rule rejected");
  });
});

describe("the derivation against the live corpus", () => {
  const report = buildOriginalWorkReport(LEXICONS_DIR);

  it("reproduces the published corpus's unresolved population", () => {
    // corpus-42989db982ad, as published: 19,055 nodes = 14,470 CC-BY-4.0 + 2,042
    // CC0-1.0 + 2,543 unknown. Scope is licence-blind, so it is still 2,543 after
    // 140 US-2 dedicated 1,965 of them (the corpus now reads 14,470 + 4,007 + 578).
    expect(report.scope.rows).toBe(2543);
    expect(report.scope.lexiconFiles).toBe(21);
    expect(report.scope.nodeTypes).toBe(16);
    expect(report.originalWork.rows + report.excluded.rows).toBe(2543);
  });

  it("confirms the source clause on every in-scope row", () => {
    expect(report.sourceCheck.expected).toBe("pinakes");
    expect(report.sourceCheck.matching).toBe(2543);
    expect(report.sourceCheck.rows).toBe(2543);
  });

  it("derives 1,965 originally-authored rows, every one dedicated CC0-1.0", () => {
    // The licence is the ONLY thing 140 US-2's dedication moved here: the rule is
    // blind to it, so the set, the 578 exclusions and the 456 citations all read
    // exactly as they did at the sentinel. That invariance is the design working.
    expect(report.originalWork.rows).toBe(1965);
    expect(report.originalWork.byLicense).toEqual({ [ORIGINAL_WORK_LICENSE]: 1965 });
  });

  it("lists the 578 rows that fail the rule instead of assuming there are none", () => {
    // The tasklist asserted 0 in-scope rows carry an anchor. 578 do — every one a
    // glottocode (24 of them also a Glottolog `source_url` + `retrieved_at`), which
    // is a CC-BY-4.0 upstream owed attribution, not this project's own copyright.
    expect(report.excluded.rows).toBe(578);
    expect(report.excluded.entries).toHaveLength(578);
    expect(report.excluded.byAnchor).toEqual({
      glottocode: 578,
      source_url: 24,
      retrieved_at: 24,
    });
    expect(report.excluded.byLicense).toEqual({ unknown: 578 });
    for (const entry of report.excluded.entries) {
      expect(Object.keys(entry.anchors).length + (entry.sourceId === "pinakes" ? 0 : 1))
        .toBeGreaterThan(0);
      expect(entry.license).toBe("unknown");
    }
  });

  it("reports the cited rows separately, with their values", () => {
    expect(report.citations.rowsInScope).toBe(480);
    expect(report.citations.rowsInDerivedSet).toBe(456);
    expect(report.citations.entries).toHaveLength(456);
    for (const entry of report.citations.entries) expect(entry.citation).not.toBe("");
  });

  it("never emits a list of the derived set — counts only", () => {
    const serialised = JSON.stringify(report.originalWork);
    expect(serialised).not.toContain('"id"');
  });
});

describe("the committed report", () => {
  const report = buildOriginalWorkReport(LEXICONS_DIR);

  it("the committed JSON matches a fresh derivation", () => {
    expect(JSON.parse(fs.readFileSync(COMMITTED_JSON, "utf-8"))).toEqual(
      JSON.parse(JSON.stringify(report)),
    );
  });

  it("the committed markdown matches a fresh render", () => {
    expect(fs.readFileSync(COMMITTED_MD, "utf-8")).toBe(renderMarkdown(report));
  });
});
