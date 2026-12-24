/**
 * Is a point on land? Answered from Natural Earth's 1:50m coastline.
 *
 * Seas and the Caspian count as water; lakes count as land, because the land layer
 * does not cut them out. That suits the routes it is used for, whose waypoints are
 * given to the nearest degree or so, but it is not a surveying tool.
 */

import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { feature } from 'topojson-client';

export interface IsLand {
  (lng: number, lat: number): boolean;
  /** Water that land surrounds. The coastline has one such sea, the Caspian. */
  isEnclosedSea?: (lng: number, lat: number) => boolean;
}

export const LAND_MASK_SOURCE = 'Natural Earth 1:50m';

/** Longitude as 0 up to 360. */
const wrap = (lng: number) => ((lng % 360) + 360) % 360;

type Ring = Polygon['coordinates'][number];

/**
 * Tests points against rings by counting the edges due north of them. The North Pole is
 * open sea, so an odd count is inside. Unlike a ray sent east, one sent north never meets
 * the antimeridian, where some rings jump from 180 to -180, nor needs Antarctica closed
 * over the pole. Edges are filed under each degree of longitude they touch.
 */
function insideRings(rings: Ring[]): (lng: number, lat: number) => boolean {
  const edges: [lngA: number, latA: number, lngB: number, latB: number][][] = Array.from(
    { length: 360 },
    () => [],
  );
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      let [lngA, latA] = ring[i - 1];
      let [lngB, latB] = ring[i];
      lngB -= 360 * Math.round((lngB - lngA) / 360);
      if (lngA === lngB) continue;
      if (lngA > lngB) [lngA, latA, lngB, latB] = [lngB, latB, lngA, latA];
      const shift = wrap(lngA) - lngA;
      const edge: (typeof edges)[number][number] = [lngA + shift, latA, lngB + shift, latB];
      for (let d = Math.floor(edge[0]); d <= edge[2]; d++) edges[d % 360].push(edge);
    }
  }

  return (lng, lat) => {
    // Rings that cross 180 are closed along that meridian; a point exactly on the seam is
    // judged by its neighbour.
    const x = wrap(Math.abs(wrap(lng) - 180) < 1e-6 ? 180 + 1e-6 : lng);
    let inside = false;
    for (const [lngA, latA, lngB, latB] of edges[Math.floor(x)]) {
      // An edge filed past 360 is met one turn on.
      const at = x < lngA ? x + 360 : x;
      if (at < lngA || at >= lngB) continue;
      if (latA + ((latB - latA) * (at - lngA)) / (lngB - lngA) > lat) inside = !inside;
    }
    return inside;
  };
}

export function createLandMask(topology: Topology): IsLand {
  const land = feature(topology, topology.objects.land as GeometryCollection) as FeatureCollection<
    Polygon | MultiPolygon
  >;
  const polygons = land.features.flatMap(({ geometry }) =>
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
  );
  const inLand = insideRings(polygons.flat());
  return Object.assign(
    // The ice sheet is closed along the pole itself.
    (lng: number, lat: number) => lat <= -90 || inLand(lng, lat),
    { isEnclosedSea: insideRings(polygons.flatMap(([, ...holes]) => holes)) },
  );
}

let mask: Promise<IsLand> | undefined;

/** Loads the coastline on first use; it is not part of the main bundle. */
export function loadLandMask(): Promise<IsLand> {
  mask ??= import('world-atlas/land-50m.json').then(
    (m) => createLandMask(m.default as unknown as Topology),
    (error) => {
      mask = undefined; // so the next caller tries again
      throw error;
    },
  );
  return mask;
}
