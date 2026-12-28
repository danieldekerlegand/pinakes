import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { CircleMarker, GeoJSON, MapContainer, Pane, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from '@/lib/visualization/geospatial-types';
import type { CorpusRecord, RecordArea } from '@/lib/record';
import { LandBackdrop, SeaOver } from '../visualizations/map-layers/LandBackdrop';

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;

/** As near as shows the whole of the area drawn. */
function Frame({ shown, place }: Pick<CorpusRecord, 'place'> & { shown: RecordArea | undefined }) {
  const map = useMap();
  useEffect(() => {
    const bounds = shown && L.geoJSON(shown.geometry).getBounds();
    if (bounds?.isValid()) map.fitBounds(bounds.pad(0.2), { maxZoom: 6, animate: false });
    else if (place) map.setView(place, 3, { animate: false });
  }, [map, shown, place]);
  return null;
}

export default function RecordMap({ areas, place, shown }: Pick<CorpusRecord, 'areas' | 'place'> & { shown: RecordArea | undefined }) {
  const style = useMemo(() => ({ color: 'var(--primary)', weight: 2, dashArray: '6 5', fillColor: 'var(--primary)', fillOpacity: 0.25 }), []);
  return (
    <MapContainer center={[20, 0]} zoom={2} minZoom={1} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {shown && <GeoJSON key={areas.indexOf(shown)} data={shown.geometry} style={{ ...style, ...(shown.geometry.type.endsWith('LineString') && { fill: false, weight: 3, dashArray: undefined }) }} />}
      {shown?.geometry.type.endsWith('Polygon') && <SeaOver />}
      <Pane name="place" style={{ zIndex: 450 }}>
      {place && <CircleMarker center={place} radius={7} pathOptions={{ color: 'var(--card)', weight: 2, fillColor: 'var(--highlight)', fillOpacity: 1 }} />}
      </Pane>
      <Frame shown={shown} place={place} />
    </MapContainer>
  );
}
