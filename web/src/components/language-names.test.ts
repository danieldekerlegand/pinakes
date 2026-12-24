import { describe, expect, it } from "vitest";
import { unmatchedName } from "./language-names";

describe("unmatchedName", () => {
  it.each([
    ["ancient-greek", "Ancient Greek"],
    ["na-dené", "Na Dené"],
    ["fas", "Persian"],
    ["ja", "Japanese"],
    ["qqz", "qqz"],
    ["Afroasiatic (speculative)", "Afroasiatic (speculative)"],
  ])("reads %s as %s", (ref, name) => expect(unmatchedName(ref)).toBe(name));
});
