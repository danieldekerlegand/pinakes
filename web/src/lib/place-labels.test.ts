import { describe, expect, it } from "vitest";
import { placeLabels } from "./place-labels";

describe("placeLabels", () => {
  const name = { width: 60, height: 20 };
  it("puts a name to the right, and on the other side where the window ends", () => {
    expect(placeLabels([{ x: 50, y: 50, ...name }, { x: 280, y: 100, ...name }], 300, 200)).toEqual([{ x: 58, y: 40 }, { x: 212, y: 90 }]);
  });
  it("covers no other name, and leaves out one that has no room", () => {
    const crowd = Array.from({ length: 30 }, (_, i) => ({ x: 100 + (i % 6) * 6, y: 50 + Math.floor(i / 6) * 6, ...name }));
    const placed = placeLabels(crowd, 300, 200).flatMap((at) => (at ? [at] : []));
    expect(placed.length).toBeGreaterThan(1);
    expect(placed.length).toBeLessThan(30);
    placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 60 || Math.abs(a.y - b.y) >= 20).toBe(true)));
  });
});
