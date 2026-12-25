import { useMemo } from 'react';
import { GeoJSON, Pane } from 'react-leaflet';
import { flatLand } from '@/lib/geo/flat-land';
import { useWorldOutline } from '@/hooks/use-world-outline';

/** Leaflet's own tiles are at 200, so these coasts show only where no tile has arrived. */
export const LAND_PANE = 'land';

/** `beyond` draws the world again on either side, for a map centred near the 180° meridian. */
export function LandBackdrop({ beyond = false }: { beyond?: boolean }) {
  const { data } = useWorldOutline();
  const land = useMemo(() => {
    if (!data) return data;
    const once = flatLand(data);
    if (!beyond) return once;
    const shifted = (by: number) => once.features.map((shape) => ({ ...shape, geometry: { ...shape.geometry, coordinates: shape.geometry.coordinates.map((ring) => ring.map(([lng, lat]) => [lng + by, lat])) } }));
    return { ...once, features: [...once.features, ...shifted(360), ...shifted(-360)] };
  }, [data, beyond]);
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
