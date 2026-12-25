import { afterEach, expect, it, vi } from "vitest";
import { parseShareableState } from "./useShareableState";

const at = (search: string) => { vi.stubGlobal("window", { location: { search } }); return parseShareableState(); };
afterEach(() => vi.unstubAllGlobals());

it("reads a shared view back from its address", () => {
  expect(at("?view=map-3d&year=-500&lat=0&lng=12.5")).toMatchObject({ view: "map-3d", year: -500, lat: 0, lng: 12.5 });
});

it("takes an address it cannot read as if that part were not there", () => {
  expect(at("?view=phonology&lat=north&zoom=").view).toBeUndefined();
  expect(at("?view=phonology&lat=north&zoom=")).not.toHaveProperty("lat");
  expect(at("?view=phonology&lat=north&zoom=")).not.toHaveProperty("zoom");
});
