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

/**
 * The sea, laid over areas that were only ever outlined roughly, so that a box round Italy colors Italy.
 * What belongs on the water goes in a pane above 410.
 */
export function SeaOver() {
  const { data } = useWorldOutline();
  const sea = useMemo(() => {
    if (!data) return null;
    const rings = flatLand(data).features.flatMap(({ geometry }) => geometry.coordinates);
    const world = [[-540, -90], [540, -90], [540, 90], [-540, 90], [-540, -90]];
    // Drawn by even and odd, the land is a hole in the sea and a lake a hole in the land
    // and each is drawn once: what crosses the 180° meridian is already there at both edges
    const lines = new Map([0, 360, -360].flatMap((by) => rings.map((ring) => ring.map(([lng, lat]) => [lng + by, lat]))).map((ring) => [`${ring.length} ${ring[0].map((x) => x.toFixed(3))}`, ring]));
    return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [world, ...lines.values()] } };
  }, [data]);
  return (
    <Pane name="sea" style={{ zIndex: 410, pointerEvents: 'none' }}>
      {sea && <GeoJSON data={sea} interactive={false} style={{ fillColor: 'var(--map-water)', fillOpacity: 1, fillRule: 'evenodd', color: 'var(--map-coast)', weight: 0.75 }} />}
    </Pane>
  );
}
