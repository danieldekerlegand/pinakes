import { describe, expect, it } from "vitest";
import { acrossView, landsAt, sitesAround, stoodIn, toward, type AtlasFeature } from "./around";

const ROME = { lat: 41.9, lng: 12.5 };
const site = (siteId: string, lat: number, lng: number, start: number | null = -500, end: number | null = 500): AtlasFeature =>
  ({ geometry: { type: "Point", coordinates: [lng, lat] }, properties: { siteId, name: siteId, timePeriod: { start, end } } });
const land = (civilizationId: string, west: number, east: number): AtlasFeature => ({
  geometry: { type: "Polygon", coordinates: [[[west, 30], [east, 30], [east, 50], [west, 50], [west, 30]]] },
  properties: { civilizationId, name: civilizationId, timePeriod: { start: -27, end: 476 } },
});

const sitesNear = (...args: Parameters<typeof sitesAround>) => sitesAround(...args).sites;

describe("sitesAround", () => {
  it("puts the nearest first, with how far and which way", () => {
    const near = sitesNear(ROME, [site("athens", 37.98, 23.73), site("pompeii", 40.75, 14.48), land("rome", 5, 20)], null);
    expect(near.map(({ id }) => id)).toEqual(["pompeii", "athens"]);
    expect(near[0].km).toBeCloseTo(209, -1);
    expect(toward(near[0].bearing)).toBe("south-east");
  });
  it("keeps to the year asked for, and to a number that can be read", () => {
    const sites = [site("early", 42, 12, -3000, -1000), site("late", 42, 13, 100, null), site("undated", 42, 15, null, null)];
    expect(sitesNear(ROME, sites, 1500).map(({ id }) => id)).toEqual(["late"]);
    expect(sitesNear(ROME, sites, null, 8, 2)).toHaveLength(2);
  });
});

it("looks only as far as it must, and leaves out a lesser site on a greater one's mark", () => {
  const known = (id: string, lat: number, lng: number, importance: number): AtlasFeature => { const made = site(id, lat, lng); made.properties.importance = importance; return made; };
  const forum = known("forum", 41.9, 12.5, 90);
  const { sites, reach } = sitesAround(ROME, [known("wall", 41.901, 12.501, 40), forum, known("ostia", 41.75, 12.29, 60), known("athens", 37.98, 23.73, 99)], null, 2);
  expect(sites.map(({ id }) => id)).toEqual(["forum", "ostia"]);
  expect(reach).toBe(50);
});

it("a spot lies in the lands drawn over it, and in no other", () => {
  expect(landsAt(ROME, [land("rome", 5, 20), land("persia", 45, 60)], 100).map(({ id }) => id)).toEqual(["rome"]);
  expect(landsAt(ROME, [land("rome", 5, 20)], 1500)).toEqual([]);
});

it("what still stands stands in any later year", () => {
  expect(stoodIn({ start: 100, end: null }, 2000)).toBe(true);
  expect(stoodIn({ start: 100, end: null }, 99)).toBe(false);
});

it("the camera shows only what lies ahead, also across north", () => {
  expect(acrossView(90, 90)).toBe(0.5);
  expect(acrossView(10, 350)).toBeCloseTo(0.5 + 20 / 60);
  expect(acrossView(350, 10)).toBeCloseTo(0.5 - 20 / 60);
  expect(acrossView(270, 90)).toBeNull();
});
