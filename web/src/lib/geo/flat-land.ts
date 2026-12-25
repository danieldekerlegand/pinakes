import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';

/** A ring over the 180° meridian, carried on past it instead of doubling back across the world. */
export function unwrapRing(ring: Position[]): Position[] {
  let turn = 0;
  const out = ring.map(([lng, lat], i) => {
    const step = i === 0 ? 0 : lng - ring[i - 1][0];
    if (Math.abs(step) > 180) turn -= 360 * Math.sign(step);
    return [lng + turn, lat];
  });
  // Antarctica goes all the way round, and is closed along the foot of the map
  if (turn !== 0) out.push([out[out.length - 1][0], -90], [out[0][0], -90], out[0]);
  return out;
}

/** The land as a flat map needs it: what crosses the meridian is drawn at both edges. */
export function flatLand(land: FeatureCollection | Feature): FeatureCollection<Polygon> {
  const shapes = land.type === 'FeatureCollection' ? land.features : [land];
  const rings = shapes.flatMap(({ geometry }) =>
    geometry.type === 'MultiPolygon' ? (geometry as MultiPolygon).coordinates : [(geometry as Polygon).coordinates]);
  return {
    type: 'FeatureCollection',
    features: rings.flatMap((polygon) => {
      const outer = unwrapRing(polygon[0]);
      const lngs = outer.map(([lng]) => lng);
      const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
      // A lake goes with its land when that is carried past the meridian
      const flat = [outer, ...polygon.slice(1).map(unwrapRing).map((lake) => {
        const by = lake[0][0] > east ? -360 : lake[0][0] < west ? 360 : 0;
        return lake.map(([lng, lat]) => [lng + by, lat]);
      })];
      const shifts = [0, ...(east > 180 ? [-360] : []), ...(west < -180 ? [360] : [])];
      return shifts.map((by) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Polygon' as const, coordinates: flat.map((ring) => ring.map(([lng, lat]) => [lng + by, lat])) },
      }));
    }),
  };
}
