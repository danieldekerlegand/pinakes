import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  LICENSE_BY_FILE,
  UNKNOWN_LICENSE,
  fileLicenseFor,
  resolveRowLicense,
} from "./backfill-lexicon-licenses";
import { ORIGINAL_WORK_LICENSE } from "./original-work-report";
import {
  findLicenseViolations,
  formatViolations,
  hasPublicDomainUpstream,
  justifyDedication,
  summarise,
} from "./original-work-guard";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const REPORT_JSON = path.join(REPO_ROOT, "docs", "reference", "original-work-report.json");
const ATTRIBUTION_MD = path.join(REPO_ROOT, "docs", "explanation", "ATTRIBUTION.md");

const WIKIDATA_URL = "https://www.wikidata.org/entity/Q42";
const HEADER = [
  "id",
  "name",
  "license",
  "wikidata_qid",
  "glottocode",
  "source_url",
  "retrieved_at",
  "getty_id",
  "source",
] as const;

type Cells = Partial<Record<(typeof HEADER)[number], string>>;

function row(cells: Cells): Record<string, string> {
  return Object.fromEntries(HEADER.map((column) => [column, cells[column] ?? ""]));
}

function line(cells: Cells): string {
  return HEADER.map((column) => cells[column] ?? "").join("\t");
}

function fixture(files: Record<string, readonly Cells[]>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-guard-"));
  for (const [file, rows] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, file),
      [HEADER.join("\t"), ...rows.map(line)].join("\n") + "\n",
      "utf8",
    );
  }
  return dir;
}

/** A corpus every row of which legitimately carries what it carries. */
const CONFORMANT: readonly Cells[] = [
  { id: "own", name: "Own work", license: ORIGINAL_WORK_LICENSE },
  {
    id: "wikidata",
    name: "Acquired",
    license: ORIGINAL_WORK_LICENSE,
    wikidata_qid: "Q42",
    source_url: WIKIDATA_URL,
    retrieved_at: "2026-08-01",
  },
  // Fail-closed rows: anchored, unresolved, and NOT the guard's business.
  { id: "sentinel", name: "Glottolog-anchored", license: UNKNOWN_LICENSE, glottocode: "abcd1234" },
  { id: "attributed", name: "Upstream", license: "CC-BY-4.0", glottocode: "efgh5678" },
];

describe("justifyDedication — what may carry the dedication licence", () => {
  it("admits an unanchored `pinakes` row as this project's own work", () => {
    expect(justifyDedication(row({ id: "own" }), "battles.tsv")).toEqual({
      kind: "original-work",
    });
  });

  it("admits a Wikidata-anchored row on the upstream's own public-domain terms", () => {
    const acquired = row({ wikidata_qid: "Q42", source_url: WIKIDATA_URL });
    expect(justifyDedication(acquired, "battles.tsv")).toEqual({
      kind: "public-domain-upstream",
      upstream: "Wikidata",
    });
    expect(hasPublicDomainUpstream(acquired)).toBe(true);
  });

  it("refuses a bare QID with no entity URL — the backfill requires both", () => {
    const crossReferenced = row({ wikidata_qid: "Q42" });
    expect(hasPublicDomainUpstream(crossReferenced)).toBe(false);
    expect(justifyDedication(crossReferenced, "battles.tsv")).toBeNull();
  });

  it("refuses a row anchored to a non-public-domain upstream", () => {
    expect(justifyDedication(row({ glottocode: "abcd1234" }), "battles.tsv")).toBeNull();
    expect(
      justifyDedication(row({ source_url: "https://glottolog.org/resource/x" }), "battles.tsv"),
    ).toBeNull();
  });

  it("refuses a row whose `source` is not pinakes, anchors or no anchors", () => {
    expect(justifyDedication(row({ source: "glottolog" }), "battles.tsv")).toBeNull();
  });

  it("refuses an unanchored row inside a file with a documented upstream", () => {
    // `religions.tsv` is CC-BY-4.0 as a whole: its content is not ours to dedicate.
    expect(justifyDedication(row({ id: "faith" }), "religions.tsv")).toBeNull();
  });

  it("has no CC0 file-level upstream today, so that third justification is unreachable", () => {
    // Asserted rather than assumed: the branch exists for completeness, and this is
    // what would have to change before it can fire.
    expect(Object.values(LICENSE_BY_FILE)).not.toContain(ORIGINAL_WORK_LICENSE);
  });
});

describe("findLicenseViolations — driven with planted violations", () => {
  it("passes a conformant corpus", () => {
    const report = findLicenseViolations(fixture({ "battles.tsv": CONFORMANT }));
    expect(report.violations).toEqual([]);
    expect(report.dedicated).toBe(2);
    expect(report.byJustification).toEqual({ "original-work": 1, "public-domain-upstream": 1 });
    expect(summarise(report)).toContain("0 unjustified");
  });

  it("fails the same corpus once an anchor is planted on a dedicated row", () => {
    const planted = CONFORMANT.map((cells) =>
      cells.id === "own" ? { ...cells, glottocode: "abcd1234" } : cells,
    );
    const report = findLicenseViolations(fixture({ "battles.tsv": planted }));
    expect(report.violations.map((v) => v.id)).toEqual(["own"]);
    expect(report.violations[0].anchors).toEqual({ glottocode: "abcd1234" });
    expect(report.violations[0].reason).toContain("glottocode=abcd1234");
    expect(report.byJustification).toEqual({ "public-domain-upstream": 1 });
  });

  it("fails a dedicated row whose `source` is some other provider", () => {
    const planted = CONFORMANT.map((cells) =>
      cells.id === "own" ? { ...cells, source: "glottolog" } : cells,
    );
    const report = findLicenseViolations(fixture({ "battles.tsv": planted }));
    expect(report.violations.map((v) => v.id)).toEqual(["own"]);
    expect(report.violations[0].source).toBe("glottolog");
    expect(report.violations[0].reason).toContain("`source` is `glottolog`");
  });

  it("fails a dedication inside a file whose whole content has an upstream", () => {
    const report = findLicenseViolations(
      fixture({ "religions.tsv": [{ id: "faith", license: ORIGINAL_WORK_LICENSE }] }),
    );
    expect(report.violations.map((v) => v.id)).toEqual(["faith"]);
    expect(report.violations[0].reason).toContain("file-level upstream CC-BY-4.0");
  });

  it("names every violation in the failure message rather than counting them", () => {
    const planted = [
      { id: "a", license: ORIGINAL_WORK_LICENSE, glottocode: "aaaa1234" },
      { id: "b", license: ORIGINAL_WORK_LICENSE, getty_id: "500000" },
    ];
    const message = formatViolations(findLicenseViolations(fixture({ "battles.tsv": planted })));
    expect(message).toContain("battles.tsv `a`");
    expect(message).toContain("battles.tsv `b`");
  });

  it("leaves the fail-closed sentinel alone — it constrains claims, not abstentions", () => {
    // Every row anchored and unresolved: nothing claims the dedication, nothing fails.
    const abstaining = [
      { id: "x", license: UNKNOWN_LICENSE, glottocode: "aaaa1234" },
      { id: "y", license: UNKNOWN_LICENSE },
    ];
    const report = findLicenseViolations(fixture({ "battles.tsv": abstaining }));
    expect(report.violations).toEqual([]);
    expect(report.dedicated).toBe(0);
  });
});

describe("the live corpus", () => {
  const report = findLicenseViolations(LEXICONS_DIR);

  it("has no unjustified dedication", () => {
    expect(report.violations).toEqual([]);
    expect(summarise(report)).toContain("0 unjustified");
  });

  it("justifies all 4007 CC0-1.0 rows, and by which of the two routes", () => {
    expect(report.dedicated).toBe(4007);
    expect(report.byJustification).toEqual({
      "original-work": 1965,
      "public-domain-upstream": 2042,
    });
  });

  it("agrees with the committed derivation, so widening the rule moves an artifact", () => {
    const derived = JSON.parse(fs.readFileSync(REPORT_JSON, "utf8")) as {
      originalWork: { rows: number };
    };
    expect(report.byJustification["original-work"]).toBe(derived.originalWork.rows);
  });
});

describe("a planted violation in a copy of a real lexicon", () => {
  // `civilizations.tsv` carries both justifications on real data — 89 rows this
  // project authored beside 81 acquired from Wikidata — so the plant is made in
  // the corpus's own bytes rather than in a hand-built approximation.
  const file = "civilizations.tsv";
  const original = fs.readFileSync(path.join(LEXICONS_DIR, file), "utf8");
  const lines = original.split("\n");
  const header = lines[0].split("\t");
  const qidIndex = header.indexOf("wikidata_qid");
  const licenseIndex = header.indexOf("license");

  function copyWith(text: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-guard-live-"));
    fs.writeFileSync(path.join(dir, file), text, "utf8");
    return dir;
  }

  const clean = findLicenseViolations(copyWith(original));

  it("passes the real slice untouched", () => {
    expect(clean.violations).toEqual([]);
    expect(clean.byJustification).toEqual({
      "original-work": 89,
      "public-domain-upstream": 81,
    });
  });

  it("fails it once one originally-authored row gains a QID cross-reference", () => {
    const target = lines.findIndex((text, index) => {
      if (index === 0 || text.trim() === "") return false;
      const cells = text.split("\t");
      return (
        (cells[licenseIndex] ?? "").trim() === ORIGINAL_WORK_LICENSE &&
        (cells[qidIndex] ?? "").trim() === ""
      );
    });
    expect(target).toBeGreaterThan(0);
    const cells = lines[target].split("\t");
    cells[qidIndex] = "Q1049";
    const planted = [...lines.slice(0, target), cells.join("\t"), ...lines.slice(target + 1)];

    const report = findLicenseViolations(copyWith(planted.join("\n")));
    expect(report.violations).toHaveLength(1);
    expect(report.violations[0].id).toBe(cells[header.indexOf("id")]);
    expect(report.violations[0].anchors).toEqual({ wikidata_qid: "Q1049" });
    // The row left the derived set; nothing else moved.
    expect(report.dedicated).toBe(clean.dedicated);
    expect(report.byJustification).toEqual({
      "original-work": 88,
      "public-domain-upstream": 81,
    });
  });
});

describe("the fail-closed default is untouched", () => {
  const headers = [...HEADER];
  const cellsFor = (cells: Cells): string[] => headers.map((column) => cells[column] ?? "");

  it("still stamps `unknown` on a new row with no established licence", () => {
    expect(
      resolveRowLicense({
        file: "battles.tsv",
        headers,
        cells: cellsFor({ id: "new" }),
        existing: "",
        rowIndex: 0,
      }),
    ).toBe(UNKNOWN_LICENSE);
    expect(fileLicenseFor("battles.tsv")).toBe(UNKNOWN_LICENSE);
  });

  it("still refuses to infer CC0 from a QID without the entity URL", () => {
    expect(
      resolveRowLicense({
        file: "battles.tsv",
        headers,
        cells: cellsFor({ wikidata_qid: "Q42" }),
        existing: "",
        rowIndex: 0,
      }),
    ).toBe(UNKNOWN_LICENSE);
  });

  it("still resolves a fully Wikidata-anchored row to CC0", () => {
    expect(
      resolveRowLicense({
        file: "battles.tsv",
        headers,
        cells: cellsFor({ wikidata_qid: "Q42", source_url: WIKIDATA_URL }),
        existing: "",
        rowIndex: 0,
      }),
    ).toBe(ORIGINAL_WORK_LICENSE);
  });

  it("keeps the documented per-file stance for the eight single-upstream files", () => {
    expect(LICENSE_BY_FILE).toEqual({
      "words-base.tsv": "CC-BY-4.0",
      "language-ranges.tsv": "CC-BY-4.0",
      "language-range-polygons.tsv": "CC-BY-4.0",
      "civilization-boundaries.tsv": "CC-BY-4.0",
      "cuisine-items.tsv": "CC-BY-4.0",
      "music-traditions.tsv": "CC-BY-4.0",
      "musical-instruments.tsv": "CC-BY-4.0",
      "religions.tsv": "CC-BY-4.0",
    });
    expect(
      resolveRowLicense({
        file: "religions.tsv",
        headers,
        cells: cellsFor({ id: "faith" }),
        existing: "",
        rowIndex: 0,
      }),
    ).toBe("CC-BY-4.0");
  });

  it("never widens the file-level map onto a file the dedication touched", () => {
    // The failure mode US-2 exists to avoid: 13 of the 16 affected node types are
    // mixed, so a `LICENSE_BY_FILE` entry for one would relicense its upstream rows.
    const derived = JSON.parse(fs.readFileSync(REPORT_JSON, "utf8")) as {
      originalWork: { byFile: readonly { key: string }[] };
    };
    for (const { key } of derived.originalWork.byFile) {
      expect(LICENSE_BY_FILE).not.toHaveProperty(key);
    }
  });

  it("never overwrites a licence a row already carries", () => {
    for (const existing of [UNKNOWN_LICENSE, "CC-BY-SA-3.0", ORIGINAL_WORK_LICENSE]) {
      expect(
        resolveRowLicense({
          file: "battles.tsv",
          headers,
          cells: cellsFor({ license: existing }),
          existing,
          rowIndex: 0,
        }),
      ).toBe(existing);
    }
  });
});

describe("ATTRIBUTION.md records original work as its own category", () => {
  const doc = fs.readFileSync(ATTRIBUTION_MD, "utf8");

  it("has a section distinct from the third-party upstream tables", () => {
    expect(doc).toMatch(/^## Original work \(no upstream\)/m);
  });

  it("states the rule and the licence rather than listing ids", () => {
    const section = doc.split(/^## Original work \(no upstream\)/m)[1].split(/^## /m)[0];
    expect(section).toContain(ORIGINAL_WORK_LICENSE);
    expect(section).toContain("original-work-report");
    expect(section).toContain("2026-08-27");
    for (const anchor of ["wikidata_qid", "glottocode", "source_url"]) {
      expect(section).toContain(anchor);
    }
  });
});
