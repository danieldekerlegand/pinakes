import { describe, expect, it } from "vitest";
import { factValues, kinTerm } from "./plain-values";

describe("kinTerm", () => {
  it("spells out who is meant", () => {
    expect(kinTerm("MB", "mama")).toBe("mother's brother: mama");
    expect(kinTerm("aunt", "tante/moster/faster")).toBe("aunt: tante or moster or faster");
    expect(kinTerm("cousin", "cousin")).toBe("cousin");
  });
  it("leaves out notes on the system", () => {
    expect(kinTerm("cross_gen_skewing", "yes")).toBe("");
    expect(kinTerm("MB", "spouse_father_equiv")).toBe("");
    expect(kinTerm("mother", "mother_term")).toBe("");
    expect(kinTerm("cross_cousin", "ngalyji/spouse_class")).toBe("child of a father's sister or a mother's brother: ngalyji");
  });
});

describe("factValues", () => {
  it("reads the kin terms of a record", () => {
    expect(factValues({ label: "Words for kin", values: ["mother: anya, MB: merged_down, uncle: nagybácsi"] })).toEqual(["mother: anya", "uncle: nagybácsi"]);
  });
  it("says numbers, countries and rules in words", () => {
    expect(factValues({ label: "People", values: ["60000000"] })).toEqual(["60,000,000"]);
    expect(factValues({ label: "Countries", values: ["IT"] })).toEqual(["Italy"]);
    expect(factValues({ label: "Descent", values: ["patrilineal"] })).toEqual(["through the father"]);
  });
});
