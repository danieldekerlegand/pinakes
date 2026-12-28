import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { CircleMarker, GeoJSON, MapContainer, Pane, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from '@/lib/visualization/geospatial-types';
import { LandBackdrop, SeaOver } from '../visualizations/map-layers/LandBackdrop';

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;

export type Area = { id: string; name: string; geometry: GeoJSON.Geometry };

/** The span of most of them: a few spoken far overseas would leave the rest a speck. */
function middle(at: [number, number][]): [number, number][] {
  if (at.length < 10) return at;
  const [lats, lngs] = [0, 1].map((i) => at.map((point) => point[i]).sort((a, b) => a - b));
  const [low, high] = [Math.floor(at.length * 0.15), Math.ceil(at.length * 0.85) - 1];
  return [[lats[low], lngs[low]], [lats[high], lngs[high]]];
}

function Frame({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap();
  useEffect(() => { map.fitBounds(bounds, { maxZoom: 6, animate: false }); }, [map, bounds]);
  return null;
}

/** Several named areas at once, on a map that opens on all of them. */
export default function AreasMap({ areas, dots = [] }: { areas: Area[]; dots?: { id: string; name: string; at: [number, number] }[] }) {
  const bounds = useMemo(() => areas.reduce((all, { geometry }) => all.extend(L.geoJSON(geometry).getBounds()), L.latLngBounds(middle(dots.map(({ at }) => at)))).pad(0.15), [areas, dots]);
  return (
    <MapContainer center={bounds.getCenter()} zoom={2} minZoom={1} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <Frame bounds={bounds} />
      <LandBackdrop />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {areas.map(({ id, name, geometry }) => (
        <GeoJSON key={id} data={geometry} style={{ color: 'var(--primary)', weight: 1.5, dashArray: '5 5', fillColor: 'var(--primary)', fillOpacity: 0.2 }}>
          <Tooltip permanent={areas.length < 8} direction="center" className="story-territory">{name}</Tooltip>
        </GeoJSON>
      ))}
      {areas.length > 0 && <SeaOver />}
      <Pane name="dots" style={{ zIndex: 450 }}>
        {dots.map(({ id, name, at }) => (
          <CircleMarker key={id} center={at} radius={4} pathOptions={{ color: 'var(--card)', weight: 1, fillColor: 'var(--highlight)', fillOpacity: 0.9 }}><Tooltip>{name}</Tooltip></CircleMarker>
        ))}
      </Pane>
    </MapContainer>
  );
}
