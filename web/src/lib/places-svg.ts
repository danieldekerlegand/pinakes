import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/land-110m.json";
import { escapeHtml } from "./culture-profile-report";
import { placeLabels } from "./place-labels";

const [WIDTH, HEIGHT] = [720, 360];
const topology = world as unknown as Topology<{ land: GeometryCollection }>;

/** Named places on the land around them, as a drawing that a saved or printed page can carry; empty where none has a place. */
export function placesSvg(places: { name: string; lat: number; lng: number }[]): string {
  if (places.length === 0) return "";
  const lngs = places.map(({ lng }) => lng);
  const lats = places.map(({ lat }) => lat);
  // One town alone would fill the picture with nothing but itself
  const pad = Math.max(6, (Math.max(...lngs) - Math.min(...lngs)) * 0.2);
  const corners = [[Math.min(...lngs) - pad, Math.min(...lats) - pad / 2], [Math.max(...lngs) + pad, Math.max(...lats) + pad / 2]];
  const projection = geoMercator().fitSize([WIDTH, HEIGHT], { type: "MultiPoint", coordinates: corners }).clipExtent([[0, 0], [WIDTH, HEIGHT]]);
  const land = geoPath(projection)(feature(topology, topology.objects.land)) ?? "";
  const at = places.map(({ lat, lng }) => projection([lng, lat])!);
  const names = placeLabels(places.map(({ name }, i) => ({ x: at[i][0], y: at[i][1], width: name.length * 7.6, height: 18 })), WIDTH, HEIGHT);
  const marks = places.map(({ name }, i) => {
    const label = names[i] && `<text x="${names[i].x.toFixed(1)}" y="${(names[i].y + 14).toFixed(1)}">${escapeHtml(name)}</text>`;
    return `<circle cx="${at[i][0].toFixed(1)}" cy="${at[i][1].toFixed(1)}" r="5"/>${label ?? ""}`;
  });
  return `<svg class="places" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Map of ${escapeHtml(places.map(({ name }) => name).join(", "))}"><rect width="${WIDTH}" height="${HEIGHT}"/><path d="${land}"/>${marks.join("")}</svg>`;
}
