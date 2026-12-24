/**
 * What a drawn route passes over: land or water from a real coastline, elevation from
 * a real terrain model. Corpus routes are a handful of approximate waypoints, so
 * everything here describes the line on the map, not the path people took.
 */

import * as turf from '@turf/turf';
import type { Position } from 'geojson';
import type { IsLand } from '../geo/land-mask';

type LngLat = [number, number];

export type RouteTerrain = 'land' | 'maritime' | 'mixed';

export interface RouteSegment {
  coordinates: LngLat[];
  terrainType: 'land' | 'maritime';
  lengthKm: number;
}

export interface PathPoint {
  lng: number;
  lat: number;
  /** km from the start, along the line */
  distance: number;
}

export interface ElevationPoint extends PathPoint {
  /** metres above sea level; 0 where the line crosses water */
  elevation: number;
  overWater: boolean;
}

export interface ElevationProfile {
  points: ElevationPoint[];
  /** Over the land samples only. */
  minElevation: number;
  maxElevation: number;
  totalDistance: number;
  /** Average spacing of the samples, in km. */
  sampleSpacing: number;
}

/** Great-circle distance between two points in km. */
export function haversineDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  return turf.distance([lng1, lat1], [lng2, lat2]);
}

const mercatorY = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
const inverseMercatorY = (y: number) => (Math.atan(Math.sinh(y)) * 180) / Math.PI;

/**
 * Longitudes that carry on past 180 instead of jumping to -180, so that each leg goes
 * the short way round. Drawn and measured as given, a Pacific leg would cross the whole
 * map the wrong way.
 */
export function unwrapRoute(coordinates: Position[]): LngLat[] {
  const route: LngLat[] = [];
  for (const [lng, lat] of coordinates) {
    const prev = route[route.length - 1]?.[0] ?? lng;
    route.push([lng - 360 * Math.round((lng - prev) / 360), lat]);
  }
  return route;
}

/**
 * Points along a route about `spacingKm` apart, keeping every waypoint. Interpolated
 * in Web Mercator, where the map draws each leg as a straight line, so the points sit
 * on the line the reader sees.
 */
export function densifyRoute(coordinates: Position[], spacingKm: number): PathPoint[] {
  if (coordinates.length === 0) return [];
  const route = unwrapRoute(coordinates);
  const [lng0, lat0] = route[0];
  const path: PathPoint[] = [{ lng: lng0, lat: lat0, distance: 0 }];

  for (let i = 1; i < route.length; i++) {
    const [aLng, aLat] = route[i - 1];
    const [bLng, bLat] = route[i];
    const steps = Math.max(1, Math.ceil(haversineDistance(aLat, aLng, bLat, bLng) / spacingKm));
    const [aY, bY] = [mercatorY(aLat), mercatorY(bLat)];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const lng = s === steps ? bLng : aLng + (bLng - aLng) * t;
      const lat = s === steps ? bLat : inverseMercatorY(aY + (bY - aY) * t);
      const prev = path[path.length - 1];
      path.push({
        lng,
        lat,
        distance: prev.distance + haversineDistance(prev.lat, prev.lng, lat, lng),
      });
    }
  }
  return path;
}

/** Cut a route into runs of land and water, sharing an end point so no gap is drawn. */
export function splitRouteByTerrain(
  coordinates: Position[],
  isLand: IsLand,
  spacingKm = 50,
): RouteSegment[] {
  const path = densifyRoute(coordinates, spacingKm);
  if (path.length === 0) return [];
  const segments: RouteSegment[] = [];
  let start = 0;
  let current = isLand(path[0].lng, path[0].lat);

  const close = (end: number) => {
    if (end === start) return;
    segments.push({
      coordinates: path.slice(start, end + 1).map((p): LngLat => [p.lng, p.lat]),
      terrainType: current ? 'land' : 'maritime',
      lengthKm: path[end].distance - path[start].distance,
    });
    start = end;
  };

  for (let i = 1; i < path.length; i++) {
    const land = isLand(path[i].lng, path[i].lat);
    if (land !== current) {
      close(i);
      current = land;
    }
  }
  close(path.length - 1);
  return segments;
}

/** Share of the drawn line that lies over water, 0 to 1. */
export function waterShare(segments: RouteSegment[]): number {
  const total = segments.reduce((sum, s) => sum + s.lengthKm, 0);
  if (total === 0) return 0;
  return segments.reduce((sum, s) => sum + (s.terrainType === 'maritime' ? s.lengthKm : 0), 0) / total;
}

export function routeTerrain(segments: RouteSegment[]): RouteTerrain {
  const types = new Set(segments.map((s) => s.terrainType));
  return types.size > 1 ? 'mixed' : segments[0]?.terrainType ?? 'land';
}

/** e.g. "Land 72%, water 28%", or just "Land" when the line never leaves it. */
export function describeTerrain(segments: RouteSegment[]): string {
  switch (routeTerrain(segments)) {
    case 'land': return 'Land';
    case 'maritime': return 'Water';
    case 'mixed': {
      // A crossing too short to round to 1% still happened, so never print 0% or 100%.
      const water = Math.min(99, Math.max(1, Math.round(waterShare(segments) * 100)));
      return `Land ${100 - water}%, water ${water}%`;
    }
  }
}

/**
 * Elevation along a route, sampled at about `samples` evenly spaced points. Resolves to
 * null when the line touches no land; rejects when the elevation data cannot be read.
 */
export async function buildElevationProfile(
  coordinates: Position[],
  isLand: IsLand,
  sampleElevations: (points: LngLat[]) => Promise<number[]>,
  samples = 120,
): Promise<ElevationProfile | null> {
  const coarse = densifyRoute(coordinates, Infinity);
  const totalDistance = coarse[coarse.length - 1]?.distance ?? 0;
  if (totalDistance === 0) return null;

  const path = densifyRoute(coordinates, totalDistance / samples);
  const elevations = await sampleElevations(path.map((p): LngLat => [p.lng, p.lat]));
  const points = path.map((p, i): ElevationPoint => {
    const overWater = !isLand(p.lng, p.lat);
    // The model holds sea-floor depth under water; the traveller was on the surface.
    return { ...p, overWater, elevation: overWater ? 0 : elevations[i] };
  });

  const land = points.filter((p) => !p.overWater).map((p) => p.elevation);
  if (land.length === 0) return null;
  const length = path[path.length - 1].distance;
  return {
    points,
    minElevation: Math.min(...land),
    maxElevation: Math.max(...land),
    totalDistance: length,
    sampleSpacing: length / (path.length - 1),
  };
}

export interface TerrainRouteStyle {
  dashArray?: string;
  weight: number;
  opacity: number;
  lineCap: 'butt' | 'round' | 'square';
}

/** Dashed over water, solid over land. */
export function getTerrainStyle(terrainType: RouteTerrain): TerrainRouteStyle {
  return terrainType === 'maritime'
    ? { dashArray: '8, 6', weight: 3, opacity: 0.8, lineCap: 'round' }
    : { weight: 3, opacity: 0.85, lineCap: 'round' };
}
