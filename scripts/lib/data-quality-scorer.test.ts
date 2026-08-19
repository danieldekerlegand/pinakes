import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  computeCoverage,
  buildCoverageReport,
  generateDataQualityReport,
  computeCorpusTiers,
  buildCorpusTierReport,
  buildLicenseComposition,
  computeLicenseComposition,
  licenseTierOf,
  unknownLicenseRows,
  ROADMAP_TARGETS,
} from "./data-quality-scorer";
import { ALL_TRUST_TIERS } from "@contracts/trust-tier";
import { STORED_LICENSE_TIERS } from "@contracts/egress-policy";

const LEXICONS_DIR = path.resolve(import.meta.dirname, "../../data/source/lexicons");
const COMMITTED_REPORT = path.resolve(import.meta.dirname, "../../docs/reference/coverage-report.json");
const COMMITTED_TIER_REPORT = path.resolve(
  import.meta.dirname,
  "../../docs/reference/corpus-tier-report.json",
);

describe("computeCoverage (pure)", () => {
  it("flags a domain over its target as met with % > 100", () => {
    const report = computeCoverage({ "civilizations.tsv": 170 });
    const civ = report.domains.find((d) => d.domain === "civilizations");
    expect(civ).toBeDefined();
    expect(civ!.met).toBe(true);
    expect(civ!.actual).toBe(170);
    // percentOfTarget is rounded to 3 decimals: 170/150 = 1.1333… -> 1.133
    expect(civ!.percentOfTarget).toBe(1.133);
  });

  it("flags a domain under its target as not met and lists it in underTarget", () => {
    const report = computeCoverage({ "language-range-polygons.tsv": 133 });
    const poly = report.domains.find((d) => d.domain === "language-range-polygons");
    expect(poly!.met).toBe(false);
    expect(report.underTarget).toContain("language-range-polygons");
    expect(report.allMet).toBe(false);
  });

  it("treats a missing/uncounted domain as 0 actual (under target)", () => {
    const report = computeCoverage({});
    expect(report.domainsMet).toBe(0);
    expect(report.domainsUnderTarget).toBe(ROADMAP_TARGETS.length);
    expect(report.allMet).toBe(false);
    for (const d of report.domains) expect(d.actual).toBe(0);
  });

  it("a domain exactly at target counts as met (>=, not >)", () => {
    const report = computeCoverage({ "cuisines.tsv": 80 });
    expect(report.domains.find((d) => d.domain === "cuisines")!.met).toBe(true);
  });

  it("domainsMet + domainsUnderTarget always equals the target count", () => {
    const report = computeCoverage({ "civilizations.tsv": 170, "cuisines.tsv": 10 });
    expect(report.domainsMet + report.domainsUnderTarget).toBe(ROADMAP_TARGETS.length);
  });
});

describe("coverage against the live corpus", () => {
  it("the committed docs/reference/coverage-report.json matches a fresh build of the live corpus", () => {
    const fresh = buildCoverageReport(LEXICONS_DIR);
    const committed = JSON.parse(fs.readFileSync(COMMITTED_REPORT, "utf-8"));
    expect(committed).toEqual(fresh);
  });

  it("every tracked target file exists in data/source/lexicons/", () => {
    for (const t of ROADMAP_TARGETS) {
      expect(fs.existsSync(path.join(LEXICONS_DIR, t.file))).toBe(true);
    }
  });

  it("generateDataQualityReport surfaces the coverage section", () => {
    const report = generateDataQualityReport();
    expect(report.coverage).toBeDefined();
    expect(report.coverage.domains.length).toBe(ROADMAP_TARGETS.length);
    // Coverage row counts agree with the per-file scores in the same report.
    for (const d of report.coverage.domains) {
      const file = report.files.find((f) => f.file === d.file);
      if (file) expect(d.actual).toBe(file.rowCount);
    }
  });
});

describe("computeCorpusTiers (pure)", () => {
  const header = ["id", "name", "wikidata_qid", "source_url", "confidence"];

  it("auto-admits a QID-anchored + reference-backed row, quarantines the rest", () => {
    const report = computeCorpusTiers([
      {
        file: "t.tsv",
        node: "place",
        header,
        rows: [
          ["a", "A", "Q1", "https://x.test", "0.9"], // qid + url -> auto-admitted
          ["b", "B", "Q2", "", "0.8"], // qid, no url -> quarantine
          ["c", "C", "", "https://y.test", "0.8"], // url, no qid -> quarantine
          ["d", "D", "", "", ""], // bare -> quarantine
        ],
      },
    ]);
    const auto = report.byTier.find((b) => b.tier === "auto-admitted")!;
    const quar = report.byTier.find((b) => b.tier === "quarantine")!;
    expect(auto.nodeRows).toBe(1);
    expect(auto.fullyProvenanced).toBe(1);
    expect(quar.nodeRows).toBe(3);
    expect(report.totalNodeRows).toBe(4);
    expect(report.autoAdmissionReadyRate).toBe(0.25);
    expect(report.graphTier).toBe("curated");
  });

  it("normalises a 0–100 confidence scale into avgConfidence", () => {
    const report = computeCorpusTiers([
      {
        file: "t.tsv",
        node: "place",
        header,
        rows: [["a", "A", "Q1", "https://x.test", "90"]],
      },
    ]);
    expect(report.byTier.find((b) => b.tier === "auto-admitted")!.avgConfidence).toBe(0.9);
  });

  it("emits a bucket for every tier in ALL_TRUST_TIERS order", () => {
    const report = computeCorpusTiers([]);
    expect(report.byTier.map((b) => b.tier)).toEqual([...ALL_TRUST_TIERS]);
    expect(report.totalNodeRows).toBe(0);
    expect(report.autoAdmissionReadyRate).toBe(0);
  });
});

describe("corpus tiers against the live corpus", () => {
  it("the committed docs/reference/corpus-tier-report.json matches a fresh build", () => {
    const fresh = buildCorpusTierReport(LEXICONS_DIR);
    const committed = JSON.parse(fs.readFileSync(COMMITTED_TIER_REPORT, "utf-8"));
    expect(committed).toEqual(fresh);
  });

  it("discloses the corpus's synthetic fraction, and it is zero", () => {
    const report = buildCorpusTierReport(LEXICONS_DIR);
    // Generated-world rows land in the graph corpus under the `synthetic` tier
    // and never in `data/source/lexicons/*.tsv`, so the disclosure doubles as a
    // leak detector: a non-zero count here means containment failed upstream.
    expect(report.containment.byTier.map((b) => b.tier)).toEqual([
      "personal",
      "synthetic",
    ]);
    expect(report.containment.containedNodeRows).toBe(0);
    expect(report.containment.syntheticFraction).toBe(0);
  });

  it("counts a contained-tier row when one is present", () => {
    const report = computeCorpusTiers([
      {
        file: "languages.tsv",
        node: "language",
        header: ["wikidata_qid", "source_url", "confidence", "source"],
        rows: [
          ["Q150", "https://www.wikidata.org/wiki/Q150", "0.9", "pinakes"],
          ["", "insimul:world:w-laterre", "0.6", "insimul"],
        ],
      },
    ]);

    expect(report.containment.containedNodeRows).toBe(1);
    expect(report.containment.byTier).toEqual([
      { tier: "personal", nodeRows: 0 },
      { tier: "synthetic", nodeRows: 1 },
    ]);
    expect(report.containment.syntheticFraction).toBe(0.5);
    // The readiness axis still classifies every row — containment is reported
    // beside `byTier`, it does not remove rows from it.
    const summed = report.byTier.reduce((s, b) => s + b.nodeRows, 0);
    expect(summed).toBe(report.totalNodeRows);
  });

  it("generateDataQualityReport surfaces the tierComposition section", () => {
    const report = generateDataQualityReport();
    expect(report.tierComposition).toBeDefined();
    expect(report.tierComposition.graphTier).toBe("curated");
    // Every node row is classified into exactly one tier.
    const summed = report.tierComposition.byTier.reduce((s, b) => s + b.nodeRows, 0);
    expect(summed).toBe(report.tierComposition.totalNodeRows);
    expect(report.tierComposition.totalNodeRows).toBeGreaterThan(0);
  });
});

describe("licence-tier composition (pure)", () => {
  it("classifies a stored SPDX value into its admission partition", () => {
    expect(licenseTierOf("CC0-1.0")).toBe("core");
    expect(licenseTierOf("CC-BY-4.0")).toBe("core");
    expect(licenseTierOf("CC-BY-SA-3.0")).toBe("share-alike");
    expect(licenseTierOf("CC-BY-NC-SA-4.0")).toBe("non-commercial");
    expect(licenseTierOf("")).toBe("unstamped");
    expect(licenseTierOf("   ")).toBe("unstamped");
    // Fail-closed: the sentinel a row carries until a human verifies its source,
    // and anything the vocabulary does not recognise, both land in `unknown`.
    expect(licenseTierOf("unknown")).toBe("unknown");
    expect(licenseTierOf("MIT")).toBe("unknown");
    expect(licenseTierOf('["cmn"]')).toBe("unknown");
  });

  it("counts every row, including files that store no licence at all", () => {
    const composition = computeLicenseComposition([
      {
        header: ["id", "license"],
        rows: [["a", "CC-BY-4.0"], ["b", "CC-BY-SA-4.0"], ["c", "unknown"], ["d", ""]],
      },
      // No `license` column — its rows are unstamped, not skipped.
      { header: ["id", "name"], rows: [["e", "one"], ["f", "two"]] },
    ]);
    expect(composition.totalRows).toBe(6);
    expect(composition.byTier).toEqual([
      { tier: "core", rows: 1 },
      { tier: "share-alike", rows: 1 },
      { tier: "non-commercial", rows: 0 },
      { tier: "unstamped", rows: 3 },
      { tier: "unknown", rows: 1 },
    ]);
    expect(composition.unregistered).toEqual([{ license: "unknown", rows: 1 }]);
  });

  it("emits a bucket per stored tier in admission order, even when empty", () => {
    const composition = computeLicenseComposition([]);
    expect(composition.byTier.map((b) => b.tier)).toEqual([...STORED_LICENSE_TIERS]);
    expect(composition.totalRows).toBe(0);
    expect(composition.unregistered).toEqual([]);
  });

  it("names the unregistered values most-frequent first, ties by value", () => {
    const composition = computeLicenseComposition([
      {
        header: ["license"],
        rows: [["MIT"], ["MIT"], ["zzz"], ["aaa"], ["unknown"], ["unknown"], ["unknown"]],
      },
    ]);
    expect(composition.unregistered).toEqual([
      { license: "unknown", rows: 3 },
      { license: "MIT", rows: 2 },
      { license: "aaa", rows: 1 },
      { license: "zzz", rows: 1 },
    ]);
  });
});

describe("licence tiers against the live corpus", () => {
  it("the committed tier report carries the live licence composition", () => {
    const committed = JSON.parse(fs.readFileSync(COMMITTED_TIER_REPORT, "utf-8"));
    expect(committed.licenseComposition).toEqual(buildLicenseComposition(LEXICONS_DIR));
  });

  it("no unknown-licence growth: the ratchet 113 US-3 set on the Phase-B corpus", () => {
    // 133,426 is the count on `main` *before* the Phase-B run — measured, not
    // assumed — and the run left it exactly there: Glottolog, Grambank,
    // Concepticon and the Glottography ranges all landed CC-BY-4.0, so the whole
    // +15,951 rows went to `core`. A rise here means a source was ingested
    // without a verified licence (113 US-3 AC2): register its SPDX id in the
    // engine's schema/license_class.py and stamp the rows, or withdraw the ingest.
    const composition = buildLicenseComposition(LEXICONS_DIR);
    expect(unknownLicenseRows(composition)).toBeLessThanOrEqual(133426);
  });

  it("the Phase-B acquisitions all landed in the permissive core", () => {
    const composition = buildLicenseComposition(LEXICONS_DIR);
    const rowsFor = (tier: string) =>
      composition.byTier.find((b) => b.tier === tier)!.rows;
    // The share-alike overlay is the 7 curated CC-BY-SA rows that predate the run:
    // DBpedia's CC-BY-SA-3.0 influence pull landed 0 rows in the corpus
    // (engine/docs/dbpedia-influence-reconciliation.md), so nothing grew it, and
    // no non-commercial source has ever been admitted.
    expect(rowsFor("core")).toBeGreaterThanOrEqual(21539);
    expect(rowsFor("share-alike")).toBe(7);
    expect(rowsFor("non-commercial")).toBe(0);
  });
});
