import L from 'leaflet';
import { useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from '@/lib/visualization/geospatial-types';
import { LandBackdrop } from '../visualizations/map-layers/LandBackdrop';

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;

export type Place = { id: string; name: string; at: [number, number] };

/** Named dots on a map that opens on all of them. The chosen one is marked, and keeps its name in view. */
export default function PlacesMap({ places, chosen, onChoose }: { places: Place[]; chosen: string | null; onChoose: (id: string) => void }) {
  const bounds = useMemo(() => L.latLngBounds(places.map(({ at }) => at)).pad(0.15), [places]);
  return (
    <MapContainer bounds={bounds} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {places.map(({ id, name, at }) => {
        const on = id === chosen;
        return (
          <CircleMarker
            key={`${id}-${on}`}
            center={at}
            radius={on ? 9 : 6}
            pathOptions={{ color: 'var(--card)', weight: 2, fillColor: on ? 'var(--highlight)' : 'var(--primary)', fillOpacity: 1 }}
            eventHandlers={{ click: () => onChoose(id) }}
          >
            <Tooltip direction="right" offset={[8, 0]} permanent={on}>{name}</Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
