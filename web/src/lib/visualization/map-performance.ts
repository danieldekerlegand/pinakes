/**
 * Map performance utilities: viewport culling, level-of-detail polygon
 * simplification, tile-based computation caching, and WebGL threshold detection.
 */

import { area, bbox, simplify } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { BoundingBox } from './geospatial-types';

// ---------------------------------------------------------------------------
// Order
// ---------------------------------------------------------------------------

const areas = new WeakMap<object, number>();
const areaOf = ({ geometry }: Feature) => {
  if (!geometry) return 0;
  if (!areas.has(geometry)) areas.set(geometry, area(geometry));
  return areas.get(geometry)!;
};

/** The largest first, so that a small land is drawn over the large one around it, and can be seen and chosen. */
export const largestFirst = <T extends Feature>(features: T[]): T[] => [...features].sort((a, b) => areaOf(b) - areaOf(a));

// ---------------------------------------------------------------------------
// Viewport Culling
// ---------------------------------------------------------------------------

/** The box around a feature, or null if it has no shape. */
export function featureBounds(feature: Feature): BoundingBox | null {
  const [west, south, east, north] = bbox(feature);
  return Number.isFinite(west) ? { west, south, east, north } : null;
}

/**
 * Test whether two bounding boxes overlap.
 */
export function boundsOverlap(a: BoundingBox, b: BoundingBox): boolean {
  return a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;
}

/**
 * Filter an array of GeoJSON features to only those intersecting the viewport.
 */
export function cullToViewport<T extends Feature>(features: T[], viewport: BoundingBox): T[] {
  return features.filter((f) => {
    const fb = featureBounds(f);
    if (!fb) return false;
    return boundsOverlap(fb, viewport);
  });
}

// ---------------------------------------------------------------------------
// Server-side viewport requests
// ---------------------------------------------------------------------------

/**
 * Serialize a viewport to the `west,south,east,north` bbox string understood by
 * the `/api/map/*` endpoints (see services/api/src/pinakes/geo/bbox.py). Coordinates are
 * rounded to 5 decimal places (~1m) so identical viewports produce identical
 * cache keys.
 */
export function bboxToParam(b: BoundingBox): string {
  const f = (n: number) => Number(n.toFixed(5)).toString();
  return `${f(b.west)},${f(b.south)},${f(b.east)},${f(b.north)}`;
}

/**
 * Build the query-param object appended to a map data request's React Query key
 * so the server culls to the current viewport. Returns an empty object when the
 * viewport is unknown (initial mount) — the server then returns the full layer,
 * matching the pre-viewport behavior. The object shape is consumed by
 * `getQueryFn` (web/src/lib/queryClient.ts), which turns object query-key
 * parts into URL query params.
 */
export function viewportParams(
  viewport: BoundingBox | null,
  zoom?: number,
  limit?: number,
): Record<string, string> {
  if (!viewport) return {};
  const params: Record<string, string> = { bbox: bboxToParam(viewport) };
  if (typeof zoom === 'number' && Number.isFinite(zoom)) params.zoom = String(Math.round(zoom));
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) params.limit = String(Math.floor(limit));
  return params;
}

// ---------------------------------------------------------------------------
// Level-of-Detail Polygon Simplification
// ---------------------------------------------------------------------------

/**
 * Get the simplification tolerance based on current zoom level.
 * Lower zoom (zoomed out) → higher tolerance → coarser polygons.
 */
export function toleranceForZoom(zoom: number): number {
  // At zoom 2 (world view) use ~1 degree tolerance
  // At zoom 8+ use near-zero tolerance (full detail)
  if (zoom >= 10) return 0;
  if (zoom >= 8) return 0.001;
  if (zoom >= 6) return 0.01;
  if (zoom >= 4) return 0.05;
  if (zoom >= 3) return 0.2;
  return 0.5;
}

/**
 * Apply level-of-detail simplification to a polygon feature.
 * Returns a new feature with simplified coordinates (original is not mutated).
 */
export function simplifyFeature<T extends Feature<Polygon | MultiPolygon>>(
  feature: T,
  zoom: number
): T {
  const tolerance = toleranceForZoom(zoom);
  return tolerance === 0 ? feature : simplify(feature, { tolerance, highQuality: true });
}

// ---------------------------------------------------------------------------
// Tile-Based Computation Cache
// ---------------------------------------------------------------------------

interface TileCacheEntry<T> {
  value: T;
  timestamp: number;
}

/**
 * A simple tile-key–based cache for expensive map computations.
 * Keys are typically `${zoom}/${x}/${y}` or `${zoom}/${bounds}`.
 */
export class TileCache<T> {
  private cache = new Map<string, TileCacheEntry<T>>();
  private maxEntries: number;
  private ttlMs: number;

  constructor(maxEntries = 256, ttlMs = 60_000) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  /** Generate a cache key from viewport bounds and zoom. */
  static viewportKey(bounds: BoundingBox, zoom: number): string {
    const precision = 2;
    return `${zoom}/${bounds.west.toFixed(precision)}/${bounds.south.toFixed(precision)}/${bounds.east.toFixed(precision)}/${bounds.north.toFixed(precision)}`;
  }

  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    // Evict oldest if full
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { value, timestamp: Date.now() });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

// ---------------------------------------------------------------------------
// WebGL Threshold Detection
// ---------------------------------------------------------------------------

/** The feature count above which we recommend WebGL/Canvas rendering */
export const WEBGL_FEATURE_THRESHOLD = 1000;

/**
 * Check whether the current browser environment supports WebGL.
 */
export function isWebGLSupported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl') || canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

/**
 * Determine whether a layer should use WebGL rendering based on feature count.
 */
export function shouldUseWebGL(featureCount: number): boolean {
  return featureCount > WEBGL_FEATURE_THRESHOLD;
}
