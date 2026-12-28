/**
 * Immersive globe & virtual museum (US-009).
 *
 * A single deck.gl surface with a three-way toggle — flat map ⇄ 3D globe ⇄
 * virtual museum — over the existing temporal/migration data. The whole flow
 * degrades gracefully:
 *   - WebGL2 + WebXR are feature-detected (`useImmersiveSupport`,
 *     `scenes.detectImmersiveSupport`). Without WebGL2 only the flat map is
 *     offered; without WebXR the 3D scenes still render on-screen (mouse-drag),
 *     just without a headset session.
 *   - The globe runs a time-space fly-through that follows each migration path in
 *     chronological order (`buildFlyThroughPath`).
 *   - The museum renders real glTF/3D models only where a public-domain model
 *     exists (`selectMuseumArtifacts`); every other artifact gets a placeholder
 *     pedestal, clearly labeled.
 */
import { formatYear } from '@/lib/data-explorer/format-year';
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { rgb, useLandLayers } from "@/hooks/use-land-layers";
import { DeckGL } from "@deck.gl/react";
import { MapView, _GlobeView as GlobeView, FlyToInterpolator } from "@deck.gl/core";
import { PathLayer, ScatterplotLayer, ColumnLayer } from "@deck.gl/layers";
import { ScenegraphLayer } from "@deck.gl/mesh-layers";
import { Globe, Landmark, Map as MapIcon, Pause, Play } from "lucide-react";
import { Link } from "wouter";

import { Button } from "@/components/ui/button";
import { recordPath } from "@/lib/record";
import {
  buildFlyThroughPath,
  selectMuseumArtifacts,
  selectSceneMode,
  countRenderableModels,
  type FlyThroughKeyframe,
  type MuseumArtifact,
  type MuseumArtifactInput,
  type RouteFeatureLike,
  type SceneMode,
} from "@/lib/immersive/scenes";
import { useImmersiveSupport } from "@/lib/immersive/use-immersive-support";
import {
  resolveModelAssets,
  type MediaManifestResponse,
} from "@/lib/media-manifest";

interface RouteCollection {
  features?: RouteFeatureLike[];
}
interface CivFeature {
  id?: string;
  geometry?: { type: string; coordinates: unknown } | null;
  properties?: Record<string, unknown> | null;
}
interface CivCollection {
  features?: CivFeature[];
}
interface MaterialCultureItem {
  id: string;
  name: string;
  category?: string;
  originCoordinates?: [number, number]; // [lat, lng]
  associatedLanguages?: string[];
  modelUrl?: string | null;
  modelLicense?: string | null;
}
interface MaterialCultureResponse {
  items?: MaterialCultureItem[];
}

const MODE_META: Record<SceneMode, { label: string; icon: typeof Globe }> = {
  flat: { label: "Flat map", icon: MapIcon },
  globe: { label: "3D globe", icon: Globe },
  museum: { label: "Virtual museum", icon: Landmark },
};

/** The journeys named from the start, each with a color of its own; the rest of the routes lie faint beneath them. */
const TOLD: Record<string, string> = {
  "out-of-africa": "var(--viz-1)", "land-bridge-americas": "var(--viz-2)", "austronesian-expansion": "var(--viz-3)", "silk-road": "var(--viz-4)", "viking-expansion": "var(--viz-5)",
};

/** The whole globe, nearly filling the frame of a phone or of a desktop. */
const GLOBE_HOME = { longitude: 20, latitude: 25, zoom: window.innerWidth < 640 ? 1.2 : 1.9 + Math.log2(Math.max(320, window.innerHeight - 384) / 516), pitch: 0, bearing: 0 };
const MAP_HOME = { longitude: 20, latitude: 25, zoom: 1.4, pitch: 0, bearing: 0 };

/** Centroid of a Point/Polygon geometry as [lng, lat], or null. */
function geometryCentroid(geometry: unknown): [number, number] | null {
  const g = geometry as { type?: string; coordinates?: unknown } | null;
  if (!g || !Array.isArray(g.coordinates)) return null;
  if (g.type === "Point") {
    const [lng, lat] = g.coordinates as number[];
    if (typeof lng === "number" && typeof lat === "number") return [lng, lat];
    return null;
  }
  // Fallback: average all leaf [lng,lat] pairs.
  let sx = 0;
  let sy = 0;
  let n = 0;
  const walk = (arr: unknown): void => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === "number" && typeof arr[1] === "number") {
      sx += arr[0] as number;
      sy += arr[1] as number;
      n += 1;
      return;
    }
    arr.forEach(walk);
  };
  walk(g.coordinates);
  return n > 0 ? [sx / n, sy / n] : null;
}

export default function ImmersivePage() {
  const support = useImmersiveSupport();
  const [requestedMode, setRequestedMode] = useState<SceneMode>("globe");
  const [playing, setPlaying] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);
  const [only, setOnly] = useState<string | null>(null);
  const [selectedArtifact, setSelectedArtifact] = useState<string | null>(null);

  const routesQ = useQuery<RouteCollection>({ queryKey: ["/api/map/routes"] });
  const civsQ = useQuery<CivCollection>({ queryKey: ["/api/map/civilizations"] });
  const materialQ = useQuery<MaterialCultureResponse>({ queryKey: ["/api/material-culture"] });
  const mediaManifestQ = useQuery<MediaManifestResponse>({
    queryKey: ["/api/media-manifest"],
    staleTime: 15 * 60 * 1000,
  });

  // Which mode we actually render (degrade a requested-but-unavailable mode).
  const selection = useMemo(() => selectSceneMode(requestedMode, support), [requestedMode, support]);
  const mode = selection.mode;

  // --- Data projections -----------------------------------------------------
  const routeFeatures = routesQ.data?.features ?? [];

  const routePaths = useMemo(
    () =>
      routeFeatures
        .map((f) => {
          const coords = (f.geometry as { coordinates?: unknown } | null)?.coordinates;
          const path = Array.isArray(coords)
            ? (coords.filter(
                (p) => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number",
              ) as [number, number][])
            : [];
          // The short way over the 180° line, and not back around the world
          for (let i = 1; i < path.length; i++) path[i] = [path[i][0] + 360 * Math.round((path[i - 1][0] - path[i][0]) / 360), path[i][1]];
          const name = (f.properties?.name as string) ?? "route";
          return { name, path, id: String(f.properties?.routeId ?? "") };
        })
        .filter((r) => r.path.length >= 2),
    [routeFeatures],
  );

  const civPoints = useMemo(
    () =>
      (civsQ.data?.features ?? [])
        .map((f) => {
          const c = geometryCentroid(f.geometry);
          if (!c) return null;
          return {
            id:
              (f.properties?.civilizationId as string) ??
              (f.id as string) ??
              (f.properties?.id as string) ??
              "",
            name: (f.properties?.name as string) ?? "civilization",
            position: c,
          };
        })
        .filter((x): x is { id: string; name: string; position: [number, number] } => x !== null),
    [civsQ.data],
  );

  const flyThrough = useMemo<FlyThroughKeyframe[]>(
    () => buildFlyThroughPath(only ? routeFeatures.filter(({ properties }) => properties?.routeId === only) : routeFeatures),
    [routeFeatures, only],
  );

  const artifacts = useMemo<MuseumArtifact[]>(() => {
    const inputs: MuseumArtifactInput[] = (materialQ.data?.items ?? []).map((it) => ({
      id: it.id,
      name: it.name,
      category: it.category ?? null,
      cultureName: it.associatedLanguages?.[0] ?? null,
      modelUrl: it.modelUrl ?? null,
      license: it.modelLicense ?? null,
      coordinates:
        Array.isArray(it.originCoordinates) &&
        typeof it.originCoordinates[0] === "number" &&
        typeof it.originCoordinates[1] === "number"
          ? { lat: it.originCoordinates[0], lng: it.originCoordinates[1] }
          : null,
    }));
    const civilizationCoordinates = new Map(
      civPoints.map((point) => [point.id, { lat: point.position[1], lng: point.position[0] }]),
    );
    const manifestModels = resolveModelAssets(mediaManifestQ.data?.assets)
      .map<MuseumArtifactInput | null>((asset) => {
        const coordinates = civilizationCoordinates.get(asset.entityId);
        if (!coordinates) return null;
        return {
          id: `${asset.entityType}:${asset.entityId}:${asset.url}`,
          name: asset.title,
          category: "real model",
          cultureName: asset.entityId,
          modelUrl: asset.url,
          license: asset.license,
          attribution: `${asset.attribution} · ${asset.source}`,
          coordinates,
        };
      })
      .filter((input): input is MuseumArtifactInput => input !== null);
    return selectMuseumArtifacts([...inputs, ...manifestModels]).filter((a) => a.coordinates);
  }, [civPoints, materialQ.data, mediaManifestQ.data]);

  const renderableModels = countRenderableModels(artifacts);

  // --- Fly-through animation (globe only) -----------------------------------
  const [viewState, setViewState] = useState<Record<string, unknown>>(GLOBE_HOME);

  useEffect(() => {
    // Reset framing when the mode changes.
    setPlaying(false);
    setFrameIndex(0);
    setViewState(mode === "flat" ? MAP_HOME : GLOBE_HOME);
  }, [mode]);

  useEffect(() => {
    if (!playing || mode !== "globe" || flyThrough.length === 0) return;
    const timer = setInterval(() => {
      setFrameIndex((i) => (i + 1) % flyThrough.length);
    }, 2600);
    return () => clearInterval(timer);
  }, [playing, mode, flyThrough.length]);

  useEffect(() => {
    if (!playing || mode !== "globe" || flyThrough.length === 0) return;
    const kf = flyThrough[frameIndex];
    setViewState({
      longitude: kf.longitude,
      latitude: kf.latitude,
      zoom: Math.max(kf.zoom, 2),
      pitch: 0,
      bearing: 0,
      transitionDuration: 2200,
      transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }),
    });
  }, [playing, mode, frameIndex, flyThrough]);

  const land = useLandLayers(mode !== "flat");

  /** The migration being told, drawn over the rest */
  const followed = playing && mode === "globe" ? flyThrough[frameIndex]?.label : undefined;

  // --- Layers ---------------------------------------------------------------
  const layers = useMemo(() => {
    if (mode === "museum") {
      const modelArtifacts = artifacts.filter((a) => a.hasModel && a.coordinates);
      const placeholderArtifacts = artifacts.filter((a) => !a.hasModel && a.coordinates);
      // `scenegraph` is one model URL per layer, so render one layer per distinct
      // public-domain glTF/GLB URL (empty until such models exist in the corpus).
      const modelUrls = Array.from(new Set(modelArtifacts.map((a) => a.modelUrl!)));
      const modelLayers = modelUrls.map(
        (url, i) =>
          new ScenegraphLayer<MuseumArtifact>({
            id: `artifact-models-${i}`,
            data: modelArtifacts.filter((a) => a.modelUrl === url),
            scenegraph: url,
            getPosition: (d) => [d.coordinates!.lng, d.coordinates!.lat],
            getOrientation: [0, 0, 90],
            sizeScale: 40_000,
            pickable: true,
            _lighting: "pbr",
            onClick: (info) => info.object && setSelectedArtifact(info.object.id),
          }),
      );
      return [
        ...land,
        // Placeholder pedestals for artifacts without a public-domain 3D model.
        new ColumnLayer<MuseumArtifact>({
          id: "artifact-pedestals",
          data: placeholderArtifacts,
          diskResolution: 12,
          radius: 60_000,
          extruded: true,
          pickable: true,
          elevationScale: 1,
          getPosition: (d) => [d.coordinates!.lng, d.coordinates!.lat],
          getElevation: (d) => (d.id === selectedArtifact ? 500_000 : 250_000),
          getFillColor: (d) => (d.id === selectedArtifact ? rgb("var(--highlight)", 240) : rgb("var(--primary)", 200)),
          onClick: (info) => info.object && setSelectedArtifact(info.object.id),
          updateTriggers: { getElevation: selectedArtifact, getFillColor: selectedArtifact },
        }),
        ...modelLayers,
      ];
    }

    // flat + globe: migration routes + civilization markers.
    return [
      ...land,
      new PathLayer<(typeof routePaths)[number]>({
        id: "migration-routes",
        data: routePaths,
        widthUnits: "pixels",
        getWidth: (d) => (d.name === followed ? 5 : d.id in TOLD ? 3 : 1),
        getPath: (d) => d.path,
        getColor: (d) => (d.name === followed ? rgb("var(--highlight)", 255) : d.id in TOLD ? rgb(TOLD[d.id], followed ? 90 : 255) : rgb("var(--muted-foreground)", d.name === followed ? 255 : 18)),
        updateTriggers: { getWidth: followed, getColor: followed },
        pickable: true,
        capRounded: true,
        jointRounded: true,
      }),
      new ScatterplotLayer<{ name: string; position: [number, number] }>({
        id: "civilizations",
        data: civPoints,
        radiusUnits: "pixels",
        getRadius: 2,
        radiusMinPixels: 1.5,
        getPosition: (d) => d.position,
        getFillColor: rgb("var(--muted-foreground)", 150),
        pickable: true,
      }),
    ];
  }, [mode, artifacts, routePaths, civPoints, selectedArtifact, land, followed]);

  const told = Object.keys(TOLD).flatMap((id) => routePaths.find((route) => route.id === id) ?? []);
  const deckView = mode === "flat" ? new MapView({ repeat: true }) : new GlobeView({ resolution: 3 });

  const available = support ? (support.canRender3d ? (["flat", "globe", "museum"] as SceneMode[]) : (["flat"] as SceneMode[])) : (["flat", "globe", "museum"] as SceneMode[]);

  const selected = artifacts.find((a) => a.id === selectedArtifact) ?? null;
  const loading =
    routesQ.isLoading || civsQ.isLoading || materialQ.isLoading || mediaManifestQ.isLoading;

  return (
    <div className="page" data-testid="immersive-page" data-draws-3d={support ? support.canRender3d : undefined}>
      <h1 className="text-3xl sm:text-4xl">The world in the round</h1>
      <p className="mt-2 max-w-[65ch] text-muted-foreground">
        Follow the great migrations around the globe, or see where things people made come from.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="View">
          {(["globe", "flat", "museum"] as SceneMode[]).map((m) => {
            const { icon: Icon, label } = MODE_META[m];
            return (
              <Button key={m} role="tab" aria-selected={mode === m} variant="outline" className={`min-h-11 ${mode === m ? "border-primary bg-primary/10 text-primary" : ""}`} disabled={!available.includes(m)} onClick={() => setRequestedMode(m)} data-testid={`mode-${m}`}>
                <Icon className="mr-2 h-4 w-4" aria-hidden="true" />
                {label}
              </Button>
            );
          })}
        </div>
        {mode === "globe" && flyThrough.length > 0 && (
          <Button className="min-h-11 sm:ml-auto" onClick={() => { if (!playing) { setOnly(null); setFrameIndex(0); } setPlaying(!playing); }} data-testid="flythrough-toggle">
            {playing ? <Pause className="mr-2 h-4 w-4" aria-hidden="true" /> : <Play className="mr-2 h-4 w-4" aria-hidden="true" />}
            {playing ? "Pause" : "Follow the migrations"}
          </Button>
        )}
      </div>

      {mode !== "museum" && told.length > 0 && (
        <ul className="mt-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap" aria-label="Journeys">
          {told.map(({ id, name }) => (
            <li key={id} className="shrink-0">
              <button type="button" disabled={mode !== "globe"} aria-pressed={playing && only === id} onClick={() => { const stop = playing && only === id; setOnly(stop ? null : id); setFrameIndex(0); setPlaying(!stop); }}
                className="flex min-h-11 items-center gap-2 rounded-full border bg-card px-4 text-sm enabled:hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent">
                <span className="h-1 w-5 rounded-full" style={{ background: TOLD[id] }} aria-hidden="true" />{name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selection.degradedFrom && (
        <p className="mt-4 rounded-md border border-warning/50 bg-warning/5 px-4 py-3 text-sm" role="status">
          This browser cannot draw in 3D, so here is the flat map.
        </p>
      )}

      <div className="relative mt-4 h-[max(20rem,calc(100dvh-24rem))] max-sm:h-[min(90vw,60vh)] w-full overflow-hidden rounded-lg border bg-muted" style={mode === "flat" ? { background: "var(--map-water)" } : undefined}>
        <DeckGL
          key={mode === "flat" ? "flat" : "round"}
          views={deckView}
          viewState={mode === "globe" && playing ? (viewState as never) : undefined}
          initialViewState={mode === "flat" ? MAP_HOME : GLOBE_HOME}
          controller
          layers={layers}
          onViewStateChange={({ viewState: vs }) => {
            if (mode === "globe" && playing) setViewState(vs as Record<string, unknown>);
          }}
          getTooltip={({ object }) =>
            object ? { text: (object as { name?: string }).name ?? "" } : null
          }
        />
        {routesQ.isError && mode !== "museum" && <div className="absolute inset-0 flex items-center justify-center"><LoadFailed what="The migrations" retry={routesQ.refetch} className="rounded-lg border bg-card" /></div>}
        {materialQ.isError && mode === "museum" && <div className="absolute inset-0 flex items-center justify-center"><LoadFailed what="The objects" retry={materialQ.refetch} className="rounded-lg border bg-card" /></div>}
        {!loading && routesQ.data?.features?.length === 0 && mode !== "museum" && <p className="pointer-events-none absolute inset-x-0 top-4 text-center">No migration is on record yet.</p>}
        {loading && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground" role="status">Loading the globe</p>
        )}
        {mode === "globe" && playing && flyThrough[frameIndex] && (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-md border bg-card px-3 py-2 font-serif text-lg" data-testid="flythrough-label">
            {flyThrough[frameIndex].label}
            {Number.isFinite(flyThrough[frameIndex].year) && <span className="ml-2 font-sans text-sm text-muted-foreground">{formatYear(flyThrough[frameIndex].year)}</span>}
          </p>
        )}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {mode === "museum" ? "Each column stands where something was made. Choose one, or pick from the list." : (
          <>
            <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-muted-foreground/50" aria-hidden="true" />Any other route</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground" aria-hidden="true" />A civilization</span>
            <span>Drag to turn, scroll or pinch to come closer.</span>
          </>
        )}
      </p>

      {mode === "museum" && (
        <section className="mt-10">
          <h2 className="text-2xl">Things people made</h2>
          <p className="text-sm text-muted-foreground" data-testid="artifact-count">{artifacts.length} on record{renderableModels > 0 && `, ${renderableModels} with a 3D model you may reuse`}</p>
          {selected && (
            <div className="mt-4 rounded-lg border bg-card p-4" data-testid="artifact-detail">
              <h3 className="text-xl">{selected.name}</h3>
              {selected.category && <p className="text-sm text-muted-foreground first-letter:uppercase">{selected.category.replace(/_/g, " ")}</p>}
              {selected.attribution && <p className="mt-2 text-sm">{selected.attribution.replace("wikimedia-commons", "Wikimedia Commons")}{selected.license && `, ${selected.license}`}</p>}
              {!selected.id.includes(":") && <Link href={recordPath("material-culture", selected.id)} className="mt-2 inline-block py-1 text-primary underline underline-offset-4">Its full record</Link>}
            </div>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3" data-testid="artifact-grid">
            {artifacts.map((a) => (
              <button key={a.id} type="button" aria-pressed={a.id === selectedArtifact} onClick={() => setSelectedArtifact(a.id)} data-testid={`artifact-${a.id}`} className={`min-h-11 rounded-md border px-3 py-2 text-left ${a.id === selectedArtifact ? "border-highlight bg-highlight/10" : "bg-card hover:bg-accent"}`}>
                {a.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

