/**
 * Writes the 1° land grid the service reads to tell land from sea, from the same
 * Natural Earth coastline the map uses. Run: npx tsx scripts/gen-land-grid.ts
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import type { Topology } from "topojson-specification";
import { createLandMask } from "../web/src/lib/geo/land-mask";

const topology = createRequire(import.meta.url)("world-atlas/land-50m.json") as Topology;

export const GRID_FILE = path.resolve(
  import.meta.dirname,
  "../services/api/src/pinakes/analytics/land-grid.txt",
);

/** Ten samples a side find any island about 11 km across. */
const SAMPLES = Array.from({ length: 10 }, (_, i) => (i + 0.5) / 10);

export function landGrid(): string {
  const isLand = createLandMask(topology);
  const rows: string[] = [];
  for (let north = 90; north > -90; north--) {
    let row = "";
    for (let west = -180; west < 180; west++) {
      row += SAMPLES.some((dy) => SAMPLES.some((dx) => isLand(west + dx, north - dy))) ? "#" : ".";
    }
    rows.push(row);
  }
  return rows.join("\n") + "\n";
}

if (process.argv[1] === import.meta.filename) fs.writeFileSync(GRID_FILE, landGrid());
