import { describe, expect, it } from "vitest";
import { INTERACTION_COLORS, MYTHOLOGY_COLORS, REGION_COLORS, kindColor, kindIn } from "./color-theme";

describe("kindIn", () => {
  it("takes the longest name that fits", () => {
    expect(kindIn(REGION_COLORS, "Southeast Asia")).toBe("Southeast Asia");
    expect(kindIn(REGION_COLORS, "Yunnan, East Asia")).toBe("East Asia");
  });
  it("draws what no table names in gray", () => {
    expect(kindIn(MYTHOLOGY_COLORS, "")).toBeUndefined();
    expect(kindColor(MYTHOLOGY_COLORS, "yoruba")).toBe(INTERACTION_COLORS.defaultFallback);
  });
});
