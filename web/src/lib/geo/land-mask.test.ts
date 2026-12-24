import { readFileSync } from 'node:fs';
import { geoContains, type GeoPermissibleObjects } from 'd3';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { loadLandMask } from './land-mask';

describe('land mask', () => {
  // The hand-drawn boxes this replaced called several of these wrong: anywhere between
  // 35S-35N and 15W-50E was "Africa", the Red Sea and the Arabian coast included.
  it.each([
    ['mid-Atlantic', -40, 30, false],
    ['Mediterranean, south of Sicily', 16, 35, false],
    ['Red Sea', 38, 20, false],
    ['Black Sea', 35, 43, false],
    ['Caspian Sea', 51, 42, false],
    ['Hudson Bay', -85, 60, false],
    ['Gulf of Guinea', 0, 0, false],
    ['Bay of Bengal', 88, 15, false],
    ['Crete', 25, 35.2, true],
    ['Sicily', 14, 37.5, true],
    ['Sahara', 10, 22, true],
    ['Central Asia', 65, 45, true],
    ['Alaska', -150, 65, true],
    ['New Zealand', 175.5, -39, true],
    ['Alaska, counted east past 180', 210, 65, true],
    ['mid-Pacific, counted east past 180', 200, 0, false],
    // Fiji and Eurasia both cross the antimeridian; a planar test smears their edges
    // round the globe at these latitudes.
    ['South Atlantic, level with Fiji', -20, -16.5, false],
    ['Norwegian Sea, level with Chukotka', 0, 68, false],
    ['Denmark Strait', -28, 66.3, false],
    ['Siberia', 100, 68, true],
    ['Lapland', 26, 68, true],
    ['Chukotka, west of 180', 178, 67.5, true],
    ['Chukotka, east of 180', -175, 67, true],
    ['Antarctic plateau', 0, -89, true],
    ['North Pole', 0, 90, false],
    ['South Pole', 0, -90, true],
    ['Chukotka, on 180', 180, 68, true],
    ['Chukotka, on -180', -180, 68, true],
    ['Antarctica, on 180', 180, -85, true],
    ['Pacific, on 180', 180, 30, false],
  ])('%s', async (_name, lng, lat, expected) => {
    const isLand = await loadLandMask();
    expect(isLand(lng, lat)).toBe(expected);
  });

  it('knows the Caspian for an enclosed sea, and no other water', async () => {
    const { isEnclosedSea } = await loadLandMask();
    expect(isEnclosedSea!(51, 42)).toBe(true);
    for (const [lng, lat] of [[34, 43], [18, 35], [20, 58], [38, 20], [-90, 25], [51, 27]]) {
      expect(isEnclosedSea!(lng, lat), `${lng}, ${lat}`).toBe(false);
    }
  });

  it('agrees with a spherical point-in-polygon test everywhere', async () => {
    const topology: Topology = JSON.parse(
      readFileSync(new URL('../../../../node_modules/world-atlas/land-50m.json', import.meta.url), 'utf8'),
    );
    const land = feature(topology, topology.objects.land as GeometryCollection);
    const isLand = await loadLandMask();
    const wrong: string[] = [];
    // Off whole degrees, where polygon edges like to sit.
    for (let lng = -179.3; lng < 180; lng += 24.1) {
      for (let lat = -88.7; lat < 90; lat += 11.3) {
        if (isLand(lng, lat) !== geoContains(land as GeoPermissibleObjects, [lng, lat])) {
          wrong.push(`${lng.toFixed(1)}, ${lat.toFixed(1)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  }, 20_000);
});
