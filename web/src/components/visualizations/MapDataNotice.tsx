import { useEffect } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import { Button } from '../ui/button';
import { formatYear } from '@/lib/data-explorer/format-year';
import { DEFAULT_LAYER_CONFIGS } from '../../lib/visualization/geospatial-types';

/** A visible layer: its id, whether it is loading, whether it failed, and how to try again. */
export type LayerQuery = [id: string, loading: boolean, failed: boolean, retry: () => unknown];

/** Reports how many markers and shapes the map holds, whichever layer drew them. */
export function DrawnCount({ onChange }: { onChange: (count: number | null) => void }) {
  const map = useMap();
  useEffect(() => {
    let timer: number | undefined;
    const count = () => {
      let drawn = 0;
      // Heat layers are neither markers nor paths, and keep their points in `_latlngs`.
      map.eachLayer((l) => void (drawn += Number(l instanceof L.Marker || l instanceof L.Path || '_latlngs' in l)));
      onChange(drawn);
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(count, 250);
    };
    map.on('layeradd layerremove', later);
    later();
    return () => {
      window.clearTimeout(timer);
      map.off('layeradd layerremove', later);
      onChange(null);
    };
  }, [map, onChange]);
  return null;
}

const layerName = (id: string) => DEFAULT_LAYER_CONFIGS.find((l) => l.id === id)?.name ?? id.replace(/-/g, ' ');

/** Says why a map is empty: a layer could not be read, or nothing is recorded there and then. */
export function MapDataNotice({ layers, drawn, year, undrawable = [] }: {
  layers: LayerQuery[];
  drawn: number | null;
  year: number;
  /** Visible layers this kind of map has no way to draw. */
  undrawable?: string[];
}) {
  const failed = layers.filter(([, , isError]) => isError);
  const empty = layers.length + undrawable.length > 0 && drawn === 0 && failed.length === 0 && !layers.some(([, loading]) => loading);
  if (failed.length === 0 && !empty) return null;

  return (
    <div
      role={empty ? 'status' : 'alert'}
      className="absolute bottom-24 left-1/2 z-[1001] flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-lg border bg-white px-4 py-2 text-sm text-gray-800 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
    >
      {empty ? (
        <span>{layers.length === 0 && undrawable.length > 0
          ? `The 3D map cannot show ${undrawable.map(layerName).join(', ')}. Open the flat map to see it.`
          : `Nothing recorded here for ${formatYear(year)}. Move the map or the year, or turn on another layer.`}</span>
      ) : (
        <>
          <span>Could not load {failed.map(([id]) => layerName(id)).join(', ')}.</span>
          <Button size="sm" variant="outline" onClick={() => failed.forEach(([, , , retry]) => void retry())}>
            Try again
          </Button>
        </>
      )}
    </div>
  );
}
