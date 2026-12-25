import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import { GeoJSON, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { LandBackdrop } from "@/components/visualizations/map-layers/LandBackdrop";
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from "@/lib/visualization/geospatial-types";
import type { StoryStep } from "@/pages/stories";

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;
type Territories = GeoJSON.FeatureCollection<GeoJSON.Geometry | null, { civilizationId: string; name: string; timePeriod: { start: number | null; end: number | null } }>;

const pin = (label: number, current: boolean) =>
  L.divIcon({ className: "", iconSize: [28, 28], html: `<span class="story-pin${current ? " story-pin-current" : ""}">${label}</span>` });

function Camera({ step }: { step: StoryStep }) {
  const map = useMap();
  useEffect(() => {
    if (!step.mapCenter) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The stories were written for a wide window; from further off a place shows what it is near
    map.flyTo(step.mapCenter, step.mapZoom - (map.getSize().x < 640 ? 2 : 1), { animate: !still, duration: 1.6 });
  }, [map, step]);
  return null;
}

/** Where the story is now, how it got there, and whose lands lay around it that year. */
export default function StoryMap({ steps, current, onChoose }: { steps: StoryStep[]; current: number; onChoose: (step: number) => void }) {
  const { data } = useQuery<Territories>({ queryKey: ["/api/map/civilizations"], staleTime: Infinity });
  const step = steps[current];
  const around = useMemo(
    () => (data?.features ?? []).filter(({ geometry, properties: { timePeriod: { start, end } } }) =>
      geometry && start !== null && start <= step.timePoint && (end ?? Infinity) >= step.timePoint),
    [data, step],
  );
  const reached = steps.slice(0, current + 1).flatMap(({ mapCenter }, i) => (mapCenter ? [{ i, at: mapCenter }] : []));
  return (
    <MapContainer center={step.mapCenter ?? [20, 0]} zoom={step.mapZoom - 1} minZoom={1} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {around.map((territory) => (
        <GeoJSON key={territory.properties.civilizationId} data={territory as GeoJSON.Feature} interactive={false} style={{ color: "var(--primary)", weight: 1, opacity: 0.7, fillColor: "var(--primary)", fillOpacity: 0.12 }}>
          <Tooltip permanent direction="center" className="story-territory">{territory.properties.name}</Tooltip>
        </GeoJSON>
      ))}
      <Polyline positions={reached.map(({ at }) => at)} pathOptions={{ color: "var(--highlight)", weight: 3, dashArray: "8 6" }} />
      {reached.map(({ i, at }) => (
        <Marker key={i} position={at} icon={pin(i + 1, i === current)} zIndexOffset={i === current ? 1000 : i} title={`Step ${i + 1}`} eventHandlers={{ click: () => onChoose(i) }} />
      ))}
      <Camera step={step} />
    </MapContainer>
  );
}
