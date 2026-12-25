import { describe, it, expect } from "vitest";
import { toggleFacetValue, buildSearchUrl, describeHit } from "./search-facets";

describe("toggleFacetValue", () => {
  it("adds a value when absent", () => {
    expect(toggleFacetValue([], "language")).toEqual(["language"]);
    expect(toggleFacetValue(["battle"], "language")).toEqual(["battle", "language"]);
  });

  it("removes a value when present", () => {
    expect(toggleFacetValue(["language", "battle"], "language")).toEqual(["battle"]);
  });

  it("does not mutate the input array", () => {
    const active = ["language"];
    toggleFacetValue(active, "battle");
    expect(active).toEqual(["language"]);
  });
});

describe("buildSearchUrl", () => {
  it("encodes the query", () => {
    expect(buildSearchUrl("a b")).toBe("/api/search?q=a+b");
  });

  it("appends types and sources params", () => {
    expect(
      buildSearchUrl("x", { entityTypes: ["language", "battle"], sources: ["graph"] }),
    ).toBe("/api/search?q=x&types=language%2Cbattle&sources=graph");
  });

  it("omits empty facet dimensions", () => {
    expect(buildSearchUrl("x", { entityTypes: [] })).toBe("/api/search?q=x");
  });
});

describe("describeHit", () => {
  const about = (id: string, entityType: string, description: string) => describeHit({ id, entityType, description });
  it("leaves out ids and codes, and reads years and directions", () => {
    expect(about("lat", "language", "lat")).toBe("");
    expect(about("lat-classical", "language", "Lingua Latina — lat-classical")).toBe("Lingua Latina");
    expect(about("ws_001", "writing-system", "alphabet — LTR — Italy")).toBe("Alphabet, written left to right, Italy");
    expect(about("battle-cannae", "battle", "Second Punic War — -216")).toBe("Second Punic War, 216 BCE");
    expect(about("cuneiform", "writing-system", " —  — ")).toBe("");
  });
});
