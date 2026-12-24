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
  /** Halfway along the run. */
  midpoint: LngLat;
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
  /** Over water, or so close to it that the terrain model read the sea floor. */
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

/** The point a share `t` of the way between two others, on the line the map draws. */
function between(a: PathPoint, b: PathPoint, t: number): PathPoint {
  const lat = inverseMercatorY(mercatorY(a.lat) + (mercatorY(b.lat) - mercatorY(a.lat)) * t);
  const lng = a.lng + (b.lng - a.lng) * t;
  return { lng, lat, distance: a.distance + haversineDistance(a.lat, a.lng, lat, lng) };
}

/**
 * Cut a route into runs of land and water, sharing an end point so no gap is drawn.
 * The line is tested every `spacingKm`, then each change is narrowed down to the coast.
 */
export function splitRouteByTerrain(
  coordinates: Position[],
  isLand: IsLand,
  spacingKm = 10,
): RouteSegment[] {
  const path = densifyRoute(coordinates, spacingKm);
  if (path.length < 2) return [];
  const segments: RouteSegment[] = [];
  let run = [path[0]];
  let current = isLand(path[0].lng, path[0].lat);

  const close = () => {
    const start = run[0].distance;
    const lengthKm = run[run.length - 1].distance - start;
    if (lengthKm === 0) return;
    const middle = run.find((p) => p.distance - start >= lengthKm / 2)!;
    segments.push({
      coordinates: run.map((p): LngLat => [p.lng, p.lat]),
      terrainType: current ? 'land' : 'maritime',
      lengthKm,
      midpoint: [middle.lng, middle.lat],
    });
  };

  for (let i = 1; i < path.length; i++) {
    const land = isLand(path[i].lng, path[i].lat);
    if (land !== current) {
      let [before, after] = [0, 1];
      for (let step = 0; step < 6; step++) {
        const t = (before + after) / 2;
        const p = between(path[i - 1], path[i], t);
        if (isLand(p.lng, p.lat) === current) before = t;
        else after = t;
      }
      const coast = between(path[i - 1], path[i], after);
      run.push(coast);
      close();
      run = [coast];
      current = land;
    }
    run.push(path[i]);
  }
  close();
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

/** e.g. "Land 72%, sea 28%", or just "Land" when the line never leaves it. */
export function describeTerrain(segments: RouteSegment[]): string {
  switch (routeTerrain(segments)) {
    case 'land': return 'Land';
    case 'maritime': return 'Sea';
    case 'mixed': {
      // A crossing too short to round to 1% still happened, so never print 0% or 100%.
      const water = Math.min(99, Math.max(1, Math.round(waterShare(segments) * 100)));
      return `Land ${100 - water}%, sea ${water}%`;
    }
  }
}

/** How far the drawn coastline and the terrain model may disagree about the shore. */
const COAST_MARGIN_KM = 25;

/** The Caspian's surface is 28 m below the ocean's, so its shores are too. */
function onCaspianShore({ lng, lat }: PathPoint, elevation: number): boolean {
  return elevation > -30 && lng > 44 && lng < 56 && lat > 36 && lat < 49;
}

/**
 * Whether a reading below sea level is the sea floor, not a real depression. On land by
 * the coastline but with water close by, it is; the Dead Sea shore is 75 km inland.
 */
function isSeaFloor(point: PathPoint, elevation: number, isLand: IsLand): boolean {
  if (elevation >= 0 || onCaspianShore(point, elevation)) return false;
  for (const km of [COAST_MARGIN_KM / 4, COAST_MARGIN_KM / 2, COAST_MARGIN_KM]) {
    for (let bearing = 0; bearing < 360; bearing += 45) {
      const [lng, lat] = turf.destination([point.lng, point.lat], km, bearing).geometry.coordinates;
      if (!isLand(lng, lat)) return true;
    }
  }
  return false;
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
    const overWater = !isLand(p.lng, p.lat) || isSeaFloor(p, elevations[i], isLand);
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
