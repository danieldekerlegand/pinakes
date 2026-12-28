import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { largestFirst } from '@/lib/visualization/map-performance';
import type { Feature, Geometry, Polygon, MultiPolygon, GeoJsonProperties } from 'geojson';

type Boundary = { source: string; geometry: Polygon | MultiPolygon };

async function boundaryOf(name: string): Promise<Boundary | null> {
  const response = await fetch(`/api/map/boundaries/resolve?name=${encodeURIComponent(name)}`);
  // Most have no published outline, and keep the one they came with
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

/** The features, the largest first, with the published outline in place of their own wherever there is one of that name. */
export function useBoundaryResolver<P extends GeoJsonProperties, G extends Geometry>(
  features: Feature<G, P>[],
  { enabled = true, regionNameKey = 'name' }: { enabled?: boolean; regionNameKey?: string } = {},
): { resolvedFeatures: Feature<G | Polygon | MultiPolygon, P>[] } {
  const names = [...new Set(features.flatMap(({ properties }) => (properties?.[regionNameKey] as string | undefined) ?? []))];
  const combine = useCallback((answers: UseQueryResult<Boundary | null>[]) => {
    const byName = new Map(names.map((name, i) => [name, answers[i]?.data]));
    // All at once: outlines that changed one by one would make the map redraw itself a hundred times
    if (!enabled || answers.some(({ isPending }) => isPending)) return features;
    return features.map((feature) => {
      const boundary = byName.get(feature.properties?.[regionNameKey] as string);
      return boundary ? { ...feature, geometry: boundary.geometry, properties: { ...feature.properties, _boundarySource: boundary.source, _boundaryResolved: true } as P } : feature;
    });
  }, [features, enabled, regionNameKey]);
  const resolvedFeatures = useQueries({
    queries: names.map((name) => ({ queryKey: ['boundary', name], queryFn: () => boundaryOf(name), staleTime: Infinity, enabled })),
    combine,
  });
  const ordered = useMemo(() => largestFirst(resolvedFeatures as Feature<G | Polygon | MultiPolygon, P>[]), [resolvedFeatures]);
  return { resolvedFeatures: ordered };
}

/** A GeoJSON layer never redraws new data, so its key says which shapes it was given. */
export const shapesKey = (features: Feature[]): string =>
  JSON.stringify(features.map((f) => (f.properties?._boundaryResolved ? `${f.id}+` : f.id)));
