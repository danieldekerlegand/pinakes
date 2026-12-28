import type { ScaleLinear } from "d3";

/** As many round years as fit an axis with `gap` pixels to each. */
export function timeTicks(x: ScaleLinear<number, number>, gap = 64): number[] {
  for (let count = 12; count > 2; count--) {
    const ticks = x.ticks(count);
    if (ticks.length < 2 || x(ticks[1]) - x(ticks[0]) >= gap) return ticks;
  }
  return x.ticks(2);
}
