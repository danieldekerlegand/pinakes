import { describe, expect, it } from 'vitest';
import type { IsLand } from '../geo/land-mask';
import { loadLandMask } from '../geo/land-mask';
import {
  buildElevationProfile,
  densifyRoute,
  describeTerrain,
  getTerrainStyle,
  haversineDistance,
  routeTerrain,
  splitRouteByTerrain,
  waterShare,
} from './terrain-route-utils';

/** Land west of the meridian, water east of it. */
const westIsLand: IsLand = (lng) => lng < 0;
const allLand: IsLand = () => true;
const allWater: IsLand = () => false;

describe('haversineDistance', () => {
  it('matches known distances', () => {
    expect(haversineDistance(40, -74, 40, -74)).toBe(0);
    expect(haversineDistance(51.5, -0.12, 48.86, 2.35)).toBeCloseTo(341, -1);
    expect(haversineDistance(40.71, -74.01, 35.68, 139.69)).toBeCloseTo(10850, -2);
  });
});

describe('densifyRoute', () => {
  it('keeps every waypoint and respects the spacing', () => {
    const route = [[0, 0], [10, 0], [10, 7]];
    const path = densifyRoute(route, 100);
    for (const [lng, lat] of route) {
      expect(path.some((p) => p.lng === lng && p.lat === lat)).toBe(true);
    }
    for (let i = 1; i < path.length; i++) {
      expect(path[i].distance - path[i - 1].distance).toBeLessThanOrEqual(101);
    }
  });

  it('follows the straight line the Mercator map draws, not a great circle', () => {
    const mid = densifyRoute([[-60, 0], [60, 60]], 100).find((p) => p.lng >= 0)!;
    // Halfway up in Mercator y is about 35N; halfway in degrees would be 30N.
    expect(mid.lat).toBeCloseTo(35.3, 0);
  });

  it('crosses the antimeridian the short way', () => {
    for (const route of [[[175, -20], [-175, -15]], [[-175, -15], [175, -20]]]) {
      const path = densifyRoute(route, 100);
      expect(path.at(-1)!.distance).toBeCloseTo(haversineDistance(-20, 175, -15, -175), -1);
      expect(path.every((p) => Math.abs(p.lng) >= 175 && Math.abs(p.lng) <= 185)).toBe(true);
    }
  });

  it('handles an empty route', () => {
    expect(densifyRoute([], 100)).toEqual([]);
  });
});

describe('splitRouteByTerrain', () => {
  it('cuts at the coast, not at the nearest waypoint', () => {
    const segments = splitRouteByTerrain([[-10, 0], [10, 0]], westIsLand);
    expect(segments.map((s) => s.terrainType)).toEqual(['land', 'maritime']);
    const [lng] = segments[1].coordinates[0];
    expect(Math.abs(lng)).toBeLessThan(0.01);
    expect(segments[0].coordinates.at(-1)).toEqual(segments[1].coordinates[0]);
    expect(waterShare(segments)).toBeCloseTo(0.5, 1);
  });

  it('returns one segment for one surface and none for no line', () => {
    expect(splitRouteByTerrain([[0, 0], [5, 5]], allLand)).toHaveLength(1);
    expect(splitRouteByTerrain([], allLand)).toEqual([]);
    expect(splitRouteByTerrain([[0, 0]], allLand)).toEqual([]);
  });

  it('sees the Red Sea crossing that sits between two land waypoints', async () => {
    const segments = splitRouteByTerrain([[36, -2], [42, 12], [45, 15]], await loadLandMask());
    expect(segments.map((s) => s.terrainType)).toEqual(['land', 'maritime', 'land']);
  });

  it('reports water honestly on a short route', () => {
    // 444 km, a quarter of it on land.
    const segments = splitRouteByTerrain([[-1, 0], [3, 0]], westIsLand);
    expect(waterShare(segments)).toBeCloseTo(0.75, 2);
  });
});

describe('describeTerrain', () => {
  const describeLine = (from: number, to: number, isLand: IsLand) =>
    describeTerrain(splitRouteByTerrain([[from, 0], [to, 0]], isLand));

  it('says what the drawn line crosses', () => {
    expect(describeLine(-10, 10, allLand)).toBe('Land');
    expect(describeLine(-10, 10, allWater)).toBe('Sea');
    expect(describeLine(-30, 10, westIsLand)).toBe('Land 75%, sea 25%');
  });

  it('never rounds a real crossing away', () => {
    expect(describeLine(-120, 0.9, westIsLand)).toBe('Land 99%, sea 1%');
  });
});

describe('buildElevationProfile', () => {
  const climb = async (points: [number, number][]) => points.map(([lng]) => 1000 + lng * 10);

  it('reports the land range and puts water at the surface', async () => {
    const profile = await buildElevationProfile([[-10, 0], [10, 0]], westIsLand, climb);
    expect(profile!.minElevation).toBeCloseTo(900, 0);
    expect(profile!.maxElevation).toBeLessThan(1000);
    expect(profile!.points.at(-1)).toMatchObject({ overWater: true, elevation: 0 });
    expect(profile!.totalDistance).toBeCloseTo(2224, -1);
  });

  it('does not take the sea floor beside a rough coastline for land', async () => {
    const trench = async (points: [number, number][]) => points.map(([lng]) => (lng > -0.1 ? -600 : 50));
    const profile = await buildElevationProfile([[-3, 0], [3, 0]], westIsLand, trench);
    expect(profile!.minElevation).toBe(50);
  });

  it('keeps a real depression away from the sea', async () => {
    const deadSea = async (points: [number, number][]) => points.map(() => -400);
    const profile = await buildElevationProfile([[-9, 0], [-5, 0]], westIsLand, deadSea);
    expect(profile!.minElevation).toBe(-400);
  });

  it('keeps the Caspian shore, which lies below sea level beside water', async () => {
    const shore = async (points: [number, number][]) => points.map(() => -20);
    const westOfBaku = Object.assign((lng: number) => lng < 50, { isEnclosedSea: (lng: number) => lng >= 50 });
    const profile = await buildElevationProfile([[48, 40.4], [51, 40.4]], westOfBaku, shore);
    expect(profile!.minElevation).toBe(-20);
  });

  it('has nothing to say about a line that never touches land', async () => {
    expect(await buildElevationProfile([[0, 0], [9, 0]], allWater, climb)).toBeNull();
    expect(await buildElevationProfile([[0, 0]], allLand, climb)).toBeNull();
  });

  it('passes a failed lookup on instead of inventing heights', async () => {
    await expect(
      buildElevationProfile([[0, 0], [9, 0]], allLand, () => Promise.reject(new Error('offline'))),
    ).rejects.toThrow('offline');
  });
});

describe('routeTerrain and getTerrainStyle', () => {
  it('dashes water only', () => {
    expect(routeTerrain([])).toBe('land');
    expect(getTerrainStyle('maritime').dashArray).toBeDefined();
    expect(getTerrainStyle('land').dashArray).toBeUndefined();
  });
});
