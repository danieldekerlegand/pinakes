import { expect, it } from "vitest";
import { nameFromId } from "./culture-profile-report";

it("spells out an id that no record has", () => {
  expect(nameFromId("mohenjo-daro")).toBe("Mohenjo Daro");
  expect(nameFromId("uruk")).toBe("Uruk");
});

it("leaves a name as it is, and a number out", () => {
  expect(nameFromId("Çatalhöyük")).toBe("Çatalhöyük");
  expect(nameFromId("art-003")).toBeUndefined();
});
