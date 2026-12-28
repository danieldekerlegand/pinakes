import { FamilyStrip, MapLegend, kindsDrawn } from './map-layers/MapLegend';
import { MapFeaturePeek, type MapFeatureData } from './map-layers/MapFeaturePeek';
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { unwrapRoute } from '../../lib/visualization/terrain-route-utils';
import { DeckGL } from '@deck.gl/react';
import { Map as MapLibreMap } from 'react-map-gl/maplibre';
import { GeoJsonLayer, ScatterplotLayer, PathLayer, TextLayer } from '@deck.gl/layers';
import { WebMercatorViewport } from '@deck.gl/core';
import { TerrainLayer } from '@deck.gl/geo-layers';
import terrainWorkerUrl from '@loaders.gl/terrain/terrain-worker.js?url';
import { useQuery } from '@tanstack/react-query';
import {
  Loader2,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { canvasColors, useTheme } from '@/hooks/use-theme';
import { useLandLayers } from '@/hooks/use-land-layers';
import { useFamilyColors } from '@/hooks/use-family-colors';
import { Button } from '../ui/button';
import { useMapLayers } from './hooks/useMapLayers';
import { pointsIn, useLanguagePoints } from './hooks/useLanguagePoints';
import { timeKey, useTimeSlider } from './hooks/useTimeSlider';
import { DEFAULT_NARRATION_POINTS } from '../../lib/visualization/narration-points';
import { TimeSlider } from './map-layers/TimeSlider';
import { LayerPanel } from './map-layers/LayerPanel';
import { TERRARIUM_TILE_URL } from '../../lib/geo/elevation-tiles';
import { filterGeoJSONByTime, formatTimePeriod } from '../../lib/visualization/geospatial-transformers';
import { heightOf, people } from '../../lib/visualization/civilization-height';
import { polygonCentroid } from '../../lib/visualization/territorial-shading';
import { formatYear } from '../../lib/data-explorer/format-year';
import { boundsOverlap, featureBounds } from '../../lib/visualization/map-performance';
import { escapeHtml } from '../../lib/culture-profile-report';
import { MapDataNotice, type LayerQuery } from './MapDataNotice';
import {
  idColor,
  CORE_PALETTE,
  ROUTE_TYPE_COLORS,
} from '../../lib/visualization/color-theme';
import type {
  BoundingBox,
  LanguageRangeFeature,
  LanguageRangeCollection,
  ArchaeologicalSiteFeature,
  ArchaeologicalSiteCollection,
  ArchaeologicalCultureFeature,
  ArchaeologicalCultureCollection,
  CivilizationFeature,
  CivilizationCollection,
  HistoricalRouteFeature,
  HistoricalRouteCollection,
} from '../../lib/visualization/geospatial-types';

// ============================================================================
// Types
// ============================================================================

export interface ViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
  transitionDuration?: number;
}

// ============================================================================
// Constants
// ============================================================================

/** From the Atlantic to the Pacific, where most of the civilizations stood. */
const INITIAL_VIEW_STATE: ViewState = {
  longitude: window.innerWidth < 640 ? 75 : 55,
  latitude: window.innerWidth < 640 ? 25 : 18,
  zoom: window.innerWidth < 640 ? 1.5 : 2.3,
  pitch: 50,
  bearing: 0,
};

const STREETS = 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';

/** Pictures only: CARTO's own style would fetch its lettering and icons as well. */
const rasterStyle = (tiles: string, ground: string) => ({
  version: 8 as const,
  sources: { base: { type: 'raster' as const, tiles: [tiles], tileSize: 256 } },
  layers: [
    { id: 'ground', type: 'background' as const, paint: { 'background-color': ground } },
    { id: 'base', type: 'raster' as const, source: 'base' },
  ],
});
const plainTiles = (dark: boolean) => `https://basemaps.cartocdn.com/${dark ? 'dark' : 'light'}_all/{z}/{x}/{y}.png`;

/** The relief is drawn over everything below it, so without its pictures it would be a blank grey sheet. */
const reachable = (tiles: string) =>
  new Promise<boolean>((resolve) => {
    const picture = new Image();
    picture.crossOrigin = 'anonymous';
    picture.onload = () => resolve(true);
    picture.onerror = () => resolve(false);
    picture.src = tiles.replace(/\{\w\}/g, '0');
  });



// ============================================================================
// Helpers
// ============================================================================

function hexToRgba(hex: string, alpha = 255): [number, number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b, alpha];
}

function getCivilizationColor(civId: string): [number, number, number, number] {
  return hexToRgba(idColor(civId), 160);
}

function getRouteColor(routeType: string): [number, number, number, number] {
  const colors = ROUTE_TYPE_COLORS as Record<string, string>;
  const hex = colors[routeType] || 'var(--muted-foreground)';
  return hexToRgba(hex, 200);
}

/** Names drawn at once, those with the most people first. */
const NAMED = 16;

// ============================================================================
// Component
// ============================================================================

/** How many of a deck.gl layer's records, listed or as GeoJSON, reach into the view. */
export function countInView(data: unknown, view: BoundingBox): number {
  const records = (data as { features?: unknown } | null)?.features ?? data;
  if (!Array.isArray(records)) return 0;
  return records.filter((record) => {
    const bounds = featureBounds(record);
    return bounds !== null && boundsOverlap(bounds, view);
  }).length;
}

/** What a click on each layer has chosen. */
const PEEKS: Record<string, MapFeatureData['featureType']> = {
  'language-ranges-3d': 'language-range', 'language-range-polygons-3d': 'language-range', 'language-points-3d': 'language-range',
  'archaeological-cultures-3d': 'archaeological-culture', 'civilizations-3d': 'civilization', 'archaeological-sites-3d': 'archaeological-site', 'routes-3d': 'route',
};

export function TopographicMapView() {
  const [peek, setPeek] = useState<MapFeatureData | null>(null);
  const selectedFeatureId = peek?.feature.properties?.civilizationId;
  const [viewState, setViewState] = useState<ViewState>(INITIAL_VIEW_STATE);
  const [terrainWanted, setShowTerrain] = useState(true);
  const { data: hasPictures } = useQuery({ queryKey: ['map-pictures'], queryFn: () => reachable(STREETS), staleTime: Infinity });
  const showTerrain = terrainWanted && hasPictures === true;
  const theme = useTheme();
  const land = useLandLayers();
  const mapStyle = useMemo(
    () => rasterStyle(showTerrain ? STREETS : plainTiles(theme.includes('dark')), canvasColors()('var(--map-water)')),
    [showTerrain, theme],
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoveredFeatureId, setHoveredFeatureId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Initialize hooks
  const {
    state: layerState,
    isLayerVisible,
    toggleLayer,
    setLayerOpacity,
    showAll,
    hideAll,
    showCategory,
    hideCategory,
    getLayerConfig,
    applyPreset,
    activePresetId,
  } = useMapLayers();
  const { colorOf, failed: colorless, retry: retryColors } = useFamilyColors(isLayerVisible('language-points') || isLayerVisible('language-ranges') || isLayerVisible('language-range-polygons'));

  // There is no room for it on a phone until it is asked for
  const [keyOpen, setKeyOpen] = useState(() => window.innerWidth >= 1024 && window.innerHeight >= 640 && !isLayerVisible('language-points'));
  const [layersOpen, setLayersOpen] = useState(false);
  const time = useTimeSlider(DEFAULT_NARRATION_POINTS);
  const { currentYear } = time;

  // ---- Data fetching (same as EnhancedLanguageMapView) ----
  const { data: languageRangesData, isLoading: loadingRanges, isError: failedRanges, refetch: retryRanges } = useQuery<LanguageRangeCollection>({
    queryKey: ['/api/map/language-ranges'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('language-ranges'),
  });

  const { data: languageRangePolygonsData, isLoading: loadingRangePolygons, isError: failedRangePolygons, refetch: retryRangePolygons } = useQuery<LanguageRangeCollection>({
    queryKey: ['/api/map/language-range-polygons'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('language-range-polygons') || isLayerVisible('language-points'),
  });
  const languagePlaces = useLanguagePoints(isLayerVisible('language-points'), languageRangePolygonsData?.features);

  const { data: archaeologicalSitesData, isLoading: loadingSites, isError: failedSites, refetch: retrySites } = useQuery<ArchaeologicalSiteCollection>({
    queryKey: ['/api/map/archaeological-sites'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('archaeological-sites'),
  });

  const { data: archaeologicalCulturesData, isLoading: loadingCultures, isError: failedCultures, refetch: retryCultures } = useQuery<ArchaeologicalCultureCollection>({
    queryKey: ['/api/map/archaeological-cultures'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('archaeological-cultures'),
  });

  const { data: civilizationsData, isLoading: loadingCivilizations, isError: failedCivilizations, refetch: retryCivilizations } = useQuery<CivilizationCollection>({
    queryKey: ['/api/map/civilizations'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('civilizations'),
  });

  const { data: routesData, isLoading: loadingRoutes, isError: failedRoutes, refetch: retryRoutes } = useQuery<HistoricalRouteCollection>({
    queryKey: ['/api/map/routes'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('routes'),
  });

  const allLanguageRanges = useMemo(() => languageRangesData?.features ?? [], [languageRangesData]);

  const allLanguageRangePolygons = useMemo(
    () => languageRangePolygonsData?.features ?? [],
    [languageRangePolygonsData],
  );

  const allArchaeologicalSites = useMemo(() => archaeologicalSitesData?.features ?? [], [archaeologicalSitesData]);

  const allArchaeologicalCultures = useMemo(
    () => (archaeologicalCulturesData?.features ?? []).filter((f) => f.geometry),
    [archaeologicalCulturesData],
  );

  const allCivilizations = useMemo(() => (civilizationsData?.features ?? []).filter((f) => f.geometry), [civilizationsData]);

  const allRoutes = useMemo(() => routesData?.features ?? [], [routesData]);

  // ---- Time filtering ----
  const filteredLanguagePoints = useMemo(
    () => pointsIn(languagePlaces.points, currentYear),
    [languagePlaces.points, currentYear],
  );
  const filteredLanguageRanges = useMemo(
    () => filterGeoJSONByTime(allLanguageRanges, currentYear),
    [allLanguageRanges, currentYear],
  );

  const filteredLanguageRangePolygons = useMemo(
    () => filterGeoJSONByTime(allLanguageRangePolygons, currentYear),
    [allLanguageRangePolygons, currentYear],
  );

  const filteredArchaeologicalSites = useMemo(
    () => filterGeoJSONByTime(allArchaeologicalSites, currentYear),
    [allArchaeologicalSites, currentYear],
  );

  const filteredArchaeologicalCultures = useMemo(
    () => filterGeoJSONByTime(allArchaeologicalCultures, currentYear),
    [allArchaeologicalCultures, currentYear],
  );

  const filteredCivilizations = useMemo(
    () => filterGeoJSONByTime(allCivilizations, currentYear),
    [allCivilizations, currentYear],
  );

  const filteredRoutes = useMemo(
    () => filterGeoJSONByTime(allRoutes, currentYear),
    [allRoutes, currentYear],
  );

  // ---- Camera controls ----
  const resetView = useCallback(() => {
    setViewState({ ...INITIAL_VIEW_STATE, transitionDuration: 1000 });
  }, []);

  const adjustPitch = useCallback((delta: number) => {
    setViewState((prev) => ({
      ...prev,
      pitch: Math.max(0, Math.min(85, prev.pitch + delta)),
      transitionDuration: 300,
    }));
  }, []);

  // Orbit animation
  const orbitRef = useRef<number | null>(null);
  const [isOrbiting, setIsOrbiting] = useState(false);

  const toggleOrbit = useCallback(() => {
    if (isOrbiting && orbitRef.current !== null) {
      cancelAnimationFrame(orbitRef.current);
      orbitRef.current = null;
      setIsOrbiting(false);
      return;
    }
    setIsOrbiting(true);
    const animate = () => {
      setViewState((prev) => ({
        ...prev,
        bearing: (prev.bearing + 0.2) % 360,
      }));
      orbitRef.current = requestAnimationFrame(animate);
    };
    orbitRef.current = requestAnimationFrame(animate);
  }, [isOrbiting]);

  useEffect(() => {
    return () => {
      if (orbitRef.current !== null) cancelAnimationFrame(orbitRef.current);
    };
  }, []);

  // Fullscreen
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => void timeKey(time, event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [time]);

  // ---- Feature click handler ----
  const handleClick = useCallback(
    (info: any) => {
      const featureType = PEEKS[info.layer?.id];
      if (info.object && featureType) setPeek({ featureType, feature: info.object });
    },
    [],
  );

  // ---- Build deck.gl layers ----
  const deckLayers = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const layers: any[] = [];

    // Terrain layer
    if (showTerrain) {
      layers.push(
        new TerrainLayer({
          id: 'terrain',
          minZoom: 0,
          maxZoom: 15,
          elevationDecoder: {
            rScaler: 256,
            gScaler: 1,
            bScaler: 1 / 256,
            offset: -32768,
          },
          elevationData: TERRARIUM_TILE_URL,
          texture: STREETS,
          meshMaxError: 4.0,
          // Without this, deck.gl loads the worker's code from unpkg.com.
          loadOptions: { terrain: { workerUrl: terrainWorkerUrl } },
        }),
      );
    }

    // Language Ranges Layer (flat polygons)
    if (isLayerVisible('language-ranges') && filteredLanguageRanges.length > 0) {
      const opacity = getLayerConfig('language-ranges')?.opacity ?? 0.6;
      layers.push(
        new GeoJsonLayer({
          id: 'language-ranges-3d',
          data: {
            type: 'FeatureCollection',
            features: filteredLanguageRanges,
          },
          pickable: true,
          stroked: true,
          filled: true,
          extruded: false,
          getFillColor: (f: any) => {
            const color = hexToRgba(colorOf(f.properties.familyId), 180);
            return [...color.slice(0, 3), Math.round(color[3] * opacity)] as [number, number, number, number];
          },
          getLineColor: (f: any) => {
            const color = hexToRgba(colorOf(f.properties.familyId), 180);
            return [...color.slice(0, 3), 220] as [number, number, number, number];
          },
          getLineWidth: 1,
          lineWidthUnits: 'pixels' as const,
          onClick: handleClick,
          onHover: (info: any) => {
            setHoveredFeatureId(info.object?.properties?.languageId ?? null);
          },
          updateTriggers: {
            getFillColor: [opacity, colorOf],
          },
        }),
      );
    }

    // Language Range Polygons (expanded dataset)
    if (isLayerVisible('language-range-polygons') && filteredLanguageRangePolygons.length > 0) {
      const opacity = getLayerConfig('language-range-polygons')?.opacity ?? 0.5;
      layers.push(
        new GeoJsonLayer({
          id: 'language-range-polygons-3d',
          data: {
            type: 'FeatureCollection',
            features: filteredLanguageRangePolygons,
          },
          pickable: true,
          stroked: true,
          filled: true,
          extruded: false,
          getFillColor: (f: any) => {
            const color = hexToRgba(colorOf(f.properties.familyId), 180);
            return [...color.slice(0, 3), Math.round(color[3] * opacity)] as [number, number, number, number];
          },
          getLineColor: [100, 100, 100, 150] as [number, number, number, number],
          getLineWidth: 1,
          lineWidthUnits: 'pixels' as const,
          onClick: handleClick,
          updateTriggers: {
            getFillColor: [opacity, colorOf],
          },
        }),
      );
    }

    if (filteredLanguagePoints.length > 0) {
      const opacity = getLayerConfig('language-points')?.opacity ?? 0.9;
      layers.push(
        new GeoJsonLayer({
          id: 'language-points-3d',
          data: { type: 'FeatureCollection', features: filteredLanguagePoints },
          pickable: true,
          getPointRadius: 3,
          pointRadiusUnits: 'pixels' as const,
          getFillColor: (f: any) => {
            const color = hexToRgba(colorOf(f.properties.familyId), 180);
            return [...color.slice(0, 3), Math.round(255 * opacity)] as [number, number, number, number];
          },
          getLineColor: [60, 60, 60, 180] as [number, number, number, number],
          getLineWidth: 1,
          lineWidthUnits: 'pixels' as const,
          onClick: handleClick,
          updateTriggers: { getFillColor: [opacity, colorOf] },
        }),
      );
    }

    // Archaeological Cultures Layer (flat polygons)
    if (isLayerVisible('archaeological-cultures') && filteredArchaeologicalCultures.length > 0) {
      const opacity = getLayerConfig('archaeological-cultures')?.opacity ?? 0.5;
      layers.push(
        new GeoJsonLayer({
          id: 'archaeological-cultures-3d',
          data: {
            type: 'FeatureCollection',
            features: filteredArchaeologicalCultures,
          },
          pickable: true,
          stroked: true,
          filled: true,
          extruded: false,
          getFillColor: (f: any) => {
            const color = idColor(f.properties.cultureId || f.properties.name || '');
            return hexToRgba(color, Math.round(160 * opacity));
          },
          getPointRadius: 7,
          pointRadiusUnits: 'pixels' as const,
          getLineColor: [139, 92, 46, 200] as [number, number, number, number],
          getLineWidth: 2,
          lineWidthUnits: 'pixels' as const,
          onClick: handleClick,
          updateTriggers: {
            getFillColor: [opacity, colorOf],
          },
        }),
      );
    }

    // Civilizations Layer (extruded 3D polygons!)
    if (isLayerVisible('civilizations') && filteredCivilizations.length > 0) {
      const opacity = getLayerConfig('civilizations')?.opacity ?? 0.5;
      layers.push(
        new (GeoJsonLayer as any)({
          id: 'civilizations-3d',
          data: {
            type: 'FeatureCollection',
            features: filteredCivilizations,
          },
          pickable: true,
          stroked: true,
          filled: true,
          extruded: true,
          wireframe: true,
          getFillColor: (f: any) => {
            const isSelected = selectedFeatureId === f.properties.civilizationId;
            if (isSelected) return [59, 130, 246, 200] as [number, number, number, number];
            const color = getCivilizationColor(f.properties.civilizationId);
            return [...color.slice(0, 3), Math.round(color[3] * opacity)] as [number, number, number, number];
          },
          getLineColor: (f: any) => {
            const isSelected = selectedFeatureId === f.properties.civilizationId;
            if (isSelected) return [29, 78, 216, 255] as [number, number, number, number];
            const color = getCivilizationColor(f.properties.civilizationId);
            return [...color.slice(0, 3), 220] as [number, number, number, number];
          },
          getElevation: heightOf,
          getLineWidth: 2,
          lineWidthUnits: 'pixels' as const,
          elevationScale: 1,
          onClick: handleClick,
          onHover: (info: any) => {
            setHoveredFeatureId(info.object?.properties?.civilizationId ?? null);
          },
          updateTriggers: {
            getFillColor: [opacity, selectedFeatureId],
            getLineColor: [selectedFeatureId],
          },
        }),
      );
    }

    // Archaeological Sites Layer (scatterplot)
    if (isLayerVisible('archaeological-sites') && filteredArchaeologicalSites.length > 0) {
      const opacity = getLayerConfig('archaeological-sites')?.opacity ?? 0.8;
      layers.push(
        new ScatterplotLayer({
          id: 'archaeological-sites-3d',
          data: filteredArchaeologicalSites,
          pickable: true,
          getPosition: (d: any) => d.geometry.coordinates,
          getRadius: (d: any) => Math.max(3000, (d.properties.importance || 50) * 200),
          getFillColor: (d: any) => {
            const siteTypeColors: Record<string, [number, number, number, number]> = {
              settlement: [245, 158, 11, Math.round(255 * opacity)],
              burial: [139, 92, 246, Math.round(255 * opacity)],
              temple: [236, 72, 153, Math.round(255 * opacity)],
              fortification: [239, 68, 68, Math.round(255 * opacity)],
              workshop: [20, 184, 166, Math.round(255 * opacity)],
              ceremonial: [249, 115, 22, Math.round(255 * opacity)],
            };
            return siteTypeColors[d.properties.siteType] || [107, 114, 128, Math.round(255 * opacity)];
          },
          getLineColor: [255, 255, 255, 200] as [number, number, number, number],
          lineWidthMinPixels: 1,
          stroked: true,
          radiusUnits: 'meters' as const,
          radiusMinPixels: 4,
          radiusMaxPixels: 20,
          onClick: handleClick,
          updateTriggers: {
            getFillColor: [opacity, colorOf],
          },
        }),
      );
    }

    // Routes Layer (path layer)
    if (isLayerVisible('routes') && filteredRoutes.length > 0) {
      const opacity = getLayerConfig('routes')?.opacity ?? 0.7;
      layers.push(
        new PathLayer({
          id: 'routes-3d',
          data: filteredRoutes,
          pickable: true,
          getPath: (d: any) => unwrapRoute(d.geometry.coordinates),
          getColor: (d: any) => {
            const color = getRouteColor(d.properties.routeType);
            return [...color.slice(0, 3), Math.round(color[3] * opacity)] as [number, number, number, number];
          },
          getWidth: (d: any) => {
            const importance = d.properties.importance || 50;
            return Math.max(2, importance / 10);
          },
          widthUnits: 'pixels' as const,
          widthMinPixels: 2,
          widthMaxPixels: 10,
          capRounded: true,
          jointRounded: true,
          onClick: handleClick,
          updateTriggers: {
            getColor: [opacity],
          },
        }),
      );
    }

    return layers;
  }, [
    showTerrain,
    isLayerVisible,
    getLayerConfig,
    filteredLanguageRanges,
    filteredLanguageRangePolygons,
    filteredLanguagePoints,
    filteredArchaeologicalSites,
    filteredArchaeologicalCultures,
    filteredCivilizations,
    filteredRoutes,
    selectedFeatureId,
    handleClick,
    colorOf,
  ]);

  // ---- Tooltip rendering ----
  const getTooltip = useCallback((info: any) => {
    if (!info.object) return null;
    const props = info.object.properties || info.object;
    const name =
      props.name || props.languageName || props.familyName || 'Feature';
    const period = props.timePeriod ? formatTimePeriod(props.timePeriod.start, props.timePeriod.end) : '';
    const pop = props.population
      ? `${people(props.population)} people at most`
      : '';

    return {
      html: `<div style="padding:8px;max-width:280px">
        <strong>${escapeHtml(name)}</strong>
        ${period ? `<br/><span style="color:var(--muted-foreground)">${period}</span>` : ''}
        ${pop ? `<br/><span style="color:var(--muted-foreground)">${pop}</span>` : ''}
        ${props.politicalStructure ? `<br/><span style="color:var(--muted-foreground)">${escapeHtml(props.politicalStructure)}</span>` : ''}
      </div>`,
      style: {
        backgroundColor: 'var(--popover)',
        color: 'var(--popover-foreground)',
        borderRadius: '8px',
        boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
        fontSize: '13px',
      },
    };
  }, []);

  const periods = useMemo(
    () =>
      ([
        ['language-ranges', allLanguageRanges],
        ['language-range-polygons', allLanguageRangePolygons],
        ['language-points', languagePlaces.points],
        ['archaeological-sites', allArchaeologicalSites],
        ['archaeological-cultures', allArchaeologicalCultures],
        ['civilizations', allCivilizations],
        ['routes', allRoutes],
      ] as const).flatMap(([layer, features]) => (isLayerVisible(layer) ? features.map((f) => f.properties.timePeriod) : [])),
    [isLayerVisible, allLanguageRanges, allLanguageRangePolygons, languagePlaces.points, allArchaeologicalSites, allArchaeologicalCultures, allCivilizations, allRoutes],
  );

  // ---- Loading state ----
  const layerQueries = ([
    ['language-ranges', loadingRanges, failedRanges, retryRanges],
    ['language-range-polygons', loadingRangePolygons, failedRangePolygons, retryRangePolygons],
    ['language-points', languagePlaces.loading || loadingRangePolygons, languagePlaces.failed, languagePlaces.retry],
    ['archaeological-sites', loadingSites, failedSites, retrySites],
    ['archaeological-cultures', loadingCultures, failedCultures, retryCultures],
    ['civilizations', loadingCivilizations, failedCivilizations, retryCivilizations],
    ['routes', loadingRoutes, failedRoutes, retryRoutes],
  ] satisfies LayerQuery[]).filter(([id]) => isLayerVisible(id));
  const isLoadingAnyLayer = layerQueries.some(([, loading]) => loading);

  const names = useMemo(() => {
    const { clientWidth: width = 0, clientHeight: height = 0 } = containerRef.current ?? {};
    if (!width || !height || !isLayerVisible('civilizations')) return [];
    const view = new WebMercatorViewport({ ...viewState, width, height });
    const largest = filteredCivilizations.filter(({ geometry }) => geometry).sort((a, b) => (b.properties.population ?? 0) - (a.properties.population ?? 0));
    const marks = largest.map((civilization) => {
      const { type, coordinates } = civilization.geometry;
      const [lng, lat] = polygonCentroid((type === 'MultiPolygon' ? coordinates[0][0] : coordinates[0]) as [number, number][]);
      const position: [number, number, number] = [lng, lat, heightOf(civilization)];
      const [x, y] = view.project(position);
      return { position, x, y, name: civilization.properties.name, population: civilization.properties.population };
    });
    const taken: typeof marks = [];
    for (const mark of marks) {
      const near = taken.some(({ x, y, name }) => Math.abs(x - mark.x) < (name.length + mark.name.length) * 3.8 + 8 && Math.abs(y - mark.y) < 36);
      if (!near && mark.x > 0 && mark.x < width && mark.y > 0 && mark.y < height && taken.length < NAMED) taken.push(mark);
    }
    return taken;
  }, [viewState, filteredCivilizations, isLayerVisible]);
  const ink = canvasColors();
  const nameLayer = new TextLayer<(typeof names)[number]>({
    id: 'civilization-names',
    data: names,
    getPosition: ({ position }) => position,
    getText: ({ name, population }) => (population ? `${name}\n${people(population)}` : name),
    getSize: 14,
    getColor: hexToRgba(ink('var(--foreground)')),
    getAlignmentBaseline: 'bottom',
    getPixelOffset: [0, -4],
    fontFamily: '"Source Sans 3 Variable", "Source Sans 3", sans-serif',
    fontWeight: 600,
    fontSettings: { sdf: true },
    outlineWidth: 4,
    outlineColor: hexToRgba(ink('var(--map-land)')),
    characterSet: 'auto',
    parameters: { depthCompare: 'always' },
    updateTriggers: { getColor: theme },
  });

  const { clientWidth: width = 0, clientHeight: height = 0 } = containerRef.current ?? {};
  let drawn: number | null = null;
  if (width > 0 && height > 0) {
    const [west, south, east, north] = new WebMercatorViewport({ ...viewState, width, height }).getBounds();
    drawn = deckLayers.reduce((sum, layer) => sum + countInView(layer?.props.data, { west, south, east, north }), 0);
  }

  return (
    <div
      ref={containerRef}
      className={`isolate w-full h-full relative rounded-lg overflow-hidden ${isFullscreen ? 'bg-card' : ''}`}
    >
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: vs }: any) => setViewState(vs)}
        controller={true}
        layers={[...(hasPictures === false ? land : []), ...deckLayers, nameLayer]}
        getTooltip={getTooltip}
        style={{ position: 'absolute', top: '0', left: '0', right: '0', bottom: '0' }}
      >
        <MapLibreMap
          mapStyle={mapStyle}
          attributionControl={false}
        />
      </DeckGL>

      <p className="absolute bottom-0 right-0 z-[1000] bg-card/90 px-1.5 text-[10px] text-muted-foreground">
        © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors ©{' '}
        <a className="underline" href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>
      </p>

      {isLoadingAnyLayer && (
        <div
          role="status"
          className="absolute bottom-24 left-1/2 z-[1001] flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm text-foreground shadow-lg"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading map data...
        </div>
      )}
      <MapDataNotice retryColors={colorless ? retryColors : undefined}
        layers={layerQueries}
        drawn={drawn}
        undrawable={[...layerState.activeLayers].filter((id) => !layerQueries.some(([drawable]) => drawable === id))}
        year={currentYear}
        onLayers={layerState.activeLayers.size === 0 && !layersOpen ? () => setLayersOpen(true) : undefined}
      />

      {/* 3D Camera Controls */}
      <div className="absolute top-4 left-4 z-[1000] flex flex-col gap-2">
        {isLayerVisible('civilizations') && filteredCivilizations.length > 0 && (
          <div className="max-w-[min(17rem,calc(100vw-9.5rem))] rounded-lg border bg-card px-3 py-2 shadow-lg">
            <h2 className="text-base">How large they ever grew</h2>
            <p className="text-sm text-muted-foreground">The civilizations of {formatYear(currentYear)}, each as high as the most people it had at any time.</p>
          </div>
        )}
        <div role="group" aria-label="Point of view" className="flex w-fit gap-1 rounded-lg border bg-card p-1 shadow-lg">
          <Button variant="ghost" size="sm" className="min-h-9" onClick={() => adjustPitch(viewState.pitch > 60 ? -60 : 15)}>Tilt</Button>
          <Button variant={isOrbiting ? 'default' : 'ghost'} size="sm" className="min-h-9" aria-pressed={isOrbiting} onClick={toggleOrbit}>Turn</Button>
          <Button variant="ghost" size="sm" className="min-h-9" onClick={resetView}>Reset</Button>
          <Button variant={keyOpen ? 'secondary' : 'ghost'} size="sm" className="min-h-9" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)}>Key</Button>
        </div>

        {keyOpen && <MapLegend layerConfigs={layerState.layerConfigs} activeLayers={layerState.activeLayers} present={{ routes: new Set(filteredRoutes.map(({ properties }) => (properties.routeType in ROUTE_TYPE_COLORS ? properties.routeType : 'unknown'))), 'archaeological-sites': kindsDrawn('archaeological-sites', filteredArchaeologicalSites.map(({ properties }) => properties.siteType)) }} onClose={() => setKeyOpen(false)} />}
        {!keyOpen && (isLayerVisible('language-points') || isLayerVisible('language-ranges') || isLayerVisible('language-range-polygons')) && <div className="max-w-[calc(100vw-9.5rem)]"><FamilyStrip /></div>}

        {/* Terrain is read from pictures of the land, which some base maps have none of */}
        {hasPictures && <div className="w-fit rounded-lg border bg-card px-3 py-2 shadow-lg">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showTerrain}
              onChange={(e) => setShowTerrain(e.target.checked)}
              className="rounded"
            />
            <span className="text-xs font-medium text-foreground">Terrain</span>
          </label>
        </div>}

      </div>

      {/* Layer Controls Panel */}
      <LayerPanel
        open={layersOpen}
        onOpenChange={setLayersOpen}
        layerConfigs={layerState.layerConfigs}
        activeLayers={layerState.activeLayers}
        onToggleLayer={toggleLayer}
        onOpacityChange={setLayerOpacity}
        onShowAll={showAll}
        onHideAll={hideAll}
        onShowCategory={showCategory}
        onHideCategory={hideCategory}
        onApplyPreset={applyPreset}
        activePresetId={activePresetId}
      />

      {/* Fullscreen Toggle */}
      <Button
        variant="outline"
        size="sm"
        onClick={toggleFullscreen}
        className="absolute bottom-4 right-4 z-[1000] bg-card shadow-lg"
        title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
      >
        {isFullscreen ? (
          <Minimize2 className="h-4 w-4" />
        ) : (
          <Maximize2 className="h-4 w-4" />
        )}
      </Button>

      <TimeSlider time={time} periods={periods} />
      <MapFeaturePeek data={peek} onClose={() => setPeek(null)} />
    </div>
  );
}
