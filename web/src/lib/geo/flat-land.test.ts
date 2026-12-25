import type { Topology, GeometryCollection } from "topojson-specification";
import { feature } from "topojson-client";
import { expect, test } from "vitest";
import world from "world-atlas/land-110m.json";
import { flatLand } from "./flat-land";

test("no coast is drawn back across the world", () => {
  const topology = world as unknown as Topology;
  const rings = flatLand(feature(topology, topology.objects.land as GeometryCollection)).features.flatMap((f) => f.geometry.coordinates);
  expect(rings.length).toBeGreaterThan(120);
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      // Only the foot of the map, off the screen, runs its whole width
      if (ring[i][1] > -90 || ring[i - 1][1] > -90) expect(Math.abs(ring[i][0] - ring[i - 1][0])).toBeLessThan(180);
    }
  }
});

test("the Caspian Sea stays inside its continent when both are carried past the meridian", () => {
  const topology = world as unknown as Topology;
  const lakes = flatLand(feature(topology, topology.objects.land as GeometryCollection)).features.map((f) => f.geometry.coordinates).filter((rings) => rings.length > 1);
  expect(lakes.length).toBeGreaterThan(1);
  for (const [outer, ...holes] of lakes) {
    const lngs = outer.map(([lng]) => lng);
    for (const [lng] of holes.flat()) {
      expect(lng).toBeGreaterThan(Math.min(...lngs));
      expect(lng).toBeLessThan(Math.max(...lngs));
    }
  }
});
