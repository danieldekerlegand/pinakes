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
  ])('%s', async (_name, lng, lat, expected) => {
    const isLand = await loadLandMask();
    expect(isLand(lng, lat)).toBe(expected);
  });
});
