import { describe, it, expect } from "vitest";
import {
  classifyTrustTier,
  ALL_TRUST_TIERS,
  TRUST_TIER_META,
  trustTierMeta,
  PINAKES_SOURCE,
  CONTAINED_TRUST_TIERS,
  PERSONAL_SOURCES,
  classifyContainedTier,
  isContainedSource,
  isPersonalSource,
  isSyntheticSource,
} from "./trust-tier";

describe("classifyTrustTier — parity with Python tiers.classify_tier", () => {
  it("an inferred:<linker> source wins over everything", () => {
    expect(
      classifyTrustTier({
        source: "inferred:named_in",
        wikidataQid: "Q42",
        sourceUrl: "https://example.org",
      }),
    ).toBe("inferred");
    // even mixed with a pinakes token, inferred takes precedence
    expect(
      classifyTrustTier({ source: "inferred:hub;pinakes" }),
    ).toBe("inferred");
  });

  it("a pinakes source is curated even with a QID + citation", () => {
    expect(
      classifyTrustTier({
        source: PINAKES_SOURCE,
        wikidataQid: "Q1",
        sourceUrl: "https://example.org",
      }),
    ).toBe("curated");
    // merge-joined multi-source token still resolves curated
    expect(classifyTrustTier({ source: "pinakes;wikidata" })).toBe(
      "curated",
    );
  });

  it("a node auto-admits only when QID-anchored AND reference-backed", () => {
    expect(
      classifyTrustTier({
        source: "wikidata",
        wikidataQid: "Q7",
        sourceUrl: "https://www.wikidata.org/wiki/Q7",
      }),
    ).toBe("auto-admitted");
  });

  it("a node with a QID but no citation quarantines", () => {
    expect(classifyTrustTier({ source: "wikidata", wikidataQid: "Q7" })).toBe(
      "quarantine",
    );
  });

  it("a node with a citation but no QID quarantines", () => {
    expect(
      classifyTrustTier({ source: "html", sourceUrl: "https://example.org" }),
    ).toBe("quarantine");
  });

  it("an edge auto-admits on a citation alone (no QID column)", () => {
    expect(
      classifyTrustTier({
        source: "wikidata",
        sourceUrl: "https://example.org",
        isEdge: true,
      }),
    ).toBe("auto-admitted");
    expect(classifyTrustTier({ source: "wikidata", isEdge: true })).toBe(
      "quarantine",
    );
  });

  it("blank / whitespace provenance quarantines a node", () => {
    expect(classifyTrustTier({})).toBe("quarantine");
    expect(
      classifyTrustTier({ source: "  ", wikidataQid: "  ", sourceUrl: " " }),
    ).toBe("quarantine");
  });
});

describe("trust tier metadata", () => {
  it("ALL_TRUST_TIERS is ordered most-to-least trusted and matches meta order", () => {
    expect(ALL_TRUST_TIERS).toEqual([
      "curated",
      "auto-admitted",
      "quarantine",
      "inferred",
    ]);
    const orders = ALL_TRUST_TIERS.map((t) => TRUST_TIER_META[t].order);
    expect(orders).toEqual([0, 1, 2, 3]);
  });

  it("every tier has a label + description", () => {
    for (const tier of ALL_TRUST_TIERS) {
      const meta = trustTierMeta(tier);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
      expect(meta.tier).toBe(tier);
    }
  });
});

describe("contained tiers (the containment partitions)", () => {
  it("CONTAINED_TRUST_TIERS mirrors tiers.CONTAINED_TIERS, in order", () => {
    expect(CONTAINED_TRUST_TIERS).toEqual(["personal", "synthetic"]);
    // Orthogonal to the trust axis, never a rung on it.
    for (const tier of CONTAINED_TRUST_TIERS) {
      expect(ALL_TRUST_TIERS).not.toContain(tier as unknown as string);
    }
  });

  it("classifies a generated-world source as synthetic", () => {
    expect(classifyContainedTier("insimul")).toBe("synthetic");
    expect(isSyntheticSource("insimul")).toBe(true);
    expect(isContainedSource("insimul")).toBe(true);
  });

  it("reads a merged, `;`-joined source the way classify_tier does", () => {
    expect(classifyContainedTier("pinakes;insimul")).toBe("synthetic");
    expect(isContainedSource(" insimul ; wikidata ")).toBe(true);
  });

  it("ordinary provenance is not contained", () => {
    for (const source of ["pinakes", "wikidata", "inferred:named_in", "", null]) {
      expect(classifyContainedTier(source)).toBeNull();
      expect(isContainedSource(source)).toBe(false);
    }
    // A source that merely *mentions* a contained one is not a token match.
    expect(isContainedSource("insimulacrum")).toBe(false);
  });

  it("pinakes bundles no personal-tier producer", () => {
    expect(PERSONAL_SOURCES).toEqual([]);
    expect(isPersonalSource("anything")).toBe(false);
  });
});
