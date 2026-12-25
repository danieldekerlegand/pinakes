import { expect, it } from "vitest";
import { seat } from "./use-slots";

it("keeps a language's slot when another leaves, and gives the free one away", () => {
  const two = seat(new Map(), ["cmn", "yue"]);
  const one = seat(two, ["yue"]);
  expect(one.get("yue")).toBe(1);
  expect(seat(one, ["yue", "wuu"])).toEqual(new Map([["yue", 1], ["wuu", 0]]));
});
