import { describe, expect, it } from "vitest";
import { Etymologies } from "./etymology";

const relation = (source: string, target: string, relationType = "derived_from") => {
  const [[sourceWord, sourceLanguage], [targetWord, targetLanguage]] = [source.split("/"), target.split("/")];
  return { sourceWord, sourceLanguage, targetWord, targetLanguage, relationType };
};
const words = new Etymologies([
  relation("demokratia/grc", "democratia/lat"),
  relation("demokratia/grc", "democracy/eng", "borrowed_from"),
  relation("democratia/lat", "democracy/eng"),
  relation("democratia/lat", "démocratie/fra"),
  relation("wæter/ang", "water/eng"),
  relation("wæter/ang", "water/eng", "etymology"),
  relation("water/eng", "water/nld", "cognate"),
  relation("water/nld", "water/eng", "cognate"),
  relation("petit déjeuner/fra", "breakfast/eng", "calque"),
  relation("a/x", "b/x"),
  relation("b/x", "a/x"),
]);

describe("a word's family", () => {
  it("goes back to the oldest form, by the long way where there is one", () => {
    const { origins, sisters } = words.trace("democracy")!;
    expect(origins.map((way) => way.map(({ word, relation }) => [word, relation]))).toEqual([
      [["demokratia", null], ["democratia", "derived_from"], ["democracy", "derived_from"]],
    ]);
    expect(sisters.map(({ from, words }) => [from.word, words.map(({ word }) => word)])).toEqual([["democratia", ["démocratie"]]]);
  });

  it("is found from the younger word as from the older", () => {
    expect(words.trace("water", "eng")!.origins[0][0].word).toBe("wæter");
    expect(words.trace("wæter")!.descendants).toEqual([{ word: "water", language: "eng" }]);
  });

  it("gives a calque no direction, since some are recorded backwards", () => {
    const { calques, origins } = words.trace("breakfast")!;
    expect(calques).toEqual([{ word: "petit déjeuner", language: "fra" }]);
    expect(origins).toEqual([]);
  });

  it("gives a relation once, however often it is recorded", () => {
    const { cognates, origins, elsewhere } = words.trace("water", "eng")!;
    expect(cognates).toEqual([{ word: "water", language: "nld" }]);
    expect(origins).toHaveLength(1);
    expect(elsewhere).toEqual([{ word: "water", language: "nld" }]);
  });

  it("does not need the accents, and ends where the data runs in a ring", () => {
    expect(words.trace("Democratie")!.word.word).toBe("démocratie");
    expect(words.trace("a")!.origins).toHaveLength(1);
    expect(words.trace("nothing")).toBeNull();
  });

  it("gives the longest way back of a word in a text", () => {
    expect(words.wayBack("Democracy", "eng")!.map(({ language }) => language)).toEqual(["grc", "lat", "eng"]);
    expect(words.wayBack("water", "nld")).toBeNull();
    expect(words.languages()[0].language).toBe("eng");
  });
});
