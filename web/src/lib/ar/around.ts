import { bearing, bearingToAzimuth, booleanPointInPolygon, distance } from "@turf/turf";

export type Spot = { lat: number; lng: number };
export type AtlasFeature = {
  geometry: GeoJSON.Geometry | null;
  properties: {
    siteId?: string; civilizationId?: string; name: string; description?: string; importance?: number;
    timePeriod?: { start: number | null; end: number | null };
  };
};
export type Site = Spot & { id: string; name: string; km: number; bearing: number; start: number | null; end: number | null; description: string };
export type Land = Pick<Site, "id" | "name" | "start" | "end" | "description">;

/** Whether something stood in a year. No year means any; a start that is not known means not shown to have. */
export const stoodIn = ({ start, end }: { start: number | null; end: number | null }, year: number | null) =>
  year === null || (start !== null && start <= year && (end === null || year <= end));

const span = ({ timePeriod }: AtlasFeature["properties"]) => ({ start: timePeriod?.start ?? null, end: timePeriod?.end ?? null });

const REACHES = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_100];

/**
 * The best-known sites around a spot, nearest first, and how far out they had to be sought. Rome alone holds
 * dozens within a walk, so a lesser site that would sit on a greater one's mark is left out.
 */
export function sitesAround(spot: Spot, features: AtlasFeature[], year: number | null, enough = 8, limit = 12): { sites: Site[]; reach: number } {
  const from = [spot.lng, spot.lat];
  const all = features
    .flatMap(({ geometry, properties }) => {
      if (geometry?.type !== "Point" || !properties.siteId || !stoodIn(span(properties), year)) return [];
      const [lng, lat] = geometry.coordinates;
      return [{
        importance: properties.importance ?? 0,
        id: properties.siteId, name: properties.name, description: properties.description ?? "", ...span(properties), lat, lng,
        km: distance(from, [lng, lat]), bearing: bearingToAzimuth(bearing(from, [lng, lat])),
      }];
    })
    .sort((a, b) => b.importance - a.importance || a.km - b.km || a.id.localeCompare(b.id));
  let sites: Site[] = [];
  let reach = REACHES[0];
  for (const wider of REACHES) {
    const found: Site[] = [];
    for (const site of all) {
      if (found.length === limit) break;
      if (site.km <= wider && found.every((other) => distance([other.lng, other.lat], [site.lng, site.lat]) > wider / 16)) found.push(site);
    }
    if (found.length > sites.length) [sites, reach] = [found, wider];
    if (sites.length >= enough) break;
  }
  return { sites: sites.sort((a, b) => a.km - b.km), reach };
}

/** Whose land a spot lay in, by the areas the atlas draws, oldest first. */
export const landsAt = (spot: Spot, features: AtlasFeature[], year: number | null): Land[] =>
  features
    .flatMap(({ geometry, properties }) =>
      (geometry?.type === "Polygon" || geometry?.type === "MultiPolygon") && properties.civilizationId && stoodIn(span(properties), year) && booleanPointInPolygon([spot.lng, spot.lat], geometry)
        ? [{ id: properties.civilizationId, name: properties.name, description: properties.description ?? "", ...span(properties) }]
        : [])
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

const WINDS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const toward = (degrees: number) => WINDS[Math.round(degrees / 45) % 8];

/** How wide a view a phone's camera takes in, near enough. */
export const VIEW = 60;
/** Where a bearing falls across the camera's picture, from 0 to 1, or null when it is behind you or to the side. */
export function acrossView(target: number, heading: number): number | null {
  const off = ((target - heading + 540) % 360) - 180;
  return Math.abs(off) > VIEW / 2 ? null : 0.5 + off / VIEW;
}
