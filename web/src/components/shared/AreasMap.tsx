import { useMemo } from 'react';
import L from 'leaflet';
import { GeoJSON, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from '@/lib/visualization/geospatial-types';
import { LandBackdrop, SeaOver } from '../visualizations/map-layers/LandBackdrop';

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;

export type Area = { id: string; name: string; geometry: GeoJSON.Geometry };

/** Several named areas at once, on a map that opens on all of them. */
export default function AreasMap({ areas }: { areas: Area[] }) {
  const bounds = useMemo(() => areas.reduce((all, { geometry }) => all.extend(L.geoJSON(geometry).getBounds()), L.latLngBounds([])).pad(0.15), [areas]);
  return (
    <MapContainer key={bounds.toBBoxString()} bounds={bounds} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {areas.map(({ id, name, geometry }) => (
        <GeoJSON key={id} data={geometry} style={{ color: 'var(--primary)', weight: 1.5, dashArray: '5 5', fillColor: 'var(--primary)', fillOpacity: 0.2 }}>
          <Tooltip permanent={areas.length < 8} direction="center" className="story-territory">{name}</Tooltip>
        </GeoJSON>
      ))}
      <SeaOver />
    </MapContainer>
  );
}
