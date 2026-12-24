import { expect, it } from "vitest";
import { CORE_PALETTE, groupColors } from "./color-theme";

it("gives the largest groups a colour each and the rest one grey", () => {
  const names = Array.from({ length: 12 }, (_, i) => `group ${i}`);
  const color = groupColors(names.flatMap((name, i) => Array<string>(20 - i).fill(name)));
  expect(names.slice(0, 10).map(color)).toEqual([...CORE_PALETTE]);
  expect(color("group 10")).toBe(color("group 11"));
  expect(CORE_PALETTE).not.toContain(color("group 10"));
});
