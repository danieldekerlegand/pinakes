import { describe, expect, it } from "vitest";
import { readPoint } from "./types";

describe("readPoint", () => {
  it("reads a latitude and a longitude however they are parted", () => {
    expect(readPoint("30.33, 35.44")).toEqual({ lat: 30.33, lng: 35.44 });
    expect(readPoint(" -13.16  -72.54 ")).toEqual({ lat: -13.16, lng: -72.54 });
    expect(readPoint("0, 0.5")).toEqual({ lat: 0, lng: 0.5 });
  });
  it("turns down what is no place", () => {
    for (const text of ["", "30", "north, east", "95, 10", "10, 200", "1, 2, 3"]) expect(readPoint(text)).toBeNull();
  });
});
