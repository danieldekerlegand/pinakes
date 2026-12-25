import { useMemo } from 'react';
import { GeoJSON, Pane } from 'react-leaflet';
import { flatLand } from '@/lib/geo/flat-land';
import { useWorldOutline } from '@/hooks/use-world-outline';

/** Leaflet's own tiles are at 200, so these coasts show only where no tile has arrived. */
export const LAND_PANE = 'land';

export function LandBackdrop() {
  const { data } = useWorldOutline();
  const land = useMemo(() => data && flatLand(data), [data]);
  return (
    <Pane name={LAND_PANE} style={{ zIndex: 150, pointerEvents: 'none' }}>
      {land && (
        <GeoJSON
          data={land}
          interactive={false}
          style={{ fillColor: 'var(--map-land)', fillOpacity: 1, color: 'var(--map-coast)', weight: 0.75 }}
        />
      )}
    </Pane>
  );
}
