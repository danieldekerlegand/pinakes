import { describe, expect, it, vi } from 'vitest';
import {
  chooseZoom,
  decodeTerrarium,
  locatePixel,
  sampleElevations,
  type TilePixels,
} from './elevation-tiles';

describe('decodeTerrarium', () => {
  it('reads metres from the encoded channels', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(162, 144, 128)).toBe(8848.5);
    expect(decodeTerrarium(126, 82, 0)).toBe(-430);
  });
});

describe('locatePixel', () => {
  it('puts the null island at the centre of the zoom 0 tile', () => {
    expect(locatePixel(0, 0, 0)).toEqual({ x: 0, y: 0, offset: (128 * 256 + 128) * 4 });
  });

  it('finds the standard slippy-map tile', () => {
    // openstreetmap wiki: zoom 10 over Paris is 518/352
    expect(locatePixel(2.35, 48.86, 10)).toMatchObject({ x: 518, y: 352 });
  });

  it('wraps longitude and clamps the poles', () => {
    expect(locatePixel(190, 10, 5)).toEqual(locatePixel(-170, 10, 5));
    expect(locatePixel(0, 90, 3).y).toBe(0);
    expect(locatePixel(0, -90, 3).y).toBe(7);
  });
});

describe('chooseZoom', () => {
  it('uses detail for short lines and less for long ones', () => {
    const line = (km: number): [number, number][] =>
      Array.from({ length: 100 }, (_, i) => [(i * km) / 111 / 100, 1]);
    expect(chooseZoom(line(100))).toBe(7);
    expect(chooseZoom(line(15000))).toBeLessThan(chooseZoom(line(5000)));
  });
});

describe('sampleElevations', () => {
  const flatTile = (metres: number): TilePixels => {
    const value = metres + 32768;
    const px = new Uint8ClampedArray(256 * 256 * 4);
    for (let i = 0; i < px.length; i += 4) px.set([value >> 8, value & 255, 0, 255], i);
    return px;
  };

  it('downloads each tile once and keeps the order of the points', async () => {
    const load = vi.fn(async (_z: number, x: number) => flatTile(x));
    const points: [number, number][] = [[1, 1], [100, 1], [1.1, 1], [100.1, 1]];
    const z = chooseZoom(points);
    const [a, b] = [locatePixel(1, 1, z).x, locatePixel(100, 1, z).x];
    expect(await sampleElevations(points, load)).toEqual([a, b, a, b]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('fails rather than guessing when a tile is missing', async () => {
    await expect(
      sampleElevations([[0, 0]], () => Promise.reject(new Error('HTTP 503'))),
    ).rejects.toThrow('503');
  });
});
