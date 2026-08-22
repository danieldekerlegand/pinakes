import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildLineageCoverage } from "./lineage-coverage-report";

describe("cross-domain lineage coverage", () => {
  it("is pinned to the deterministic committed report", () => {
    const reportPath = path.resolve(process.cwd(), "docs/reference/cross-domain-lineage-coverage.json");
    expect(buildLineageCoverage()).toEqual(JSON.parse(fs.readFileSync(reportPath, "utf8")));
  });

  it("counts the canonical relationship vocabulary and explicit domain pairs", () => {
    const report = buildLineageCoverage();
    expect(report.totals.edges).toBe(95);
    expect(report.schema.relationshipVocabulary).toEqual(["DESCENDS_FROM", "INFLUENCED_BY", "DERIVED_FROM"]);
    expect(report.crossDomainEdges["cuisine->language"]).toBe(0);
    expect(report.target.minimumCrossDomainEdges).toBeGreaterThan(0);
    expect(report.edgeTypes.DESCENDS_FROM).toBeGreaterThan(0);
  });
});
