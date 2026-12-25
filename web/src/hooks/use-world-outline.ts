import { useQuery } from '@tanstack/react-query';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

/** The world's land, from Natural Earth by way of world-atlas. It ships with the app, so it needs no network. */
export const useWorldOutline = () =>
  useQuery({
    queryKey: ['world-outline'],
    queryFn: async () => {
      const topology = (await import('world-atlas/land-110m.json')).default as unknown as Topology;
      return feature(topology, topology.objects.land as GeometryCollection);
    },
    staleTime: Infinity,
    networkMode: 'always',
  });
