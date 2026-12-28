import { prefersStill } from "@/hooks/use-motion";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { geoContains } from "d3-geo";
import L from "leaflet";
import { GeoJSON, MapContainer, Marker, Pane, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { LandBackdrop, SeaOver } from "@/components/visualizations/map-layers/LandBackdrop";
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from "@/lib/visualization/geospatial-types";
import { languageName } from "@/lib/language-name";
import { storyPath, type Stop } from "@/lib/story-path";
import type { StoryStep } from "@/pages/stories";

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;
type Territories = GeoJSON.FeatureCollection<GeoJSON.Geometry | null, { civilizationId: string; name: string; timePeriod: { start: number | null; end: number | null } }>;

const pin = (label: number, state: "" | " story-pin-current" | " story-pin-next") =>
  L.divIcon({ className: "", iconSize: [28, 28], html: `<span class="story-pin${state}">${label}</span>` });

function Camera({ step, at, whole }: { step: StoryStep; at?: Stop; /** All its stops, when the story has only begun */ whole?: Stop[] }) {
  const map = useMap();
  useEffect(() => {
    if (!at) return;
    const still = prefersStill();
    // The stories were written for a wide window; from further off a place shows what it is near
    const { x: width } = map.getSize();
    // Nor so far that the world no longer fills the window
    const fills = Math.ceil(Math.log2(width / 256));
    if (whole) {
      map.flyToBounds(L.latLngBounds(whole), { padding: width < 640 ? [30, 30] : [60, 60], maxZoom: 5, animate: !still, duration: 1.6 });
      return;
    }
    map.flyTo(at, Math.max(fills, step.mapZoom - (width < 640 ? 2 : 1)), { animate: !still, duration: 1.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place changes with the step
  }, [map, step]);
  return null;
}

/** Where the story is now, how it got there, and the lands it speaks of as they lay that year. */
export default function StoryMap({ steps, current, onChoose }: { steps: StoryStep[]; current: number; onChoose: (step: number) => void }) {
  const { data } = useQuery<Territories>({ queryKey: ["/api/map/civilizations"], staleTime: Infinity });
  const step = steps[current];
  const around = useMemo(
    () => (data?.features ?? []).filter(({ geometry, properties: { timePeriod: { start, end } } }) =>
      geometry && start !== null && start <= step.timePoint && (end ?? Infinity) >= step.timePoint),
    [data, step],
  );
  const placed = steps.flatMap(({ mapCenter }, i) => (mapCenter ? [{ i, mapCenter }] : []));
  const { at, legs: ahead } = storyPath(placed.map(({ mapCenter }) => mapCenter));
  const { legs } = storyPath(placed.filter(({ i }) => i <= current).map(({ mapCenter }) => mapCenter));
  const reached = placed.map(({ i }, n) => ({ i, at: at[n] }));
  const here = reached.find(({ i }) => i === current)?.at as [number, number] | undefined;
  /** A land is drawn when the step speaks of it, or happens in it. */
  const named = ({ geometry, properties: { name } }: Territories["features"][number]) =>
    step.text.includes(name) || step.text.includes(name.replace(/ (Empire|Dynasty|Civilization|Kingdom|Caliphate)$/, "")) ||
    (step.mapCenter !== null && geometry !== null && geoContains(geometry, [step.mapCenter[1], step.mapCenter[0]]));
  return (
    <MapContainer center={step.mapCenter ?? [20, 0]} zoom={step.mapZoom - 1} minZoom={1} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
      <LandBackdrop beyond />
      <TileLayer url={plain.url} attribution={plain.attribution} minZoom={plain.minZoom} maxZoom={plain.maxZoom} className="map-tiles" />
      {around.filter(named).map((territory) => (
        <GeoJSON key={`${territory.properties.civilizationId} ${current}`} data={territory as GeoJSON.Feature} interactive={false} style={{ color: "var(--primary)", weight: 1, opacity: 0.7, dashArray: "5 5", fillColor: "var(--primary)", fillOpacity: 0.16 }}>
          {/* Under the stop, whose language stands over it; a phone has no room for both */}
          {window.innerWidth >= 640 && <Tooltip permanent direction="bottom" offset={[0, 18]} className="story-territory">{territory.properties.name}</Tooltip>}
        </GeoJSON>
      ))}
      <SeaOver />
      <Pane name="order" style={{ zIndex: 450 }}>
        <Polyline positions={ahead} pathOptions={{ color: "var(--muted-foreground)", weight: 2, opacity: 0.6, lineCap: "round", dashArray: "0 9" }} />
        <Polyline positions={legs} pathOptions={{ color: "var(--highlight)", weight: 3, lineCap: "round", dashArray: "0 9" }} />
      </Pane>
      {reached.map(({ i, at }) => (
        <Marker key={i} position={at} icon={pin(i + 1, i === current ? " story-pin-current" : i > current ? " story-pin-next" : "")} zIndexOffset={i === current ? 1000 : i} title={`Step ${i + 1}`} eventHandlers={{ click: () => onChoose(i) }}>
          {/* What is spoken at the stop it has come to; where there is room, at those before it too */}
          {(i === current || (i < current && window.innerWidth >= 1024)) && steps[i].highlightedEntities.length > 0 && <Tooltip key={`${i} ${current}`} permanent direction={i === current ? "top" : !here || at[1] >= here[1] ? "right" : "left"} offset={i === current ? [0, -12] : !here || at[1] >= here[1] ? [14, 0] : [-14, 0]} className={i === current ? "story-territory story-spoken" : "story-territory"}>{steps[i].highlightedEntities.slice(0, i === current ? 2 : 1).map((code) => languageName(code)).join(", ")}</Tooltip>}
        </Marker>
      ))}
      <Camera step={step} at={reached.find(({ i }) => i === current)?.at} whole={current === 0 && at.length > 1 ? at : undefined} />
    </MapContainer>
  );
}
