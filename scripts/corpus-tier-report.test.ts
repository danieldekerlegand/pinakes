import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  checkUnknownLicenseRatchet,
  committedLicenseComposition,
  countUnknownLicenseRows,
  renderMarkdown,
  buildReport,
} from "./corpus-tier-report";
import type { CorpusLicenseComposition } from "./lib/data-quality-scorer";

const LEXICONS_DIR = path.resolve(import.meta.dirname, "../data/source/lexicons");
const COMMITTED_MD = path.resolve(
  import.meta.dirname,
  "../docs/explanation/corpus-tier-report.md",
);

/** A composition with the given unknown-tier rows and the values behind them. */
function composition(
  unknown: number,
  unregistered: Array<{ license: string; rows: number }> = [],
): CorpusLicenseComposition {
  return {
    totalRows: unknown + 10,
    byTier: [
      { tier: "core", rows: 10 },
      { tier: "share-alike", rows: 0 },
      { tier: "non-commercial", rows: 0 },
      { tier: "unstamped", rows: 0 },
      { tier: "unknown", rows: unknown },
    ],
    unregistered,
  };
}

describe("checkUnknownLicenseRatchet", () => {
  it("passes when the unknown count holds", () => {
    expect(checkUnknownLicenseRatchet(composition(5), composition(5))).toBeNull();
  });

  it("passes when the unknown count falls (curation is always welcome)", () => {
    expect(checkUnknownLicenseRatchet(composition(5), composition(2))).toBeNull();
  });

  it("refuses growth and names the licence value that grew", () => {
    const refusal = checkUnknownLicenseRatchet(
      composition(5, [{ license: "unknown", rows: 5 }]),
      composition(9, [
        { license: "unknown", rows: 5 },
        { license: "ODbL-1.0", rows: 4 },
      ]),
    );
    expect(refusal).not.toBeNull();
    expect(refusal).toContain("5 → 9");
    expect(refusal).toContain("+4");
    expect(refusal).toContain("ODbL-1.0 (0 → 4)");
  });

  it("refuses growth in an existing value too, not just a new one", () => {
    const refusal = checkUnknownLicenseRatchet(
      composition(5, [{ license: "unknown", rows: 5 }]),
      composition(8, [{ license: "unknown", rows: 8 }]),
    );
    expect(refusal).toContain("unknown (5 → 8)");
  });

  it("ratchets nothing against a snapshot that predates the field", () => {
    expect(checkUnknownLicenseRatchet(undefined, composition(9999))).toBeNull();
  });
});

describe("committedLicenseComposition", () => {
  it("reads the field out of the committed snapshot", () => {
    const read = committedLicenseComposition();
    expect(read).toBeDefined();
    expect(read!.byTier.map((b) => b.tier)).toEqual([
      "core",
      "share-alike",
      "non-commercial",
      "unstamped",
      "unknown",
    ]);
  });

  it("is undefined for a snapshot with no licence composition", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tier-report-"));
    const file = path.join(dir, "old-report.json");
    fs.writeFileSync(file, JSON.stringify({ totalNodeRows: 3 }), "utf-8");
    expect(committedLicenseComposition(file)).toBeUndefined();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("the committed report against the live corpus", () => {
  it("the committed markdown matches a fresh render", () => {
    const fresh = renderMarkdown(
      buildReport(LEXICONS_DIR),
      countUnknownLicenseRows(LEXICONS_DIR),
    );
    expect(fs.readFileSync(COMMITTED_MD, "utf-8")).toBe(fresh);
  });

  it("the rendered markdown states the licence-tier composition", () => {
    const md = fs.readFileSync(COMMITTED_MD, "utf-8");
    expect(md).toContain("## Licence-tier composition");
    expect(md).toContain("Permissive core");
    expect(md).toContain("Share-alike overlay");
    expect(md).toContain("Non-commercial");
    expect(md).toContain("Unknown (fail-closed)");
  });
});
