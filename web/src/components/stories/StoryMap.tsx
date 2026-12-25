import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { geoContains } from "d3-geo";
import L from "leaflet";
import { GeoJSON, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { LandBackdrop } from "@/components/visualizations/map-layers/LandBackdrop";
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from "@/lib/visualization/geospatial-types";
import { storyPath, type Stop } from "@/lib/story-path";
import type { StoryStep } from "@/pages/stories";

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;
type Territories = GeoJSON.FeatureCollection<GeoJSON.Geometry | null, { civilizationId: string; name: string; timePeriod: { start: number | null; end: number | null } }>;

const pin = (label: number, current: boolean) =>
  L.divIcon({ className: "", iconSize: [28, 28], html: `<span class="story-pin${current ? " story-pin-current" : ""}">${label}</span>` });

function Camera({ step, at }: { step: StoryStep; at?: Stop }) {
  const map = useMap();
  useEffect(() => {
    if (!at) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The stories were written for a wide window; from further off a place shows what it is near
    const { x: width } = map.getSize();
    // Nor so far that the world no longer fills the window
    const fills = Math.ceil(Math.log2(width / 256));
    map.flyTo(at, Math.max(fills, step.mapZoom - (width < 640 ? 2 : 1)), { animate: !still, duration: 1.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place changes with the step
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
  const placed = steps.slice(0, current + 1).flatMap(({ mapCenter }, i) => (mapCenter ? [{ i, mapCenter }] : []));
  const { at, legs } = storyPath(placed.map(({ mapCenter }) => mapCenter));
  const reached = placed.map(({ i }, n) => ({ i, at: at[n] }));
  /** A land is named when the step speaks of it, or happens in it. */
  const named = ({ geometry, properties: { name } }: Territories["features"][number]) =>
    step.text.includes(name) || step.text.includes(name.replace(/ (Empire|Dynasty|Civilization|Kingdom|Caliphate)$/, "")) ||
    (step.mapCenter !== null && geometry !== null && geoContains(geometry, [step.mapCenter[1], step.mapCenter[0]]));
  return (
    <MapContainer center={step.mapCenter ?? [20, 0]} zoom={step.mapZoom - 1} minZoom={1} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop beyond />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {around.map((territory) => (
        <GeoJSON key={`${territory.properties.civilizationId} ${current}`} data={territory as GeoJSON.Feature} interactive={false} style={{ color: "var(--primary)", weight: 1, opacity: 0.7, dashArray: "5 5", fillColor: "var(--primary)", fillOpacity: named(territory) ? 0.16 : 0.05 }}>
          {named(territory) && <Tooltip permanent direction="center" className="story-territory">{territory.properties.name}</Tooltip>}
        </GeoJSON>
      ))}
      <Polyline positions={legs} pathOptions={{ color: "var(--highlight)", weight: 3, dashArray: "8 6" }} />
      {reached.map(({ i, at }) => (
        <Marker key={i} position={at} icon={pin(i + 1, i === current)} zIndexOffset={i === current ? 1000 : i} title={`Step ${i + 1}`} eventHandlers={{ click: () => onChoose(i) }} />
      ))}
      <Camera step={step} at={reached.find(({ i }) => i === current)?.at} />
    </MapContainer>
  );
}
