import { Button } from '../ui/button';
import { formatYear } from '@/lib/data-explorer/format-year';
import { DEFAULT_LAYER_CONFIGS } from '../../lib/visualization/geospatial-types';

/** A visible layer: its id, whether it is loading, whether it failed, how to try again, and how much of it is in view. */
export type LayerQuery = [id: string, loading: boolean, failed: boolean, retry: () => unknown, count: number];

const layerName = (id: string) => DEFAULT_LAYER_CONFIGS.find((l) => l.id === id)?.name ?? id.replace(/-/g, ' ');

/** Says why a map is empty: a layer could not be read, or nothing is recorded there and then. */
export function MapDataNotice({ layers, year }: { layers: LayerQuery[]; year: number }) {
  const failed = layers.filter(([, , isError]) => isError);
  const empty = layers.length > 0 && layers.every(([, loading, isError, , count]) => !loading && !isError && count === 0);
  if (failed.length === 0 && !empty) return null;

  return (
    <div
      role={empty ? 'status' : 'alert'}
      className="absolute bottom-24 left-1/2 z-[1001] flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-lg border bg-white px-4 py-2 text-sm text-gray-800 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
    >
      {empty ? (
        <span>Nothing recorded here for {formatYear(year)}. Move the map or the year, or turn on another layer.</span>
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
