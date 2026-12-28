import { expect, it } from "vitest";
import { placesSvg } from "./places-svg";

it("marks and names each place, inside the picture", () => {
  const svg = placesSvg([{ name: "Rome", lat: 41.9, lng: 12.5 }, { name: "Pompeii <old>", lat: 40.7, lng: 14.5 }]);
  expect(svg.match(/<circle/g)).toHaveLength(2);
  expect(svg).toContain(">Rome</text>");
  expect(svg).toContain("Pompeii &lt;old&gt;");
  for (const [, x, y] of svg.matchAll(/cx="([\d.-]+)" cy="([\d.-]+)"/g)) {
    expect(Number(x)).toBeGreaterThan(0);
    expect(Number(x)).toBeLessThan(720);
    expect(Number(y)).toBeGreaterThan(0);
    expect(Number(y)).toBeLessThan(360);
  }
  expect(placesSvg([])).toBe("");
});
