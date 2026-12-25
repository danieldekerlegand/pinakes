import { expect, it } from "vitest";
import { packLanes } from "./pack-lanes";

it("lays nothing over anything else, in as few lanes as it takes", () => {
  const { placed, lanes } = packLanes([{ from: 50, to: 90 }, { from: 0, to: 40 }, { from: 10, to: 60 }, { from: 100, to: 120 }]);
  expect(lanes).toBe(2);
  expect(placed.map(({ from, lane }) => [from, lane])).toEqual([[0, 0], [10, 1], [50, 0], [100, 0]]);
});
