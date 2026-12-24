import { useState, useEffect, useCallback, useRef } from 'react';
import type { Feature, Geometry, Polygon, MultiPolygon, GeoJsonProperties } from 'geojson';

interface ResolvedBoundary {
  id: string;
  name: string;
  source: string;
  geometry: Polygon | MultiPolygon;
}

interface UseBoundaryResolverOptions {
  /** Whether to enable boundary resolution (default: true) */
  enabled?: boolean;
  /** Property key used to look up region names (default: 'name') */
  regionNameKey?: string;
}

interface UseBoundaryResolverResult<P extends GeoJsonProperties, G extends Geometry> {
  /** Features with resolved precise boundaries where available */
  resolvedFeatures: Feature<G | Polygon | MultiPolygon, P>[];
  /** Whether boundary resolution is in progress */
  isResolving: boolean;
  /** Number of features that were enhanced with precise boundaries */
  resolvedCount: number;
}

// Client-side cache for resolved boundaries
const boundaryCache = new Map<string, ResolvedBoundary | null>();

async function resolveBoundary(name: string): Promise<ResolvedBoundary | null> {
  if (boundaryCache.has(name)) {
    return boundaryCache.get(name) ?? null;
  }

  try {
    const response = await fetch(`/api/map/boundaries/resolve?name=${encodeURIComponent(name)}`);
    if (!response.ok) {
      boundaryCache.set(name, null);
      return null;
    }
    const data: ResolvedBoundary = await response.json();
    boundaryCache.set(name, data);
    return data;
  } catch {
    boundaryCache.set(name, null);
    return null;
  }
}

/**
 * Hook that resolves feature geometries to precise GeoJSON boundaries.
 * Features with matching region names get their geometry replaced with
 * high-fidelity boundaries from the server's boundary resolver.
 * Falls back to original geometry when no precise boundary is available.
 */
export function useBoundaryResolver<P extends GeoJsonProperties, G extends Geometry>(
  features: Feature<G, P>[],
  options: UseBoundaryResolverOptions = {}
): UseBoundaryResolverResult<P, G> {
  const { enabled = true, regionNameKey = 'name' } = options;
  const [resolved, setResolved] = useState<{ from: typeof features; to: Feature<G | Polygon | MultiPolygon, P>[] } | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [resolvedCount, setResolvedCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled || features.length === 0) {
      setResolvedCount(0);
      return;
    }

    // Abort previous resolution
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let cancelled = false;

    async function resolveAll() {
      setIsResolving(true);

      let count = 0;

      // Resolve boundaries in parallel
      const promises = features.map(async (feature) => {
        const regionName = feature.properties?.[regionNameKey] as string | undefined;
        if (!regionName) return feature;

        const boundary = await resolveBoundary(regionName);
        if (boundary && !cancelled) {
          count++;
          return {
            ...feature,
            geometry: boundary.geometry,
            properties: {
              ...feature.properties,
              _boundarySource: boundary.source,
              _boundaryResolved: true,
            } as P,
          };
        }
        return feature;
      });

      const to = await Promise.all(promises);

      if (!cancelled) {
        setResolved({ from: features, to });
        setResolvedCount(count);
        setIsResolving(false);
      }
    }

    resolveAll();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [features, enabled, regionNameKey]);

  // An answer for an earlier list must not stand in for this one, not even for one render.
  const resolvedFeatures = enabled && resolved?.from === features ? resolved.to : features;
  return { resolvedFeatures, isResolving, resolvedCount };
}

/** A GeoJSON layer never redraws new data, so its key says which shapes it was given. */
export const shapesKey = (features: Feature[]): string =>
  JSON.stringify(features.map((f) => (f.properties?._boundaryResolved ? `${f.id}+` : f.id)));

/**
 * Clear the client-side boundary cache.
 */
export function clearBoundaryCache(): void {
  boundaryCache.clear();
}
