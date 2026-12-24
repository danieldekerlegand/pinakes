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

export type IsLand = (lng: number, lat: number) => boolean;

export const LAND_MASK_SOURCE = 'Natural Earth 1:50m';

/** Longitude as 0 up to 360. */
const wrap = (lng: number) => ((lng % 360) + 360) % 360;

export function createLandMask(topology: Topology): IsLand {
  const land = feature(topology, topology.objects.land as GeometryCollection) as FeatureCollection<
    Polygon | MultiPolygon
  >;

  // Counts coastline crossings due north of the point. The North Pole is open sea, so an
  // odd count means land. Unlike a ray sent east, one sent north never meets the
  // antimeridian, where some rings jump from 180 to -180, nor needs Antarctica closed
  // over the pole. Edges are filed under each degree of longitude they touch.
  const edges: [lngA: number, latA: number, lngB: number, latB: number][][] = Array.from(
    { length: 360 },
    () => [],
  );
  for (const { geometry } of land.features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const ring of polygons.flat()) {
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
  }

  return (lng, lat) => {
    // Rings that cross 180 are closed along that meridian, and the ice sheet along the pole;
    // a point exactly on such a seam is judged by its neighbour.
    if (lat <= -90) return true;
    const x = wrap(Math.abs(wrap(lng) - 180) < 1e-6 ? 180 + 1e-6 : lng);
    let isLand = false;
    for (const [lngA, latA, lngB, latB] of edges[Math.floor(x)]) {
      // An edge filed past 360 is met one turn on.
      const at = x < lngA ? x + 360 : x;
      if (at < lngA || at >= lngB) continue;
      if (latA + ((latB - latA) * (at - lngA)) / (lngB - lngA) > lat) isLand = !isLand;
    }
    return isLand;
  };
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
