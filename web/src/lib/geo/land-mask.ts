/**
 * Is a point on land? Answered from Natural Earth's 1:110m coastline.
 *
 * Seas and the Caspian count as water; lakes count as land, because the land layer
 * does not cut them out. At this scale islands smaller than roughly 100 km across
 * are absent. That suits the routes it is used for, whose waypoints are given to the
 * nearest degree or so, but it is not a surveying tool.
 */

import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import * as turf from '@turf/turf';
import { feature } from 'topojson-client';

export type IsLand = (lng: number, lat: number) => boolean;

export const LAND_MASK_SOURCE = 'Natural Earth 1:110m';

export function createLandMask(topology: Topology): IsLand {
  const land = feature(topology, topology.objects.land as GeometryCollection) as FeatureCollection<
    Polygon | MultiPolygon
  >;
  // One bbox per polygon lets turf reject most of the world before it walks a ring.
  const polygons = land.features
    .flatMap(({ geometry }): Position[][][] =>
      geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
    )
    .map((rings) => {
      const polygon = turf.polygon(rings);
      polygon.bbox = turf.bbox(polygon);
      return polygon;
    });

  return (lng, lat) => {
    // A line drawn across the antimeridian carries on past 180; the coastline does not.
    const wrapped = lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180;
    return polygons.some((p) => turf.booleanPointInPolygon([wrapped, lat], p));
  };
}

let mask: Promise<IsLand> | undefined;

/** Loads the coastline on first use; it is not part of the main bundle. */
export function loadLandMask(): Promise<IsLand> {
  mask ??= import('world-atlas/land-110m.json').then(
    (m) => createLandMask(m.default as unknown as Topology),
    (error) => {
      mask = undefined; // so the next caller tries again
      throw error;
    },
  );
  return mask;
}
