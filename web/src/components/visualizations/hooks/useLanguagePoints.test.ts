import { expect, test } from "vitest";
import type { Language } from "@contracts/types";
import { languagePoints, pointsIn } from "./useLanguagePoints";
import { matchSides } from "./useSplitScreen";
import type { LanguageRangeFeature } from "../../../lib/visualization/geospatial-types";

const at = (id: string, more: Partial<Language> = {}) => ({ id, name: id, familyId: "f", coordinates: { lat: 1, lng: 2 }, ...more }) as Language;
const area = { properties: { languageId: "mapped" } } as LanguageRangeFeature;

test("a language is a dot only when it has a place and no published area", () => {
  const points = languagePoints([at("mapped"), at("nowhere", { coordinates: null }), at("dot")], new Map([["f", "Family"]]), [area]);
  expect(points.map((p) => [p.properties.languageId, p.properties.familyName, p.geometry])).toEqual([
    ["dot", "Family", { type: "Point", coordinates: [2, 1] }],
  ]);
});

test("a dot shows in its own years, and an undated one in the present only", () => {
  const points = languagePoints([at("old", { timeOrigin: "-3100", timeEnd: "-500" }), at("undated")], new Map(), []);
  const shown = (year: number) => pointsIn(points, year).map((p) => p.properties.languageId);
  expect([shown(-1000), shown(1000), shown(2020)]).toEqual([["old"], [], ["undated"]]);
});

test("a layer turned on or off for the map changes both sides, and a side's own choice stays", () => {
  const sides = { leftLayers: new Set(["civilizations"] as const), rightLayers: new Set(["language-ranges"] as const) };
  const lists = (shown: Parameters<typeof matchSides>[1]) => {
    const { leftLayers, rightLayers } = matchSides(sides, shown);
    return [[...leftLayers], [...rightLayers]];
  };
  expect(lists(["civilizations", "language-ranges"])).toEqual([["civilizations"], ["language-ranges"]]);
  expect(lists(["civilizations"])).toEqual([["civilizations"], []]);
  expect(lists(["civilizations", "language-ranges", "language-range-polygons"])).toEqual([
    ["civilizations", "language-range-polygons"], ["language-ranges", "language-range-polygons"],
  ]);
});
