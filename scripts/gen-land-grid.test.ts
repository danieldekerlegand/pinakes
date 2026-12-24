import fs from "node:fs";
import { expect, it } from "vitest";
import { GRID_FILE, landGrid } from "./gen-land-grid";

it("the service's land grid matches the map's coastline", () => {
  expect(fs.readFileSync(GRID_FILE, "utf8")).toBe(landGrid());
}, 60_000);
