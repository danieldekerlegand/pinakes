/**
 * Ground elevation from the Terrain Tiles open dataset (SRTM, GMTED2010, ETOPO1 and
 * national surveys, merged by Mapzen and hosted by AWS). The same tiles shade the
 * topographic map.
 */

export const TERRARIUM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const ELEVATION_SOURCE = 'Mapzen Terrain Tiles (SRTM, GMTED2010, ETOPO1)';

const TILE_SIZE = 256;
const MAX_ZOOM = 7;
/** Web Mercator's own limit; there are no tiles beyond it. */
const MAX_LAT = 85.0511;

/** RGBA pixels of one 256 x 256 tile. */
export type TilePixels = Uint8ClampedArray;
export type TileLoader = (z: number, x: number, y: number) => Promise<TilePixels>;

/** Metres above sea level; negative below it. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** The tile holding a point, and the pixel's offset into that tile's RGBA data. */
export function locatePixel(lng: number, lat: number, z: number) {
  const size = TILE_SIZE * 2 ** z;
  const phi = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  const px = Math.floor((((((lng + 180) % 360) + 360) % 360) / 360) * size);
  const py = Math.min(
    size - 1,
    Math.max(0, Math.floor(((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * size)),
  );
  return {
    x: Math.floor(px / TILE_SIZE),
    y: Math.floor(py / TILE_SIZE),
    offset: ((py % TILE_SIZE) * TILE_SIZE + (px % TILE_SIZE)) * 4,
  };
}

/** The most detailed zoom at which the points fit in `maxTiles` downloads. */
export function chooseZoom(points: readonly [number, number][], maxTiles = 12): number {
  for (let z = MAX_ZOOM; z > 0; z--) {
    const tiles = new Set(
      points.map(([lng, lat]) => {
        const { x, y } = locatePixel(lng, lat, z);
        return `${x}/${y}`;
      }),
    );
    if (tiles.size <= maxTiles) return z;
  }
  return 0;
}

export const fetchTile: TileLoader = async (z, x, y) => {
  const url = TERRARIUM_TILE_URL.replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Elevation tile ${z}/${x}/${y}: HTTP ${res.status}`);
  // Colour management or alpha premultiplication would change the encoded numbers.
  const bitmap = await createImageBitmap(await res.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available to read elevation tiles');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
};

/** Elevation in metres at each [lng, lat]. Rejects if any tile is missing. */
export async function sampleElevations(
  points: readonly [number, number][],
  loadTile: TileLoader = fetchTile,
): Promise<number[]> {
  const z = chooseZoom(points);
  const tiles = new Map<string, Promise<TilePixels>>();
  return Promise.all(
    points.map(async ([lng, lat]) => {
      const { x, y, offset } = locatePixel(lng, lat, z);
      const key = `${x}/${y}`;
      if (!tiles.has(key)) tiles.set(key, loadTile(z, x, y));
      const px = await tiles.get(key)!;
      return decodeTerrarium(px[offset], px[offset + 1], px[offset + 2]);
    }),
  );
}
