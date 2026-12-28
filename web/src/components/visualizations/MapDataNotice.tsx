import { useEffect } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import { Button } from '../ui/button';
import { formatYear } from '@/lib/data-explorer/format-year';
import { LAND_PANE } from './map-layers/LandBackdrop';
import { DEFAULT_LAYER_CONFIGS } from '../../lib/visualization/geospatial-types';

/** A visible layer: its id, whether it is loading, whether it failed, and how to try again. */
export type LayerQuery = [id: string, loading: boolean, failed: boolean, retry: () => unknown];

/** Whether any of a drawn mark lies in the part of the map on screen. */
function inView(mark: L.Layer, view: L.LatLngBounds): boolean {
  if (mark.options.pane === LAND_PANE) return false; // the ground, not a record
  if (mark instanceof L.Polyline) return !mark.isEmpty() && view.intersects(mark.getBounds());
  if (mark instanceof L.Marker || mark instanceof L.CircleMarker) return view.contains(mark.getLatLng());
  // Heat layers are neither markers nor paths, and keep their points in `_latlngs`.
  const points = (mark as unknown as { _latlngs?: L.LatLngExpression[] })._latlngs;
  return Array.isArray(points) && points.some((point) => view.contains(point));
}

/** Reports how many markers and shapes are on screen, whichever layer drew them. */
export function DrawnCount({ onChange }: { onChange: (count: number | null) => void }) {
  const map = useMap();
  useEffect(() => {
    let timer: number | undefined;
    const count = (again: boolean) => {
      let drawn = 0;
      const view = map.getBounds();
      map.eachLayer((mark) => void (drawn += Number(inView(mark, view))));
      // Large layers can take a moment more to come, so nothing is believed only the second time
      if (drawn === 0 && !again) timer = window.setTimeout(() => count(true), 500);
      else onChange(drawn);
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => count(false), 250);
    };
    map.on('layeradd layerremove moveend', later);
    later();
    return () => {
      window.clearTimeout(timer);
      map.off('layeradd layerremove moveend', later);
      onChange(null);
    };
  }, [map, onChange]);
  return null;
}

const layerName = (id: string) => DEFAULT_LAYER_CONFIGS.find((l) => l.id === id)?.name ?? id.replace(/-/g, ' ');

/** Says why a map is empty: a layer could not be read, or nothing is recorded there and then. */
export function MapDataNotice({ layers, drawn, year, undrawable = [], retryColors, onLayers }: {
  layers: LayerQuery[];
  drawn: number | null;
  year: number;
  /** Visible layers this kind of map has no way to draw. */
  undrawable?: string[];
  /** How to ask again for the families, which give languages their colors, when they could not be loaded. */
  retryColors?: () => unknown;
  /** Opens the list of layers. Given when none is on. */
  onLayers?: () => void;
}) {
  const failed = layers.filter(([, , isError]) => isError);
  const empty = layers.length + undrawable.length > 0 && drawn === 0 && failed.length === 0 && !layers.some(([, loading]) => loading);
  // This one draws what the other layers hold, so alone it has nothing, wherever the map is.
  const needsAnother = layers.length > 0 && layers.every(([id]) => id === 'density-heatmap');
  if (failed.length === 0 && !empty && undrawable.length === 0 && !retryColors && !onLayers) return null;

  return (
    <div
      role={failed.length > 0 || retryColors ? 'alert' : 'status'}
      className="absolute bottom-24 left-1/2 z-[1001] flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm text-foreground shadow-lg"
    >
      {onLayers && (
        <>
          <span>No layer is on, so there is nothing to see but the land.</span>
          <Button size="sm" variant="outline" onClick={onLayers}>Choose layers</Button>
        </>
      )}
      {empty && layers.length > 0 && (
        <span>
          {needsAnother
            ? 'The density heatmap sums up the other layers. Turn one on to see it.'
            : `Nothing recorded here for ${formatYear(year)}. Move the map or the year, or turn on another layer.`}
        </span>
      )}
      {undrawable.length > 0 && (
        <span>The 3D map cannot show {undrawable.map(layerName).join(', ')}. Open the flat map to see it.</span>
      )}
      {(failed.length > 0 || retryColors) && (
        <>
          <span>{failed.length > 0 ? `Could not load ${failed.map(([id]) => layerName(id)).join(', ')}.` : 'The language families could not be loaded, so all languages have one color.'}</span>
          <Button size="sm" variant="outline" onClick={() => { failed.forEach(([, , , retry]) => void retry()); void retryColors?.(); }}>
            Try again
          </Button>
        </>
      )}
    </div>
  );
}
