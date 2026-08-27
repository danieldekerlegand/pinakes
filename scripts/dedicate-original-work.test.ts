import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { nodeFiles } from "@contracts/lexicon-mapping";
import { STORE_EXPORT_MANIFEST } from "./store-export-integrity";
import { isOriginalWork, ORIGINAL_WORK_LICENSE } from "./original-work-report";
import {
  applyDedication,
  assertWritableLexicons,
  planDedication,
  rewriteLicenseCell,
  runDedication,
  summarise,
} from "./dedicate-original-work";

const LEXICONS_DIR = path.resolve(import.meta.dirname, "../data/source/lexicons");
const HEADER = ["id", "name", "license", "sources", "wikidata_qid", "glottocode", "source"];

function fixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dedicate-"));
  for (const [file, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, file), text, "utf8");
  }
  return dir;
}

/** A corpus exercising every branch of the rule, as raw text so bytes can be compared. */
function corpusText(eol = "\n"): string {
  return (
    [
      HEADER.join("\t"),
      ["plain", "Plain", "unknown", "", "", "", ""].join("\t"),
      ["cited", "Cited", "unknown", '["White 2008"]', "", "", ""].join("\t"),
      ["anchored", "Anchored", "unknown", "", "Q42", "", ""].join("\t"),
      ["foreign", "Foreign", "unknown", "", "", "", "glottolog"].join("\t"),
      ["upstream", "Upstream", "CC-BY-4.0", "", "", "abcd1234", ""].join("\t"),
      ["done", "Done", ORIGINAL_WORK_LICENSE, "", "", "", ""].join("\t"),
    ].join(eol) + eol
  );
}

describe("rewriteLicenseCell", () => {
  it("replaces the licence cell and nothing else", () => {
    expect(rewriteLicenseCell("a\tb\tunknown\td", 2, "CC0-1.0")).toBe("a\tb\tCC0-1.0\td");
  });

  it("pads a short row rather than dropping the cell", () => {
    expect(rewriteLicenseCell("a\tb", 3, "CC0-1.0")).toBe("a\tb\t\tCC0-1.0");
  });

  it("carries a trailing CR across, so a CRLF row keeps its line ending", () => {
    expect(rewriteLicenseCell("a\tunknown\r", 1, "CC0-1.0")).toBe("a\tCC0-1.0\r");
  });

  it("leaves the licence cell's neighbours alone even when they are empty", () => {
    expect(rewriteLicenseCell("a\t\tunknown\t\t", 2, "CC0-1.0")).toBe("a\t\tCC0-1.0\t\t");
  });
});

describe("planDedication over a fixture corpus", () => {
  const dir = fixture({
    "battles.tsv": corpusText(),
    // A documented single upstream: never touched, whatever its rows look like.
    "religions.tsv": [HEADER.join("\t"), ["faith", "Faith", "unknown", "", "", "", ""].join("\t")]
      .join("\n") + "\n",
  });
  const plan = planDedication(dir);

  it("names only the rows the rule claims that are not already dedicated", () => {
    expect(plan.files.map((f) => f.file)).toEqual(["battles.tsv"]);
    expect(plan.files[0].pending.map((p) => p.id)).toEqual(["plain", "cited"]);
    expect(plan.pending).toBe(2);
  });

  it("counts the claimed set independently of what still needs writing", () => {
    // `done` is claimed by the rule and already CC0-1.0 — in the set, not in the plan.
    expect(plan.claimed).toBe(3);
    expect(plan.alreadyDedicated).toBe(1);
  });

  it("never plans a row the rule rejects", () => {
    const planned = plan.files.flatMap((f) => f.pending.map((p) => p.id));
    for (const id of ["anchored", "foreign", "upstream", "faith"]) {
      expect(planned).not.toContain(id);
    }
  });

  it("reports what the dedication replaces, so a surprise value is visible", () => {
    expect(plan.replacing).toEqual({ unknown: 2 });
    expect(plan.license).toBe(ORIGINAL_WORK_LICENSE);
    expect(summarise(plan)).toContain("2 to dedicate CC0-1.0");
  });
});

describe("applyDedication", () => {
  it("changes the licence cell of the claimed rows and no other byte", () => {
    const before = corpusText();
    const dir = fixture({ "battles.tsv": before });
    applyDedication(dir, planDedication(dir));
    const after = fs.readFileSync(path.join(dir, "battles.tsv"), "utf8");

    const beforeLines = before.split("\n");
    const afterLines = after.split("\n");
    expect(afterLines).toHaveLength(beforeLines.length);
    const moved = afterLines
      .map((line, i) => (line === beforeLines[i] ? null : i))
      .filter((i): i is number => i !== null);
    // Rows 1 and 2 are `plain` and `cited`; the header, the three rejected rows,
    // the already-dedicated row and the trailing blank are byte-identical.
    expect(moved).toEqual([1, 2]);
    for (const i of moved) {
      const b = beforeLines[i].split("\t");
      const a = afterLines[i].split("\t");
      expect(a.filter((cell, j) => cell !== b[j])).toEqual([ORIGINAL_WORK_LICENSE]);
    }
  });

  it("preserves a CRLF corpus's line endings exactly", () => {
    const dir = fixture({ "battles.tsv": corpusText("\r\n") });
    applyDedication(dir, planDedication(dir));
    const after = fs.readFileSync(path.join(dir, "battles.tsv"), "utf8");
    expect(after.split("\r\n")).toHaveLength(corpusText("\r\n").split("\r\n").length);
    expect(after).not.toMatch(/[^\r]\n/);
    expect(after).toContain(`plain\tPlain\t${ORIGINAL_WORK_LICENSE}`);
  });

  it("is idempotent — a second run has nothing to do", () => {
    const dir = fixture({ "battles.tsv": corpusText() });
    runDedication(dir);
    const once = fs.readFileSync(path.join(dir, "battles.tsv"), "utf8");
    const second = planDedication(dir);
    expect(second.pending).toBe(0);
    expect(second.files).toEqual([]);
    expect(second.alreadyDedicated).toBe(3);
    runDedication(dir);
    expect(fs.readFileSync(path.join(dir, "battles.tsv"), "utf8")).toBe(once);
  });

  it("leaves the derivation's answer unchanged — the rule is blind to the licence", () => {
    const dir = fixture({ "battles.tsv": corpusText() });
    const claimedBefore = planDedication(dir).claimed;
    runDedication(dir);
    expect(planDedication(dir).claimed).toBe(claimedBefore);
  });

  it("refuses a lexicons directory that is a generated store export", () => {
    const dir = fixture({ "battles.tsv": corpusText() });
    fs.writeFileSync(path.join(dir, STORE_EXPORT_MANIFEST), "{}", "utf8");
    expect(() => assertWritableLexicons(dir)).toThrow(/Wikibase is the write authority/);
    expect(() => runDedication(dir)).toThrow(/generated store export/);
    // And it refused before writing anything.
    expect(fs.readFileSync(path.join(dir, "battles.tsv"), "utf8")).toBe(corpusText());
  });
});

describe("the live corpus after the dedication", () => {
  it("has nothing left to dedicate — every originally-authored row carries CC0-1.0", () => {
    const plan = planDedication(LEXICONS_DIR);
    expect(plan.pending).toBe(0);
    expect(plan.claimed).toBe(1965);
    expect(plan.alreadyDedicated).toBe(1965);
  });

  it("moved only the derived set: the rows outside it hold their own licences", () => {
    // The failure mode this story exists to avoid is a file-level assignment
    // sweeping up upstream-sourced rows. 13 of the 16 affected canonical node types
    // are mixed, so these totals are what a `LICENSE_BY_FILE` entry would have
    // destroyed: 14,343 CC-BY-4.0 and the 2,042 Wikidata-anchored CC0-1.0 rows the
    // backfill had already resolved, plus the 578 that stay fail-closed.
    const inside: Record<string, number> = {};
    const outside: Record<string, number> = {};
    for (const { file } of nodeFiles()) {
      const filePath = path.join(LEXICONS_DIR, file);
      if (!fs.existsSync(filePath)) continue;
      const lines = fs
        .readFileSync(filePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.trim() !== "");
      const header = lines[0].split("\t");
      for (const line of lines.slice(1)) {
        const cells = line.split("\t");
        const row = Object.fromEntries(header.map((column, i) => [column, cells[i] ?? ""]));
        const license = (row["license"] ?? "").trim() || "(unstamped)";
        const bucket = isOriginalWork(row, file) ? inside : outside;
        bucket[license] = (bucket[license] ?? 0) + 1;
      }
    }
    expect(inside).toEqual({ "CC0-1.0": 1965 });
    expect(outside).toEqual({ "CC0-1.0": 2042, "CC-BY-4.0": 14343, unknown: 578 });
  });
});
