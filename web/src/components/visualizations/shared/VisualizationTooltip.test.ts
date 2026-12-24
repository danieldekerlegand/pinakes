import { expect, it } from "vitest";
import { tooltipPosition } from "./VisualizationTooltip";

const box = { width: 200, height: 192 };
const screen = { width: 1440, height: 900 };

it("sits above the pointer, or below it near the top", () => {
  expect(tooltipPosition({ x: 700, y: 500 }, box, screen)).toEqual({ left: 600, top: 308 });
  expect(tooltipPosition({ x: 700, y: 138 }, box, screen).top).toBeGreaterThan(138);
});

it("stays on the screen at every corner", () => {
  for (const x of [0, 1440]) {
    for (const y of [0, 900]) {
      const { left, top } = tooltipPosition({ x, y }, box, screen);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(left + box.width).toBeLessThanOrEqual(screen.width);
      expect(top + box.height).toBeLessThanOrEqual(screen.height);
    }
  }
});
