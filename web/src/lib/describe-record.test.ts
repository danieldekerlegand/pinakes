import { describe, expect, it } from "vitest";
import { describeRecord } from "./describe-record";

const link = (label: string, name: string, total = 1) => ({ label, total, items: [{ domain: "x", id: name, name }] });

describe("describeRecord", () => {
  it("says what a language is and where", () => {
    expect(describeRecord({ domain: "language", facts: [{ label: "Status", values: ["extinct"] }], links: [link("Language family", "Italic")] })).toBe("An extinct language of the Italic branch.");
    expect(describeRecord({ domain: "language", facts: [{ label: "Countries", values: ["AU", "GB"] }], links: [link("Language family", "Germanic")] })).toBe("A language of the Germanic branch, recorded in 2 countries.");
  });
  it("counts what a family holds", () =>
    expect(describeRecord({ domain: "language-family", facts: [], links: [link("Parent language family", "Indo-European"), link("Languages", "Latin", 4), link("Branch", "Sabellic")] })).toBe("A branch of Indo-European, with 4 languages and 1 branch."));
  it("says where a script came from and what it writes", () =>
    expect(describeRecord({ domain: "writing-system", facts: [{ label: "Kind", values: ["alphabet"] }], links: [link("Derived from", "Etruscan"), link("Languages", "Latin", 740)] })).toBe("An alphabet that grew out of Etruscan, used to write 740 languages in the atlas."));
  it("says nothing where nothing is known", () => {
    expect(describeRecord({ domain: "language", facts: [], links: [] })).toBeNull();
    expect(describeRecord({ domain: "deity", facts: [], links: [] })).toBeNull();
  });
});
