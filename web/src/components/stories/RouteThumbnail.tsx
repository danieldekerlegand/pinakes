import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { storyPath, type Stop } from "@/lib/story-path";
import { cn } from "@/lib/utils";
import world from "world-atlas/land-110m.json";

const project = geoEquirectangular().scale(1000 / (2 * Math.PI)).translate([500, 250]);
const topology = world as unknown as Topology<{ land: GeometryCollection }>;
const LAND = geoPath(project)(feature(topology, topology.objects.land)) ?? "";

/** The world's land, once on a page: each thumbnail is a window onto it. */
export const LandShape = () => <svg className="absolute h-0 w-0" aria-hidden="true"><defs><path id="story-land" d={LAND} /></defs></svg>;

/** The places a story goes, in order, `[latitude, longitude]` each. `shape` is the picture's height over its width. */
export function RouteThumbnail({ stops, shape = 0.5, className }: { stops: Stop[]; shape?: number; className?: string }) {
  const { at, legs } = storyPath(stops);
  // Straight arithmetic, where the projection would fold a longitude past 180 back
  const place = ([lat, lng]: Stop) => [500 + (lng * 1000) / 360, 250 - (lat * 1000) / 360] as const;
  const points = at.map(place);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const width = Math.max(200, (Math.max(...xs) - Math.min(...xs)) * 1.4, (Math.max(...ys) - Math.min(...ys)) * 1.6 / shape);
  const left = (Math.max(...xs) + Math.min(...xs) - width) / 2;
  const top = (Math.max(...ys) + Math.min(...ys) - width * shape) / 2;
  const unit = width / 100;
  return (
    <svg viewBox={`${left} ${top} ${width} ${width * shape}`} preserveAspectRatio="xMidYMid slice" className={cn("h-44 w-full", className)} style={{ background: "var(--map-water)" }} aria-hidden="true">
      {[-1000, 0, 1000].map((x) => <use key={x} href="#story-land" x={x} fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={unit * 0.3} />)}
      <path d={legs.map(([from, to]) => `M${place(from)}L${place(to)}`).join("")} fill="none" stroke="var(--highlight)" strokeWidth={unit * 0.6} strokeLinecap="round" strokeDasharray={`0 ${unit * 1.6}`} />
      {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={unit * (i === 0 ? 1.8 : 1.2)} fill="var(--highlight)" stroke="var(--card)" strokeWidth={unit * 0.4} />)}
    </svg>
  );
}
