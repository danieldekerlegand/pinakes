import { describe, expect, it } from "vitest";
import { storyPath, type Stop } from "./story-path";

describe("storyPath", () => {
  it("reaches each stop from the nearest before it", () => {
    const [taiwan, luzon, madagascar, java]: Stop[] = [[23, 121], [16, 121], [-19, 47], [-7, 110]];
    expect(storyPath([taiwan, luzon, madagascar, java]).legs).toEqual([[taiwan, luzon], [luzon, madagascar], [luzon, java]]);
  });

  it("crosses the Pacific, not the rest of the world", () => {
    expect(storyPath([[-5, 150], [-17, -149]])).toEqual({ at: [[-5, 150], [-17, 211]], legs: [[[-5, 150], [-17, 211]]] });
    expect(storyPath([[20, -156], [35, 139]]).at[1]).toEqual([35, -221]);
  });

  it("draws nothing for one place, or for staying in it", () => {
    expect(storyPath([]).legs).toEqual([]);
    expect(storyPath([[10, 10], [10, 10]]).legs).toEqual([]);
  });
});
