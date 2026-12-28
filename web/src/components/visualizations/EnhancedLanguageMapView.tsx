import React, { useMemo, useCallback, useEffect, useState } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip as LeafletTooltip, useMap, useMapEvents } from 'react-leaflet';
import { parseShareableState } from '@/hooks/useShareableState';
import { keepPreviousData, useIsFetching, useQuery } from '@tanstack/react-query';
import { Loader2, Maximize2, Minimize2, BookOpen, Eye, Image as ImageIcon, Keyboard, Camera, Info, Minus, Plus, Wrench } from 'lucide-react';
import type L from 'leaflet';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { exportMapPNG } from '../../lib/visualization/export-utils';
import { useMapLayers } from './hooks/useMapLayers';
import { timeKey, useTimeSlider } from './hooks/useTimeSlider';
import { DEFAULT_NARRATION_POINTS } from '../../lib/visualization/narration-points';
import { LanguageRangeLayer } from './map-layers/LanguageRangeLayer';
import { ArchaeologicalSitesLayer } from './map-layers/ArchaeologicalSitesLayer';
import { ArchaeologicalCultureLayer } from './map-layers/ArchaeologicalCultureLayer';
import { CivilizationLayer } from './map-layers/CivilizationLayer';
import { RoutesLayer } from './map-layers/RoutesLayer';
import { MaterialCultureHeatmap } from './map-layers/MaterialCultureHeatmap';
import { MaterialCultureWaveLayer } from './map-layers/MaterialCultureWaveLayer';
import type { MaterialCultureItem } from './map-layers/MaterialCultureWaveLayer';
import { CuisineLayer } from './map-layers/CuisineLayer';
import type { CuisineFeature } from './map-layers/CuisineLayer';
import { MusicTraditionLayer } from './map-layers/MusicTraditionLayer';
import type { MusicTraditionFeature } from './map-layers/MusicTraditionLayer';
import { DanceTraditionLayer } from './map-layers/DanceTraditionLayer';
import type { DanceTraditionFeature } from './map-layers/DanceTraditionLayer';
import { ReligionLayer } from './map-layers/ReligionLayer';
import type { ReligionFeature } from './map-layers/ReligionLayer';
import { TimeSlider, type Period } from './map-layers/TimeSlider';
import { LayerPanel } from './map-layers/LayerPanel';
import { FamilyStrip, MapLegend, hasKey, RouteStrip, kindsDrawn } from './map-layers/MapLegend';
import { BattlesLayer, battlesNear } from './map-layers/BattlesLayer';
import type { BattleFeature } from './map-layers/BattlesLayer';
import { HaplogroupLayer } from './map-layers/HaplogroupLayer';
import type { HaplogroupFeature } from './map-layers/HaplogroupLayer';
import { LanguageContactsLayer } from './map-layers/LanguageContactsLayer';
import type { LanguageContactFeature } from './map-layers/LanguageContactsLayer';
import { GeneticLinguisticCorrelationLayer } from './map-layers/GeneticLinguisticCorrelationLayer';
import type { CorrelationFeature, DivergenceAnnotation } from './map-layers/GeneticLinguisticCorrelationLayer';
import { FoodwayEventLayer } from './map-layers/FoodwayEventLayer';
import type { FoodwayEventFeature } from './map-layers/FoodwayEventLayer';
import { KinshipSystemLayer, kinshipName } from './map-layers/KinshipSystemLayer';
import type { KinshipSystemFeature } from './map-layers/KinshipSystemLayer';
import { ArchitecturalStylesLayer } from './map-layers/ArchitecturalStylesLayer';
import type { ArchitecturalStyleFeature } from './map-layers/ArchitecturalStylesLayer';
import { IngredientOriginsLayer } from './map-layers/IngredientOriginsLayer';
import type { IngredientOriginFeature } from './map-layers/IngredientOriginsLayer';
import { CookingTechniquesLayer } from './map-layers/CookingTechniquesLayer';
import type { CookingTechniqueFeature } from './map-layers/CookingTechniquesLayer';
import { MythologyLayer } from './map-layers/MythologyLayer';
import type { DeityFeature } from './map-layers/MythologyLayer';
import { UrheimatHypothesisLayer } from './map-layers/UrheimatHypothesisLayer';
import type { UrheimatHypothesisFeature } from './map-layers/UrheimatHypothesisLayer';
import { WhatIfScenarioLayer } from './map-layers/WhatIfScenarioLayer';
import { WhatIfScenarioControl } from './map-layers/WhatIfScenarioControl';
import {
  loadScenarios,
  getScenarioById,
  toggleScenario,
  affectedLayersFor,
  scenarioAppliesAtYear,
} from '../../lib/visualization/what-if-scenarios';
import { UrheimatHypothesisControl } from './map-layers/UrheimatHypothesisControl';
import {
  loadHypothesisRouteLinks,
  toggleHypothesis,
  getHypothesisById,
  selectRoutesForHypothesis,
  partitionRoutes,
} from '../../lib/visualization/urheimat-hypotheses';
import { CounterfactualTradeRoutesLayer } from './map-layers/CounterfactualTradeRoutesLayer';
import { CounterfactualTradeRoutesControl } from './map-layers/CounterfactualTradeRoutesControl';
import {
  loadCounterfactualRoutes,
  toggleCounterfactualRoute,
  selectAllCounterfactualRoutes,
  clearCounterfactualRoutes,
  activeCounterfactualRoutes,
  routeAppliesAtYear,
} from '../../lib/visualization/counterfactual-trade-routes';
import { regionCoords } from './map-layers/region-coords';
import { SettlementsLayer, settlementsIn } from './map-layers/SettlementsLayer';
import type { Settlement } from './map-layers/SettlementsLayer';
import { RiverWaterLayer } from './map-layers/RiverWaterLayer';
import type { RiverWaterFeature } from './map-layers/RiverWaterLayer';
import { TerritoryOverlapLayer } from './map-layers/TerritoryOverlapLayer';
import type { TerritoryFeature } from '../../lib/visualization/territory-overlap';
import { TimelineEventsSidebar } from './map-layers/TimelineEventsSidebar';
import { BoundaryDrawingLayer } from './map-layers/BoundaryDrawingLayer';
import { BaseMapSelector } from './map-layers/BaseMapSelector';
import { useBaseMap } from './hooks/useBaseMap';
import { MarksOutOfTabOrder, SpreadMarks } from './map-layers/SpreadMarks';
import { MapLabelsLayer } from './map-layers/MapLabelsLayer';
import { useDrawingTool } from './hooks/useDrawingTool';
import { useImageGeoreference } from './hooks/useImageGeoreference';
import { ImageGeoreferenceLayer, ImageGeoreferencePanel } from './map-tools/ImageGeoreferencer';
import { StoryMode } from './map-tools/StoryMode';
import { useMeasurementTool } from './hooks/useMeasurementTool';
import { MeasurementButtons, MeasurementCard, MeasurementLayer } from './map-tools/MeasurementTools';
import { useMapFeatureExtraction } from './hooks/useMapFeatureExtraction';
import { ExtractedFeaturesLayer } from './map-tools/ExtractedFeaturesLayer';
import { MapContextMenu } from './map-layers/MapContextMenu';
import { MapFeaturePeek } from './map-layers/MapFeaturePeek';
import { MapSearchBar } from './map-layers/MapSearchBar';
import type { CultureProfile } from '@contracts/types';
import { useMapFeatureSelection, type FeatureType } from './hooks/useMapFeatureSelection';
import type { FeatureLookupCollections } from './hooks/useMapFeatureSelection';
import { aliveIn, filterGeoJSONByTime } from '../../lib/visualization/geospatial-transformers';
import { useFamilyColors } from '../../hooks/use-family-colors';
import { CORE_PALETTE, ROUTE_TYPE_COLORS, idColor } from '../../lib/visualization/color-theme';
import { useMapPerformance, MapPerformanceTracker } from './hooks/useMapPerformance';
import { viewportParams } from '../../lib/visualization/map-performance';
import { useMapAccessibility } from './hooks/useMapAccessibility';
import { prefersStill } from '@/hooks/use-motion';
import { useMapFeatureNavigation } from './hooks/useMapFeatureNavigation';
import { describeFeature, MAP_FEATURE_NAV_SHORTCUTS } from '../../lib/visualization/map-accessibility';
import type { MapFeatureType } from '../../lib/visualization/map-accessibility';
import type { NavigableFeature } from '../../lib/visualization/map-feature-traversal';
import { TerritorialShadingProvider } from './map-layers/TerritorialShadingProvider';
import type { TerritorialFillType } from '../../lib/visualization/territorial-shading';
import { LandBackdrop } from './map-layers/LandBackdrop';
import { pointsIn, useLanguagePoints } from './hooks/useLanguagePoints';
import { ALL_COMPARISON_LAYERS, COMPARISON_LAYER_LABELS, formatYear, isComparisonLayer, useSplitScreen, type ComparisonLayerType } from './hooks/useSplitScreen';
import { useMapBookmarks } from './hooks/useMapBookmarks';
import type { MapViewState } from './hooks/useMapBookmarks';
import { BookmarkPanel } from './map-layers/BookmarkPanel';
import type { MapBookmark } from '../../lib/visualization/geospatial-types';
import { MapComparison, BlinkIndicator, MapComparisonOverlays } from './map-layers/MapComparisonController';
import { SplitScreenComparison, SplitScreenToggle } from './map-layers/SplitScreenComparison';
import { DensityHeatmapLayer } from './map-layers/DensityHeatmapLayer';
import type { DensityDataSources } from './map-layers/DensityHeatmapLayer';
import { DrawnCount, MapDataNotice, type LayerQuery } from './MapDataNotice';
import type {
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
  MaterialCultureDistribution,
} from '../../lib/visualization/geospatial-types';
import 'leaflet/dist/leaflet.css';
import { Popup } from 'leaflet';

// Popups stay clear of the bars of controls above and below, which lie over them, and
// low enough that making room for one does not push what it describes out of view.
Popup.mergeOptions({ maxHeight: 300, autoPanPaddingTopLeft: [16, 120], autoPanPaddingBottomRight: [16, 120] });

/**
 * Extract a representative [lng, lat] point from any GeoJSON geometry, used to
 * anchor keyboard (spatial) feature traversal. Returns null for empty/missing
 * geometry.
 */
function representativePoint(geometry: any): [number, number] | null {
  if (!geometry) return null;
  const firstCoord = (coords: any): [number, number] | null => {
    if (!Array.isArray(coords)) return null;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      return [coords[0], coords[1]];
    }
    for (const c of coords) {
      const r = firstCoord(c);
      if (r) return r;
    }
    return null;
  };
  return firstCoord(geometry.coordinates);
}

/** Rendered inside MapContainer — flies to the given target whenever it changes. */
function MapFlyTo({ target }: { target: { center: [number, number]; zoom: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) {
      map.flyTo(target.center, target.zoom, { animate: !prefersStill(), duration: 1.5 });
    }
  }, [map, target]);
  return null;
}

/** The key and the list of events would lie over an open popup, so the page hides them while there is one. */
function PopupsTakeOver() {
  const map = useMap();
  useEffect(() => {
    const page = map.getContainer().parentElement!;
    const mark = () => page.toggleAttribute('data-popup', true);
    const unmark = () => page.toggleAttribute('data-popup', false);
    map.on('popupopen', mark).on('popupclose', unmark);
    return () => { unmark(); map.off('popupopen', mark).off('popupclose', unmark); };
  }, [map]);
  return null;
}

/** The drawer tells all that a popup does, and would open on top of it. */
function PopupsGiveWay({ drawerOpen }: { drawerOpen: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!drawerOpen) return;
    const close = () => { map.closePopup(); };
    close();
    map.on('popupopen', close);
    return () => { map.off('popupopen', close); };
  }, [map, drawerOpen]);
  return null;
}

/**
 * A popup is brought into view when it opens, and again if what it holds makes it grow. Leaflet would do so on
 * every redraw instead, and as each pan redraws the page, the map would never come to rest.
 */
function PopupsStayInView() {
  const map = useMap();
  useEffect(() => {
    let observer: ResizeObserver | undefined;
    const forget = () => observer?.disconnect();
    const watch = ({ popup }: L.PopupEvent) => {
      const el = popup.getElement();
      if (!el) return;
      popup.options.autoPan = false;
      const [left, top] = popup.options.autoPanPaddingTopLeft as [number, number];
      const [right, bottom] = popup.options.autoPanPaddingBottomRight as [number, number];
      let size = '';
      forget();
      observer = new ResizeObserver(() => {
        popup.update();
        const now = `${el.offsetWidth} ${el.offsetHeight}`;
        if (!popup.isOpen() || now === size) return;
        size = now;
        map.stop();
        const [box, frame] = [el.getBoundingClientRect(), map.getContainer().getBoundingClientRect()];
        // Where it cannot have room on both sides, it has it on the left and at the top
        const over = (before: number, after: number) => (before - Math.max(0, after) < 0 ? before : Math.max(0, after));
        const by: [number, number] = [
          Math.round(over(box.left - frame.left - left, box.right - frame.right + right)),
          Math.round(over(box.top - frame.top - top, box.bottom - frame.bottom + bottom)),
        ];
        if (by[0] || by[1]) map.panBy(by);
      });
      observer.observe(el);
    };
    map.on('popupopen', watch).on('popupclose', forget);
    return () => { forget(); map.off('popupopen', watch).off('popupclose', forget); };
  }, [map]);
  return null;
}

/** Leaflet only notices a window that changes size, not a sidebar that closes. */
function MapSizeTracker() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

// ---------------------------------------------------------------------------
// Inner component that provides map view access via useMap()
// ---------------------------------------------------------------------------
function MapViewTracker({
  onViewChange,
  flyToTarget,
}: {
  onViewChange: (center: { lat: number; lng: number }, zoom: number) => void;
  flyToTarget: { lat: number; lng: number; zoom: number } | null;
}) {
  const map = useMap();

  useMapEvents({
    moveend: () => {
      const c = map.getCenter();
      onViewChange({ lat: c.lat, lng: c.lng }, map.getZoom());
    },
    zoomend: () => {
      const c = map.getCenter();
      onViewChange({ lat: c.lat, lng: c.lng }, map.getZoom());
    },
  });

  React.useEffect(() => {
    if (flyToTarget) {
      map.flyTo([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom, { animate: !prefersStill(), duration: 1.2 });
    }
  }, [flyToTarget, map]);

  return null;
}

interface EnhancedLanguageMapViewProps {
  drawingToolRef?: React.MutableRefObject<ReturnType<typeof useDrawingTool> | null>;
}

export function EnhancedLanguageMapView({
  drawingToolRef,
}: EnhancedLanguageMapViewProps) {
  // Initialize base map selection
  const { baseMapId, baseMap, setBaseMap, availableMaps } = useBaseMap();

  // Territorial fill type for cultural region shading
  const [territorialFillType, setTerritorialFillType] = React.useState<TerritorialFillType>('solid');

  // Blend mode state for territory overlap visualization

  // Label layer toggles (independent of parent layers)
  const [enabledLabelLayers, setEnabledLabelLayers] = React.useState<Set<string>>(
    new Set(['region-labels', 'civilization-labels', 'culture-labels', 'settlement-labels', 'route-labels'])
  );

  const toggleLabelLayer = React.useCallback((layerId: string) => {
    setEnabledLabelLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layerId)) next.delete(layerId);
      else next.add(layerId);
      return next;
    });
  }, []);

  // Initialize drawing tool
  const drawingTool = useDrawingTool();

  // Initialize image georeferencing tool
  const georefTool = useImageGeoreference();

  // Initialize measurement tool
  const measurementTool = useMeasurementTool();

  // Initialize AI feature extraction
  const featureExtraction = useMapFeatureExtraction();

  // Expose drawing tool via ref for external panels
  React.useEffect(() => {
    if (drawingToolRef) {
      drawingToolRef.current = drawingTool;
    }
  }, [drawingToolRef, drawingTool]);

  // Initialize hooks
  const {
    state: layerState,
    isLayerVisible: isLayerOn,
    toggleLayer,
    setLayerOpacity,
    setLayerVisibility,
    showAll,
    hideAll,
    showCategory,
    hideCategory,
    getLayerConfig,
    applyPreset,
    activePresetId,
  } = useMapLayers();

  const time = useTimeSlider(DEFAULT_NARRATION_POINTS);
  const { state: timeState, currentYear, isPlaying, setCurrentYear } = time;

  // Performance: viewport culling and level-of-detail
  const perf = useMapPerformance();

  // Accessibility: high-contrast mode, screen reader, keyboard help
  const a11y = useMapAccessibility();

  // Split-screen comparison: the Layers panel has a layer on when either side shows it
  const comparable = useMemo(() => ALL_COMPARISON_LAYERS.filter(isLayerOn), [isLayerOn]);
  const splitScreen = useSplitScreen(currentYear, timeState.minYear, timeState.maxYear, comparable);
  const comparison = splitScreen.state.isActive ? splitScreen.state : null;
  // While two years are compared, each side has its own switches for the layers they share.
  const isLayerVisible = useCallback(
    (id: Parameters<typeof isLayerOn>[0]) => {
      if (!comparison || !isComparisonLayer(id)) return isLayerOn(id);
      const showsRight = comparison.mode === 'blink' && !comparison.blinkShowingLeft;
      return (showsRight ? comparison.rightLayers : comparison.leftLayers).has(id);
    },
    [comparison, isLayerOn],
  );
  const { matchLayers } = splitScreen;
  const comparing = comparison !== null;
  useEffect(() => {
    if (comparing) matchLayers(comparable);
  }, [comparing, comparable, matchLayers]);
  // One panel at a time down the right side
  const [panel, setPanel] = useState<'layers' | 'story' | 'compare' | null>(null);
  const toggleComparison = useCallback(() => {
    if (!comparing && comparable.length === 0) setLayerVisibility('civilizations', true);
    // On a phone the open panel would cover the map it compares
    setPanel(!comparing && window.innerWidth >= 640 ? 'compare' : null);
    splitScreen.toggle();
  }, [comparing, comparable, setLayerVisibility, splitScreen.toggle]);
  const toggleSide = (side: 'left' | 'right', id: ComparisonLayerType) => {
    const { leftLayers, rightLayers, toggleLeftLayer, toggleRightLayer } = { ...splitScreen.state, ...splitScreen };
    const [mine, other] = side === 'left' ? [leftLayers, rightLayers] : [rightLayers, leftLayers];
    (side === 'left' ? toggleLeftLayer : toggleRightLayer)(id);
    setLayerVisibility(id, !mine.has(id) || other.has(id));
  };
  const isLayerNeeded = (id: ComparisonLayerType) =>
    isLayerVisible(id) || Boolean(comparison?.leftLayers.has(id) || comparison?.rightLayers.has(id));

  // The tools stay in view while one of them is changing the map
  const [toolsOpen, setToolsOpen] = useState(false);
  // Story mode state
  // The key, a measurement and an imported map share one place, which the one last asked for has.
  // The key stands open where there is room for it.
  const [asked, setAsked] = useState<'key' | 'measure' | 'import' | null>(() => (window.innerWidth >= 1280 && window.innerHeight >= 800 ? 'key' : null));
  const showStoryMode = panel === 'story';
  const setShowStoryMode = useCallback((show: boolean | ((shown: boolean) => boolean)) => {
    setPanel((now) => ((typeof show === 'function' ? show(now === 'story') : show) ? 'story' : null));
  }, []);
  // The room a panel has is what the controls along the bottom leave it
  const [bottomBar, setBottomBar] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const map = bottomBar?.parentElement;
    if (!bottomBar || !map) return;
    const topBar = map.querySelector<HTMLElement>('[data-map-top]');
    const controls = topBar?.firstElementChild;
    const measure = () => {
      map.style.setProperty('--map-panel-height', `${Math.max(160, bottomBar.offsetTop - 32)}px`);
      const under = Math.max(0, ...Array.from(controls?.children ?? [], (each) => each.getBoundingClientRect().bottom)) - map.getBoundingClientRect().top;
      map.style.setProperty('--map-work-height', `${Math.max(96, bottomBar.offsetTop - under - 16)}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bottomBar);
    observer.observe(map);
    if (topBar) observer.observe(topBar);
    if (controls) observer.observe(controls);
    return () => observer.disconnect();
  }, [bottomBar]);
  const [flyTarget, setFlyTarget] = useState<{ center: [number, number]; zoom: number } | null>(null);

  // What-If scenario overlays (US-001) — data-driven speculative overlays.
  const whatIfScenarios = useMemo(() => loadScenarios(), []);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const activeScenario = getScenarioById(whatIfScenarios, activeScenarioId);
  // Layers we auto-revealed for the active scenario, so we can restore them on clear.
  const scenarioAutoEnabledRef = React.useRef<string[]>([]);

  const restoreScenarioLayers = useCallback(() => {
    for (const layerId of scenarioAutoEnabledRef.current) {
      setLayerVisibility(layerId, false);
    }
    scenarioAutoEnabledRef.current = [];
  }, [setLayerVisibility]);

  const handleSelectScenario = useCallback(
    (id: string) => {
      const next = toggleScenario(activeScenarioId, id);
      // Restore any layers a previous scenario revealed before switching.
      restoreScenarioLayers();
      setActiveScenarioId(next);
      if (next) {
        const scenario = getScenarioById(whatIfScenarios, next);
        // View-only adjustment: reveal affected base layers for comparison.
        // Never mutates the underlying datasets.
        const toReveal = affectedLayersFor(scenario).filter((l) => !isLayerVisible(l));
        toReveal.forEach((l) => setLayerVisibility(l, true));
        scenarioAutoEnabledRef.current = toReveal;
      }
    },
    [activeScenarioId, whatIfScenarios, restoreScenarioLayers, isLayerVisible, setLayerVisibility],
  );

  const handleClearScenario = useCallback(() => {
    restoreScenarioLayers();
    setActiveScenarioId(null);
  }, [restoreScenarioLayers]);

  // Alternative-Urheimat migration toggle (US-002) — switch between competing homeland
  // hypotheses; the active one drives which migration routes highlight vs dim.
  const hypothesisRouteLinks = useMemo(() => loadHypothesisRouteLinks(), []);
  const [activeHypothesisId, setActiveHypothesisId] = useState<string | null>(null);
  // Layers we auto-revealed for the active hypothesis, so we can restore them on clear.
  const hypothesisAutoEnabledRef = React.useRef<string[]>([]);

  const restoreHypothesisLayers = useCallback(() => {
    for (const layerId of hypothesisAutoEnabledRef.current) {
      setLayerVisibility(layerId, false);
    }
    hypothesisAutoEnabledRef.current = [];
  }, [setLayerVisibility]);

  const handleSelectHypothesis = useCallback(
    (id: string) => {
      const next = toggleHypothesis(activeHypothesisId, id);
      restoreHypothesisLayers();
      setActiveHypothesisId(next);
      if (next) {
        // View-only: reveal the routes + hypotheses layers so the effect is visible.
        const toReveal = ['routes', 'urheimat-hypotheses'].filter((l) => !isLayerVisible(l));
        toReveal.forEach((l) => setLayerVisibility(l, true));
        hypothesisAutoEnabledRef.current = toReveal;
      }
    },
    [activeHypothesisId, restoreHypothesisLayers, isLayerVisible, setLayerVisibility],
  );

  const handleClearHypothesis = useCallback(() => {
    restoreHypothesisLayers();
    setActiveHypothesisId(null);
  }, [restoreHypothesisLayers]);

  // Counterfactual trade routes (US-003) — speculative "what-if economic geography"
  // overlays, a SEPARATE dataset from the real trade routes, toggled independently.
  const counterfactualRoutes = useMemo(() => loadCounterfactualRoutes(), []);
  const [activeCounterfactualIds, setActiveCounterfactualIds] = useState<Set<string>>(
    () => new Set(),
  );

  const handleToggleCounterfactual = useCallback((id: string) => {
    setActiveCounterfactualIds((prev) => toggleCounterfactualRoute(prev, id));
  }, []);

  const handleSelectAllCounterfactual = useCallback(() => {
    setActiveCounterfactualIds(selectAllCounterfactualRoutes(counterfactualRoutes));
  }, [counterfactualRoutes]);

  const handleClearCounterfactual = useCallback(() => {
    setActiveCounterfactualIds(clearCounterfactualRoutes());
  }, []);

  const handleStoryNavigate = useCallback((center: [number, number], zoom: number) => {
    setFlyTarget({ center, zoom });
  }, []);

  const handleStoryTimeChange = useCallback((year: number) => {
    setCurrentYear(year);
  }, [setCurrentYear]);

  const handleStoryLayersChange = useCallback((layers: string[]) => {
    hideAll();
    for (const layerId of layers) {
      setLayerVisibility(layerId, true);
    }
  }, [hideAll, setLayerVisibility]);

  // Bookmark system
  const {
    bookmarks: userBookmarks,
    builtInPresets,
    saveBookmark,
    deleteBookmark,
    getShareableURL,
  } = useMapBookmarks();

  // Track current map view (center/zoom) via MapViewTracker
  const [mapCenter, setMapCenter] = React.useState<{ lat: number; lng: number }>({ lat: 20, lng: 0 });
  const [mapZoom, setMapZoom] = React.useState(2);
  const [flyToTarget, setFlyToTarget] = React.useState<{ lat: number; lng: number; zoom: number } | null>(null);

  const handleViewChange = React.useCallback((center: { lat: number; lng: number }, zoom: number) => {
    setMapCenter(center);
    setMapZoom(zoom);
  }, []);

  const currentViewState = React.useMemo((): MapViewState => {
    const opacities: Record<string, number> = {};
    layerState.layerConfigs.forEach((config) => {
      const defaultOpacity = config.opacity;
      if (defaultOpacity !== undefined) {
        opacities[config.id] = config.opacity;
      }
    });
    return {
      center: mapCenter,
      zoom: mapZoom,
      activeLayers: Array.from(layerState.activeLayers),
      layerOpacities: opacities,
      year: currentYear,
      baseMapId,
    };
  }, [mapCenter, mapZoom, layerState.activeLayers, layerState.layerConfigs, currentYear, baseMapId]);

  const handleApplyBookmark = React.useCallback((bookmark: MapBookmark) => {
    // Fly to the bookmark's location
    setFlyToTarget({ lat: bookmark.center.lat, lng: bookmark.center.lng, zoom: bookmark.zoom });

    // Apply layer state
    hideAll();
    for (const layerId of bookmark.activeLayers) {
      setLayerVisibility(layerId, true);
    }
    if (bookmark.layerOpacities) {
      for (const [layerId, opacity] of Object.entries(bookmark.layerOpacities)) {
        setLayerOpacity(layerId, opacity);
      }
    }

    // Apply time
    if (bookmark.year != null) {
      setCurrentYear(bookmark.year);
    }

    // Apply base map
    if (bookmark.baseMapId) {
      setBaseMap(bookmark.baseMapId);
    }

    // Clear flyTo target after a delay so it can be re-triggered
    setTimeout(() => setFlyToTarget(null), 1500);
  }, [hideAll, setLayerVisibility, setLayerOpacity, setCurrentYear, setBaseMap]);

  // The year on the map: the slider's, or while comparing the left side's.
  const displayYear = splitScreen.activeYear;

  // Server-side viewport culling: pass the current bbox/zoom so the API returns
  // only features intersecting the viewport (empty until the map first settles,
  // in which case the server returns the full layer). See map-performance.ts.
  const viewportKey = viewportParams(perf.viewport, perf.zoom);

  // Fetch language range data
  const { data: languageRangesData, isLoading: loadingRanges, isError: failedRanges, refetch: retryRanges } = useQuery<LanguageRangeCollection>({
    queryKey: ['/api/map/language-ranges', viewportKey],
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000, // 5 minutes
    enabled: isLayerNeeded('language-ranges'),
  });

  // Fetch language range polygons data (expanded dataset)
  const { data: languageRangePolygonsData, isLoading: loadingRangePolygons, isError: failedRangePolygons, refetch: retryRangePolygons } = useQuery<LanguageRangeCollection>({
    queryKey: ['/api/map/language-range-polygons', viewportKey],
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    enabled: isLayerNeeded('language-range-polygons') || isLayerNeeded('language-points'),
  });
  const languagePlaces = useLanguagePoints(isLayerNeeded('language-points'), languageRangePolygonsData?.features);

  // Fetch archaeological sites data
  const { data: archaeologicalSitesData, isLoading: loadingSites, isError: failedSites, refetch: retrySites } = useQuery<ArchaeologicalSiteCollection>({
    queryKey: ['/api/map/archaeological-sites', viewportKey],
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('archaeological-sites'),
  });

  // Fetch archaeological cultures data
  const { data: archaeologicalCulturesData, isLoading: loadingCultures, isError: failedCultures, refetch: retryCultures } = useQuery<ArchaeologicalCultureCollection>({
    queryKey: ['/api/map/archaeological-cultures'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('archaeological-cultures'),
  });

  // Fetch civilizations data
  const { data: civilizationsData, isLoading: loadingCivilizations, isError: failedCivilizations, refetch: retryCivilizations } = useQuery<CivilizationCollection>({
    queryKey: ['/api/map/civilizations'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerNeeded('civilizations'),
  });

  // Fetch routes data
  const { data: routesData, isLoading: loadingRoutes, isError: failedRoutes, refetch: retryRoutes } = useQuery<HistoricalRouteCollection>({
    queryKey: ['/api/map/routes'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('routes'),
  });

  // Fetch material cultures heatmap data
  const { data: materialCulturesData, isLoading: loadingMaterialCultures, isError: failedMaterialCultures, refetch: retryMaterialCultures } = useQuery<{ distributions: MaterialCultureDistribution[]; metadata: unknown }>({
    queryKey: ['/api/map/material-cultures'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('material-culture-heatmap'),
  });

  // Fetch material culture items for wave visualization
  const { data: materialCultureItemsData, isLoading: loadingMaterialCultureItems, isError: failedMaterialCultureItems, refetch: retryMaterialCultureItems } = useQuery<{ items: MaterialCultureItem[]; count: number }>({
    queryKey: ['/api/material-culture'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('material-culture'),
  });

  // Fetch cuisines data
  const { data: cuisinesData, isLoading: loadingCuisines, isError: failedCuisines, refetch: retryCuisines } = useQuery<{ cuisines: CuisineFeature[]; count: number }>({
    queryKey: ['/api/cuisines'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('cuisines'),
  });

  // Fetch music traditions data
  const { data: musicData, isLoading: loadingMusic, isError: failedMusic, refetch: retryMusic } = useQuery<{ traditions: MusicTraditionFeature[]; count: number }>({
    queryKey: ['/api/music-traditions'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('music'),
  });

  // Fetch dance traditions data
  const { data: danceData, isLoading: loadingDance, isError: failedDance, refetch: retryDance } = useQuery<{ traditions: DanceTraditionFeature[]; count: number }>({
    queryKey: ['/api/dance-traditions'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('dance'),
  });

  // Fetch religions data
  const { data: religionsData, isLoading: loadingReligions, isError: failedReligions, refetch: retryReligions } = useQuery<{ religions: ReligionFeature[]; count: number }>({
    queryKey: ['/api/religions'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('religions'),
  });

  // Fetch deities data
  const { data: deitiesData, isLoading: loadingDeities, isError: failedDeities, refetch: retryDeities } = useQuery<{ deities: DeityFeature[]; count: number }>({
    queryKey: ['/api/deities'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('mythology'),
  });

  // Fetch settlements data
  const { data: settlementsData, isLoading: loadingSettlements, isError: failedSettlements, refetch: retrySettlements } = useQuery<{ settlements: Settlement[]; count: number }>({
    queryKey: ['/api/settlements'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('settlements'),
  });

  // Fetch rivers and water features data
  const { data: riversData, isLoading: loadingRivers, isError: failedRivers, refetch: retryRivers } = useQuery<{ features: RiverWaterFeature[]; count: number }>({
    queryKey: ['/api/rivers-and-waters'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('rivers-and-waters'),
  });

  // Fetch battles data
  const { data: battlesData, isLoading: loadingBattles, isError: failedBattles, refetch: retryBattles } = useQuery<{ battles: BattleFeature[]; count: number }>({
    queryKey: ['/api/battles'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('battles'),
  });

  // Fetch haplogroups data
  const { data: haplogroupsData, isLoading: loadingHaplogroups, isError: failedHaplogroups, refetch: retryHaplogroups } = useQuery<{ haplogroups: HaplogroupFeature[]; count: number }>({
    queryKey: ['/api/haplogroups'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('haplogroups'),
    select: (data) => {
      // Transform haplogroup data to include coordinates from geographic_origin
      const haplogroups = (data.haplogroups || []).map((h: any) => ({
        id: h.id,
        name: h.name,
        haplogroupType: h.haplogroupType || h.haplogroup_type || 'Y-DNA',
        geographicOrigin: h.geographicOrigin || '',
        timeOrigin: h.timeOrigin || h.time_origin || null,
        description: h.description || '',
        associatedLanguageFamilyIds: h.associatedLanguageFamilyIds || h.associated_language_family_ids || [],
        associatedCivilizationIds: h.associatedCivilizationIds || h.associated_civilization_ids || [],
      }));
      return { haplogroups, count: haplogroups.length };
    },
  });

  // Fetch language contacts data
  const { data: languageContactsData, isLoading: loadingContacts, isError: failedContacts, refetch: retryContacts } = useQuery<{ contacts: LanguageContactFeature[]; count: number }>({
    queryKey: ['/api/language-contacts'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('language-contacts'),
  });

  // Fetch genetic-linguistic correlations
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const mapContainerRef = React.useRef<HTMLDivElement>(null);

  const [isExportingImage, setIsExportingImage] = React.useState(false);
  const exportMapImage = React.useCallback(async () => {
    if (!mapContainerRef.current) return;
    setIsExportingImage(true);
    try {
      const year = currentYear < 0 ? `${Math.abs(currentYear)}bce` : `${currentYear}ce`;
      await exportMapPNG(mapContainerRef.current, `pinakes-map-${year}.png`);
    } finally {
      setIsExportingImage(false);
    }
  }, [currentYear]);

  const toggleFullscreen = React.useCallback(() => {
    if (!document.fullscreenElement) {
      mapContainerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  React.useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const [glcHaplogroupTypeFilter, setGlcHaplogroupTypeFilter] = React.useState<'Y-chromosome' | 'mtDNA' | null>(null);
  const { data: glcData, isLoading: loadingGlc, isError: failedGlc, refetch: retryGlc } = useQuery<{
    correlations: CorrelationFeature[];
    divergences: DivergenceAnnotation[];
    summary: string;
  }>({
    queryKey: ['/api/genetic-linguistic-correlations', { haplogroupType: glcHaplogroupTypeFilter }],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('genetic-linguistic-correlation'),
  });

  // Fetch foodway events data
  const { data: foodwayEventsData, isLoading: loadingFoodwayEvents, isError: failedFoodwayEvents, refetch: retryFoodwayEvents } = useQuery<{ events: FoodwayEventFeature[]; count: number }>({
    queryKey: ['/api/foodway-events'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('foodway-events'),
  });

  // Fetch kinship systems data
  const { data: kinshipSystemsData, isLoading: loadingKinshipSystems, isError: failedKinshipSystems, refetch: retryKinshipSystems } = useQuery<{ systems: KinshipSystemFeature[]; count: number }>({
    queryKey: ['/api/kinship-systems'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('kinship-systems'),
  });

  // Fetch architectural styles data
  const { data: architecturalStylesData, isLoading: loadingArchitecturalStyles, isError: failedArchitecturalStyles, refetch: retryArchitecturalStyles } = useQuery<{ styles: ArchitecturalStyleFeature[]; count: number }>({
    queryKey: ['/api/architectural-styles'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('architectural-styles'),
  });

  // Fetch ingredient origins data
  const { data: ingredientOriginsData, isLoading: loadingIngredientOrigins, isError: failedIngredientOrigins, refetch: retryIngredientOrigins } = useQuery<{ ingredientOrigins: IngredientOriginFeature[]; count: number }>({
    queryKey: ['/api/ingredient-origins'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('ingredient-origins'),
  });

  // Fetch cooking techniques data
  const { data: cookingTechniquesData, isLoading: loadingCookingTechniques, isError: failedCookingTechniques, refetch: retryCookingTechniques } = useQuery<{ cookingTechniques: CookingTechniqueFeature[]; count: number }>({
    queryKey: ['/api/cooking-techniques'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('cooking-techniques'),
  });

  // Fetch urheimat hypotheses data
  const { data: urheimatData, isLoading: loadingUrheimat, isError: failedUrheimat, refetch: retryUrheimat } = useQuery<{ hypotheses: UrheimatHypothesisFeature[]; count: number }>({
    queryKey: ['/api/urheimat-hypotheses'],
    staleTime: 5 * 60 * 1000,
    enabled: isLayerVisible('urheimat-hypotheses'),
  });

  // Fetch languages for coordinate resolution (needed by language contacts and kinship systems layers)
  const { data: languagesForCoords, isLoading: loadingPlaces, isError: failedPlaces, refetch: retryPlaces } = useQuery<{ id: string; name: string; coordinates: { lat: number; lng: number } | null }[]>({
    queryKey: ['/api/languages'],
    staleTime: 10 * 60 * 1000,
    enabled: isLayerVisible('language-contacts') || isLayerVisible('kinship-systems'),
    select: (data: any[]) =>
      data.map((l: any) => ({
        id: l.id,
        name: l.name,
        coordinates: l.coordinates || null,
      })),
  });

  const allLanguageRanges = useMemo(() => {
    return languageRangesData?.features ?? [];
  }, [languageRangesData]);

  const allLanguageRangePolygons = useMemo(() => {
    return languageRangePolygonsData?.features ?? [];
  }, [languageRangePolygonsData]);

  const allArchaeologicalSites = useMemo(() => {
    return archaeologicalSitesData?.features ?? [];
  }, [archaeologicalSitesData]);

  const allArchaeologicalCultures = useMemo(() => {
    return (archaeologicalCulturesData?.features ?? []).filter((f) => f.geometry);
  }, [archaeologicalCulturesData]);

  const allCivilizations = useMemo(() => {
    return (civilizationsData?.features ?? []).filter((f) => f.geometry);
  }, [civilizationsData]);

  const allRoutes = useMemo(() => {
    return routesData?.features ?? [];
  }, [routesData]);

  const allMaterialCultures = useMemo(() => {
    return materialCulturesData?.distributions ?? [];
  }, [materialCulturesData]);

  const materialCultureItems = useMemo(() => {
    return materialCultureItemsData?.items ?? [];
  }, [materialCultureItemsData]);

  // Cuisine data
  const filteredCuisines = useMemo(() => {
    return (cuisinesData?.cuisines ?? []).filter((r) => r.coordinates && aliveIn(r, displayYear));
  }, [cuisinesData, displayYear]);

  // Music tradition data
  const filteredMusicTraditions = useMemo(() => {
    return (musicData?.traditions ?? []).filter((r) => r.coordinates && aliveIn(r, displayYear));
  }, [musicData, displayYear]);

  // Dance tradition data
  const filteredDanceTraditions = useMemo(() => {
    return (danceData?.traditions ?? []).filter((r) => r.coordinates && aliveIn(r, displayYear));
  }, [danceData, displayYear]);

  // Religion data
  const filteredReligions = useMemo(() => {
    return (religionsData?.religions ?? []).filter((r) => r.coordinates && aliveIn(r, displayYear));
  }, [religionsData, displayYear]);

  // Deities data
  const filteredDeities = useMemo(() => {
    return (deitiesData?.deities ?? []).filter((r) => r.coordinates && aliveIn(r, displayYear));
  }, [deitiesData, displayYear]);

  // Settlements data
  const allSettlements = useMemo(() => {
    return settlementsData?.settlements ?? [];
  }, [settlementsData]);

  // Rivers and water features data
  const allRiversAndWaters = useMemo(() => {
    return riversData?.features ?? [];
  }, [riversData]);

  // Battles data
  const allBattles = useMemo(() => {
    return (battlesData?.battles ?? []).filter((r) => r.coordinates);
  }, [battlesData]);

  // Haplogroups data
  const allHaplogroups = useMemo(() => {
    return haplogroupsData?.haplogroups ?? [];
  }, [haplogroupsData]);

  // Language contacts data
  const allLanguageContacts = useMemo(() => {
    return languageContactsData?.contacts ?? [];
  }, [languageContactsData]);

  // Genetic-linguistic correlation data
  const glcCorrelations = useMemo(() => glcData?.correlations ?? [], [glcData]);
  const glcDivergences = useMemo(() => glcData?.divergences ?? [], [glcData]);

  // Foodway events data
  const allFoodwayEvents = useMemo(() => {
    return foodwayEventsData?.events ?? [];
  }, [foodwayEventsData]);

  // Kinship systems data with coordinate resolution
  const allKinshipSystems = useMemo(() => {
    const systems = kinshipSystemsData?.systems ?? [];
    if (!languagesForCoords || languagesForCoords.length === 0) return systems;
    const langMap = new Map(languagesForCoords.map((l) => [l.id, l.coordinates]));
    return systems.map((s) => {
      // Resolve coordinates from first language with known coordinates
      for (const langId of s.languageIds) {
        const coords = langMap.get(langId);
        if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
          return { ...s, coordinates: coords };
        }
      }
      return s;
    });
  }, [kinshipSystemsData, languagesForCoords]);

  // Architectural styles data
  const allArchitecturalStyles = useMemo(() => {
    return architecturalStylesData?.styles ?? [];
  }, [architecturalStylesData]);

  // Ingredients with a known origin that had been domesticated by the current year
  const allIngredientOrigins = useMemo(() => {
    return (ingredientOriginsData?.ingredientOrigins ?? []).filter(
      (i) => i.coordinates && (i.timeOrigin === null || i.timeOrigin <= displayYear),
    );
  }, [ingredientOriginsData, displayYear]);

  const allCookingTechniques = useMemo(() => {
    return (cookingTechniquesData?.cookingTechniques ?? []).filter(
      (t) => t.coordinates && aliveIn(t, displayYear),
    );
  }, [cookingTechniquesData, displayYear]);

  // Urheimat hypotheses data
  const allUrheimatHypotheses = useMemo(() => {
    return urheimatData?.hypotheses ?? [];
  }, [urheimatData]);

  // Build language coordinate map for contacts layer
  const languageCoordsMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string; lat: number; lng: number }>();
    if (languagesForCoords) {
      for (const lang of languagesForCoords) {
        if (lang.coordinates && Number.isFinite(lang.coordinates.lat) && Number.isFinite(lang.coordinates.lng)) {
          map.set(lang.id, {
            id: lang.id,
            name: lang.name,
            lat: lang.coordinates.lat,
            lng: lang.coordinates.lng,
          });
        }
      }
    }
    return map;
  }, [languagesForCoords]);

  // Build feature lookup collections for the info panel
  const featureLookupCollections = useMemo<FeatureLookupCollections>(() => ({
    languageRanges: [...allLanguageRangePolygons, ...allLanguageRanges, ...languagePlaces.points],
    languages: [...languageCoordsMap.values()],
    archaeologicalSites: allArchaeologicalSites,
    archaeologicalCultures: allArchaeologicalCultures,
    civilizations: allCivilizations,
    routes: allRoutes,
    cuisines: filteredCuisines,
    music: filteredMusicTraditions,
    dance: filteredDanceTraditions,
    religions: filteredReligions,
    battles: allBattles,
    settlements: allSettlements,
    deities: filteredDeities,
    haplogroups: allHaplogroups,
    foodwayEvents: allFoodwayEvents,
    kinshipSystems: allKinshipSystems,
    architecturalStyles: allArchitecturalStyles,
    ingredientOrigins: allIngredientOrigins,
    cookingTechniques: allCookingTechniques,
    urheimatHypotheses: allUrheimatHypotheses,
  }), [
    allLanguageRangePolygons, allLanguageRanges, languagePlaces.points, languageCoordsMap, allSettlements, allArchaeologicalSites, allArchaeologicalCultures,
    allCivilizations, allRoutes, filteredCuisines, filteredMusicTraditions,
    filteredDanceTraditions, filteredReligions, allBattles, filteredDeities,
    allHaplogroups, allFoodwayEvents, allKinshipSystems, allArchitecturalStyles,
    allIngredientOrigins, allCookingTechniques, allUrheimatHypotheses,
  ]);

  // Feature selection state with URL deep-linking
  const {
    selectedFeatureData,
    selectedFeatureId: internalSelectedFeatureId,
    selectFeature,
    clearSelection,
  } = useMapFeatureSelection(featureLookupCollections);

  // Filter features by display time, then apply viewport culling + LOD simplification
  const prepareTerritories = useCallback(
    <F,>(features: F[]): F[] => perf.simplifyPolygons(perf.cullFeatures(features as any) as any) as any,
    [perf.cullFeatures, perf.simplifyPolygons],
  );
  const filteredLanguageRanges = useMemo(() => {
    const byTime = filterGeoJSONByTime(allLanguageRanges, displayYear);
    const culled = perf.cullFeatures(byTime);
    return perf.simplifyPolygons(culled);
  }, [allLanguageRanges, displayYear, perf.cullFeatures, perf.simplifyPolygons]);

  const filteredLanguageRangePolygons = useMemo(() => {
    const byTime = filterGeoJSONByTime(allLanguageRangePolygons, displayYear);
    const culled = perf.cullFeatures(byTime);
    return perf.simplifyPolygons(culled);
  }, [allLanguageRangePolygons, displayYear, perf.cullFeatures, perf.simplifyPolygons]);

  const filteredLanguagePoints = useMemo(
    () => (isLayerVisible('language-points') ? perf.cullFeatures(pointsIn(languagePlaces.points, displayYear)) : []),
    [isLayerVisible, languagePlaces.points, displayYear, perf.cullFeatures],
  );

  const filteredArchaeologicalSites = useMemo(() => {
    const byTime = filterGeoJSONByTime(allArchaeologicalSites, displayYear);
    return perf.cullFeatures(byTime);
  }, [allArchaeologicalSites, displayYear, perf.cullFeatures]);

  const filteredArchaeologicalCultures = useMemo(() => {
    const byTime = filterGeoJSONByTime(allArchaeologicalCultures, displayYear);
    const culled = perf.cullFeatures(byTime);
    return perf.simplifyPolygons(culled);
  }, [allArchaeologicalCultures, displayYear, perf.cullFeatures, perf.simplifyPolygons]);

  const filteredCivilizations = useMemo(() => {
    const byTime = filterGeoJSONByTime(allCivilizations, displayYear);
    const culled = perf.cullFeatures(byTime);
    return perf.simplifyPolygons(culled);
  }, [allCivilizations, displayYear, perf.cullFeatures, perf.simplifyPolygons]);

  const filteredRoutes = useMemo(() => {
    const byTime = filterGeoJSONByTime(allRoutes, displayYear);
    return perf.cullFeatures(byTime);
  }, [allRoutes, displayYear, perf.cullFeatures]);

  // Urheimat-hypothesis route emphasis (US-002): the active hypothesis highlights the
  // migration routes it implies and dims the rest. Empty when no hypothesis is active.
  const activeHypothesis = useMemo(
    () => getHypothesisById(allUrheimatHypotheses, activeHypothesisId),
    [allUrheimatHypotheses, activeHypothesisId],
  );
  const highlightedRouteIds = useMemo(() => {
    const selection = selectRoutesForHypothesis(activeHypothesis, hypothesisRouteLinks);
    if (!selection.hypothesisId) return [] as string[];
    const routeIds = filteredRoutes.map((r) => r.properties.routeId);
    return partitionRoutes(routeIds, selection).highlighted;
  }, [activeHypothesis, hypothesisRouteLinks, filteredRoutes]);

  const filteredMaterialCultures = useMemo(() => {
    // Material cultures don't have a time period directly, filter based on associated period
    // For now, show all material cultures (they're already point data with implicit time)
    return allMaterialCultures;
  }, [allMaterialCultures]);

  // Build density heatmap data from all point-like data sources
  const densityHeatmapSources = useMemo<DensityDataSources>(() => {
    const allFeatures: Array<{ geometry: { type: string; coordinates: any }; properties: Record<string, any> }> = [];
    const allCoordItems: Array<Record<string, any>> = [];

    // GeoJSON polygon/point features → centroid heat points
    if (filteredLanguageRanges.length > 0) {
      allFeatures.push(...(filteredLanguageRanges as any));
    }
    if (filteredArchaeologicalSites.length > 0) {
      allFeatures.push(...(filteredArchaeologicalSites as any));
    }
    if (filteredCivilizations.length > 0) {
      allFeatures.push(...(filteredCivilizations as any));
    }

    // Coordinate-bearing items
    if (filteredCuisines.length > 0) {
      allCoordItems.push(...filteredCuisines);
    }
    if (filteredMusicTraditions.length > 0) {
      allCoordItems.push(...filteredMusicTraditions);
    }
    if (filteredReligions.length > 0) {
      allCoordItems.push(...filteredReligions);
    }
    if (allBattles.length > 0) {
      allCoordItems.push(...allBattles);
    }
    if (allSettlements.length > 0) {
      allCoordItems.push(...allSettlements);
    }

    return {
      features: allFeatures.length > 0 ? allFeatures : undefined,
      coordItems: allCoordItems.length > 0 ? allCoordItems : undefined,
    };
  }, [
    filteredLanguageRanges, filteredArchaeologicalSites, filteredCivilizations,
    filteredCuisines, filteredMusicTraditions, filteredReligions,
    allBattles, allSettlements,
  ]);

  // Derive the active selected feature ID — internal selection takes priority
  const activeSelectedFeatureId = internalSelectedFeatureId ?? null;
  /** The selected id, for the layer that holds it: another layer may use the same id. */
  const selectedIn = (type: FeatureType) =>
    selectedFeatureData && selectedFeatureData.featureType !== type ? null : activeSelectedFeatureId;

  const measuring = measurementTool.state.mode !== 'none';
  const importing = georefTool.state.isActive;
  // What gives way keeps its work, and is back when the other closes
  const placed = asked === 'key' || (asked === 'measure' && measuring) || (asked === 'import' && importing) ? asked
    : measuring ? 'measure' : importing ? 'import' : null;
  // The key also makes way for a panel and for a record
  /** What the key has to explain: the kinds that are on the map now. */
  const presentKinds = () => {
    const placed = <T extends { coordinates?: unknown }>(records: T[]) => records.filter(({ coordinates }) => coordinates);
    return {
      civilizations: new Set(filteredCivilizations.map(({ properties }) => properties.civilizationId)),
      routes: routeKinds,
      'archaeological-sites': kindsDrawn('archaeological-sites', filteredArchaeologicalSites.map(({ properties }) => properties.siteType)),
      cuisines: kindsDrawn('cuisines', placed(filteredCuisines).map(({ region }) => region)),
      music: kindsDrawn('music', placed(filteredMusicTraditions).map(({ region }) => region)),
      dance: kindsDrawn('dance', placed(filteredDanceTraditions).map(({ danceType }) => danceType)),
      religions: kindsDrawn('religions', placed(filteredReligions).map(({ religionType }) => religionType)),
      mythology: kindsDrawn('mythology', placed(filteredDeities).map(({ mythology }) => mythology)),
      haplogroups: kindsDrawn('haplogroups', allHaplogroups.map(({ haplogroupType }) => haplogroupType)),
      'kinship-systems': kindsDrawn('kinship-systems', placed(allKinshipSystems).map(({ systemType }) => systemType)),
      'architectural-styles': kindsDrawn('architectural-styles', allArchitecturalStyles.filter(({ originCoordinates }) => originCoordinates).map(({ region }) => region)),
      'cooking-techniques': kindsDrawn('cooking-techniques', placed(allCookingTechniques).map(({ category }) => category)),
    };
  };
  const routeKinds = new Set<string>(filteredRoutes.map(({ properties }) => (properties.routeType in ROUTE_TYPE_COLORS ? properties.routeType : 'unknown')));
  const present = comparison ? undefined : presentKinds();
  const explained = hasKey(layerState.layerConfigs, layerState.activeLayers, present);
  const keyShown = explained && placed === 'key' && panel === null && !selectedFeatureData;
  const toggleKey = () => {
    // One hidden by an open popup is wanted back, not closed
    const covered = leaflet?.getPane('popupPane')?.hasChildNodes();
    if (keyShown && !covered) return setAsked(null);
    leaflet?.closePopup();
    if (selectedFeatureData) clearSelection();
    setPanel(null);
    setAsked('key');
  };
  const measure: typeof measurementTool = {
    ...measurementTool,
    setMode: (mode) => {
      // Pressed while another panel has its place, a tool in use comes back rather than ends
      const hidden = mode === 'none' && placed !== 'measure';
      if (!hidden) measurementTool.setMode(mode);
      if (mode !== 'none' || hidden) setAsked('measure');
    },
  };
  const { colorOf, failed: colorless, retry: retryColors } = useFamilyColors(isLayerVisible('language-points') || isLayerVisible('language-ranges') || isLayerVisible('language-range-polygons'));
  // Collect active polygon territories for overlap detection
  const overlapTerritories = useMemo((): TerritoryFeature[] => {
    const territories: TerritoryFeature[] = [];

    if (isLayerVisible('language-ranges')) {
      for (const f of filteredLanguageRanges) {
        territories.push({
          id: `lr-${f.id ?? f.properties.languageId}`,
          layerId: 'language-ranges',
          color: colorOf(f.properties.familyId),
          feature: f as TerritoryFeature['feature'],
        });
      }
    }

    if (isLayerVisible('civilizations')) {
      for (const f of filteredCivilizations) {
        const civId = f.properties.civilizationId;
        territories.push({
          id: `civ-${f.id ?? civId}`,
          layerId: 'civilizations',
          color: idColor(civId),
          feature: f,
        });
      }
    }

    if (isLayerVisible('archaeological-cultures')) {
      for (const f of filteredArchaeologicalCultures) {
        if (f.geometry.type === 'Point') continue;
        territories.push({
          id: `ac-${f.id ?? f.properties.cultureId}`,
          layerId: 'archaeological-cultures',
          color: '#f59e0b', // amber default for archaeological cultures
          feature: f as any,
        });
      }
    }

    return territories;
  }, [
    isLayerVisible,
    filteredLanguageRanges,
    filteredCivilizations,
    filteredArchaeologicalCultures,
  ]);

  const handleFeatureClick = selectFeature;

  // Build the flat list of keyboard-navigable features from the currently
  // visible layers. Each feature carries a representative point so arrow-key
  // (spatial) traversal works; ids match what handleFeatureClick expects.
  const navigableFeatures = useMemo<NavigableFeature[]>(() => {
    const out: NavigableFeature[] = [];
    const pushGeo = (
      items: any[],
      type: MapFeatureType,
      getId: (f: any) => string | undefined,
      getName: (f: any) => string | undefined,
    ) => {
      for (const f of items) {
        const id = getId(f);
        if (!id) continue;
        const pt = representativePoint(f.geometry);
        if (!pt) continue;
        out.push({
          id,
          name: getName(f) || id,
          type,
          lng: pt[0],
          lat: pt[1],
        });
      }
    };

    const ranges = [
      ...(isLayerVisible('language-range-polygons') ? filteredLanguageRangePolygons : []),
      ...(isLayerVisible('language-ranges') ? filteredLanguageRanges : []),
      ...filteredLanguagePoints,
    ];
    pushGeo(ranges, 'language-range',
      (f) => f.properties?.languageId || f.id,
      (f) => f.properties?.languageName || f.properties?.name);
    if (isLayerVisible('archaeological-sites')) {
      pushGeo(filteredArchaeologicalSites, 'archaeological-site',
        (f) => f.properties?.siteId || f.id,
        (f) => f.properties?.name || f.properties?.siteName);
    }
    if (isLayerVisible('civilizations')) {
      pushGeo(filteredCivilizations, 'civilization',
        (f) => f.properties?.civilizationId || f.id,
        (f) => f.properties?.name || f.properties?.civilizationName);
    }
    if (isLayerVisible('archaeological-cultures')) pushGeo(filteredArchaeologicalCultures, 'archaeological-culture', (f) => f.properties.cultureId, (f) => f.properties.name);
    if (isLayerVisible('routes')) pushGeo(filteredRoutes, 'route', (f) => f.properties.routeId, (f) => f.properties.name);

    type Spot = { lat: number; lng: number } | [number, number] | null | undefined;
    const pushRecords = <T extends { id: string; name: string }>(layer: string, type: MapFeatureType, records: T[], spotOf: (record: T) => Spot) => {
      if (!isLayerVisible(layer)) return;
      for (const record of records) {
        const spot = spotOf(record);
        if (spot) out.push({ id: record.id, name: record.name, type, ...(Array.isArray(spot) ? { lat: spot[0], lng: spot[1] } : { lat: spot.lat, lng: spot.lng }) });
      }
    };
    pushRecords('cuisines', 'cuisine', filteredCuisines, ({ coordinates }) => coordinates);
    pushRecords('music', 'music', filteredMusicTraditions, ({ coordinates }) => coordinates);
    pushRecords('dance', 'dance', filteredDanceTraditions, ({ coordinates }) => coordinates);
    pushRecords('religions', 'religion', filteredReligions, ({ coordinates }) => coordinates);
    pushRecords('mythology', 'deity', filteredDeities, ({ coordinates }) => coordinates);
    pushRecords('settlements', 'settlement', settlementsIn(allSettlements, displayYear), ({ latitude, longitude }) => [latitude, longitude]);
    pushRecords('battles', 'battle', battlesNear(allBattles, displayYear), ({ coordinates }) => coordinates);
    pushRecords('haplogroups', 'haplogroup', allHaplogroups, ({ geographicOrigin }) => regionCoords(geographicOrigin));
    pushRecords('foodway-events', 'foodway-event', allFoodwayEvents, ({ originCoordinates }) => originCoordinates);
    pushRecords('kinship-systems', 'kinship-system', allKinshipSystems.map((system) => ({ ...system, name: kinshipName(system) })), ({ coordinates }) => coordinates);
    pushRecords('architectural-styles', 'architectural-style', allArchitecturalStyles, ({ originCoordinates }) => originCoordinates);
    pushRecords('ingredient-origins', 'ingredient-origin', allIngredientOrigins, ({ coordinates }) => coordinates);
    pushRecords('cooking-techniques', 'cooking-technique', allCookingTechniques, ({ coordinates }) => coordinates);
    return out;
  }, [
    isLayerVisible,
    filteredLanguageRangePolygons,
    filteredLanguageRanges,
    filteredLanguagePoints,
    filteredArchaeologicalSites,
    filteredCivilizations,
    filteredArchaeologicalCultures, filteredRoutes, filteredCuisines, filteredMusicTraditions, filteredDanceTraditions, filteredReligions,
    filteredDeities, allSettlements, allBattles, allHaplogroups, allFoodwayEvents, allKinshipSystems, allArchitecturalStyles,
    allIngredientOrigins, allCookingTechniques, displayYear,
  ]);

  const [leaflet, setLeaflet] = useState<L.Map | null>(null);
  const featureNav = useMapFeatureNavigation(navigableFeatures, {
    onSelect: (f) => handleFeatureClick(f.id, f.type as FeatureType),
  });
  const focusedNavFeature = useMemo(
    () => navigableFeatures.find((f) => f.id === featureNav.focusedId) ?? null,
    [navigableFeatures, featureNav.focusedId],
  );

  // While the marks are walked the map itself has the focus, and its own arrow keys rest
  const walking = featureNav.navActive;
  useEffect(() => {
    if (!walking || !leaflet) return;
    leaflet.keyboard.disable();
    leaflet.getContainer().focus({ preventScroll: true });
    return () => void leaflet.keyboard.enable();
  }, [walking, leaflet]);
  useEffect(() => {
    if (!walking || !leaflet || !focusedNavFeature) return;
    leaflet.panInside([focusedNavFeature.lat, focusedNavFeature.lng], { padding: [120, 120], animate: !prefersStill() });
  }, [walking, leaflet, focusedNavFeature]);

  // Keyboard shortcuts (timeline + accessibility)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      // Let accessibility handler try first (h = high-contrast, ? = help)
      if (a11y.handleAccessibilityKey(e)) {
        e.preventDefault();
        return;
      }

      // Feature navigation mode intercepts arrow keys / Enter / etc.
      if (featureNav.handleFeatureNavKey(e)) {
        e.preventDefault();
        return;
      }

      timeKey(time, e);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [time, a11y.handleAccessibilityKey, featureNav.handleFeatureNavKey]);

  const [arrival] = React.useState(() => {
    const { lat, lng, zoom } = parseShareableState();
    return lat === undefined || lng === undefined ? null
      : { at: [lat, lng] as [number, number], zoom: zoom ?? 5, name: new URLSearchParams(window.location.search).get('mark') };
  });
  const initialCenter: [number, number] = arrival?.at ?? [20, 0];

  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const [drawnCount, setDrawnCount] = useState<number | null>(null);

  // Every layer that fetches: its id, then its state, as MapDataNotice reads it.
  const layerQueries = ([
    ['language-ranges', loadingRanges, failedRanges, retryRanges],
    ['language-range-polygons', loadingRangePolygons, failedRangePolygons, retryRangePolygons],
    ['language-points', languagePlaces.loading || loadingRangePolygons, languagePlaces.failed, languagePlaces.retry],
    ['archaeological-sites', loadingSites, failedSites, retrySites],
    ['archaeological-cultures', loadingCultures, failedCultures, retryCultures],
    ['civilizations', loadingCivilizations, failedCivilizations, retryCivilizations],
    ['routes', loadingRoutes, failedRoutes, retryRoutes],
    ['material-culture-heatmap', loadingMaterialCultures, failedMaterialCultures, retryMaterialCultures],
    ['material-culture', loadingMaterialCultureItems, failedMaterialCultureItems, retryMaterialCultureItems],
    ['cuisines', loadingCuisines, failedCuisines, retryCuisines],
    ['music', loadingMusic, failedMusic, retryMusic],
    ['dance', loadingDance, failedDance, retryDance],
    ['religions', loadingReligions, failedReligions, retryReligions],
    ['mythology', loadingDeities, failedDeities, retryDeities],
    ['settlements', loadingSettlements, failedSettlements, retrySettlements],
    ['rivers-and-waters', loadingRivers, failedRivers, retryRivers],
    ['battles', loadingBattles, failedBattles, retryBattles],
    ['haplogroups', loadingHaplogroups, failedHaplogroups, retryHaplogroups],
    ['language-contacts', loadingContacts || loadingPlaces, failedContacts || failedPlaces, () => Promise.all([retryContacts(), retryPlaces()])],
    ['genetic-linguistic-correlation', loadingGlc, failedGlc, retryGlc],
    ['foodway-events', loadingFoodwayEvents, failedFoodwayEvents, retryFoodwayEvents],
    ['kinship-systems', loadingKinshipSystems || loadingPlaces, failedKinshipSystems || failedPlaces, () => Promise.all([retryKinshipSystems(), retryPlaces()])],
    ['architectural-styles', loadingArchitecturalStyles, failedArchitecturalStyles, retryArchitecturalStyles],
    ['ingredient-origins', loadingIngredientOrigins, failedIngredientOrigins, retryIngredientOrigins],
    ['cooking-techniques', loadingCookingTechniques, failedCookingTechniques, retryCookingTechniques],
    ['urheimat-hypotheses', loadingUrheimat, failedUrheimat, retryUrheimat],
    ['density-heatmap', false, false, () => undefined],
  ] satisfies LayerQuery[]).filter(([id]) => (isComparisonLayer(id) ? isLayerNeeded(id) : isLayerVisible(id)));
  /** Why a side of the comparison is blank, or null while it has something or is loading. */
  const emptySide = (layers: Set<ComparisonLayerType>, year: number) => {
    if (layers.size === 0) return 'No layer is on for this side.';
    if (layerQueries.some(([id, loading, failed]) => isComparisonLayer(id) && layers.has(id) && (loading || failed))) return null;
    const recorded = {
      'civilizations': allCivilizations,
      'language-ranges': allLanguageRanges,
      'language-range-polygons': allLanguageRangePolygons,
    };
    if (layers.has('language-points') && pointsIn(languagePlaces.points, year).length > 0) return null;
    if ([...layers].some((id) => id !== 'language-points' && filterGeoJSONByTime<CivilizationFeature | LanguageRangeFeature>(recorded[id], year).length > 0)) return null;
    return `No ${[...layers].map((id) => COMPARISON_LAYER_LABELS[id].toLowerCase()).join(' or ')} recorded for ${formatYear(year)}.`;
  };
  const toolInUse =
    measurementTool.state.mode !== 'none' || activeScenarioId !== null || activeCounterfactualIds.size > 0 || isLayerVisible('urheimat-hypotheses');

  // What the time bar counts: the years of everything the visible layers hold, wherever it is
  const periods = useMemo<Period[]>(() => {
    const of = (features: { properties: { timePeriod?: Period } }[]) => features.flatMap((f) => f.properties.timePeriod ?? []);
    const records = (items: { timeOrigin?: number | null; timeEnd?: number | null }[] = []) =>
      items.map((r) => ({ start: r.timeOrigin ?? null, end: r.timeEnd ?? null }));
    const held: [Parameters<typeof isLayerOn>[0], () => Period[]][] = [
      ['language-range-polygons', () => of(allLanguageRangePolygons)],
      ['language-points', () => of(languagePlaces.points)],
      ['language-ranges', () => of(allLanguageRanges)],
      ['archaeological-sites', () => of(allArchaeologicalSites)],
      ['archaeological-cultures', () => of(allArchaeologicalCultures)],
      ['civilizations', () => of(allCivilizations)],
      ['routes', () => of(allRoutes)],
      ['cuisines', () => records(cuisinesData?.cuisines)],
      ['music', () => records(musicData?.traditions)],
      ['dance', () => records(danceData?.traditions)],
      ['religions', () => records(religionsData?.religions)],
      ['mythology', () => records(deitiesData?.deities)],
      ['cooking-techniques', () => records(cookingTechniquesData?.cookingTechniques)],
    ];
    return held.flatMap(([layer, read]) => (isLayerOn(layer) ? read() : []));
  }, [isLayerOn, allLanguageRangePolygons, languagePlaces.points, allLanguageRanges, allArchaeologicalSites, allArchaeologicalCultures, allCivilizations, allRoutes, cuisinesData, musicData, danceData, religionsData, deitiesData, cookingTechniquesData]);

  // A refetch after a pan or zoom counts too: the new area is blank until it lands.
  const isLoadingAnyLayer =
    useIsFetching({ predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/api/map/') }) > 0 ||
    layerQueries.some(([, loading]) => loading);

  // Compute pattern specs for TerritorialShadingProvider
  const territorialPatterns = useMemo(() => {
    if (territorialFillType === 'solid' || territorialFillType === 'gradient') return [];
    const colors = new Set<string>();
    // Collect colors from civilization palette
    for (const c of CORE_PALETTE) colors.add(c);
    return Array.from(colors).map((color) => ({
      fillType: territorialFillType,
      color,
    }));
  }, [territorialFillType]);

  const visibleLayerCount = useMemo(() =>
    Array.from(layerState.activeLayers).length,
    [layerState.activeLayers]
  );

  return (
    <div
      ref={mapContainerRef}
      className={`isolate w-full h-full relative overflow-hidden ${isFullscreen ? 'bg-card' : ''} ${a11y.highContrast ? 'map-high-contrast' : ''}`}
      role="application"
      aria-label="Interactive historical map"
      aria-roledescription="map"
    >
      {/* Screen reader summary (visually hidden) */}
      <div className="sr-only" aria-live="polite">
        {visibleLayerCount} {visibleLayerCount === 1 ? 'layer' : 'layers'} on, {drawnCount ?? 0} markers and shapes drawn.
        {comparison
          ? `Comparing ${formatYear(comparison.leftYear)} with ${formatYear(comparison.rightYear)}.`
          : `Current year: ${formatYear(currentYear)}.`}{' '}
        Press question mark for keyboard shortcuts.
      </div>

      <MapContainer
        center={initialCenter}
        zoom={arrival?.zoom ?? 2}
        minZoom={1}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={true}
        zoomControl={false}
        ref={setLeaflet}
        className="z-0"
        keyboard={true}
      >
        <PopupsStayInView />
        <PopupsTakeOver />
        <SpreadMarks />
        <MarksOutOfTabOrder />
        {walking && focusedNavFeature && (
          <CircleMarker center={[focusedNavFeature.lat, focusedNavFeature.lng]} radius={18} interactive={false} pathOptions={{ className: 'map-walk-ring', fill: false, weight: 4 }} />
        )}
        {/* Counted afresh when a layer has come: a count from before it says nothing */}
        <DrawnCount key={layerQueries.filter(([, loading]) => !loading).map(([id]) => id).join()} onChange={setDrawnCount} />
        <MapSizeTracker />
        <PopupsGiveWay drawerOpen={selectedFeatureData !== null} />

        {/* Performance: track viewport bounds and zoom for culling/LOD */}
        <MapPerformanceTracker
          onViewportChange={perf.setViewport}
          onZoomChange={perf.setZoom}
        />

        <LandBackdrop />
        <TileLayer
          key={baseMap.id}
          attribution={baseMap.attribution}
          url={baseMap.url}
          minZoom={baseMap.minZoom}
          maxZoom={baseMap.maxZoom}
          className={baseMap.followsTheme ? 'map-tiles' : undefined}
        />

        {arrival?.name && (
          <CircleMarker center={arrival.at} radius={16} interactive={false} pathOptions={{ color: 'var(--highlight)', weight: 3, fill: false }}>
            <LeafletTooltip permanent direction="top" offset={[0, -16]}>{arrival.name}</LeafletTooltip>
          </CircleMarker>
        )}

        {/* Story mode fly-to controller */}
        <MapFlyTo target={flyTarget} />

        {/* Track map center/zoom and handle flyTo for bookmarks */}
        <MapViewTracker onViewChange={handleViewChange} flyToTarget={flyToTarget} />

        {/* Geographic Search Bar */}
        <MapSearchBar container={searchSlot} />

        {/* SVG pattern definitions for hatched/striped fills */}
        {territorialPatterns.length > 0 && (
          <TerritorialShadingProvider patterns={territorialPatterns} />
        )}

        {/* Language Range Layer */}
        {isLayerVisible('language-ranges') && filteredLanguageRanges.length > 0 && (
          <LanguageRangeLayer
            features={filteredLanguageRanges}
            opacity={getLayerConfig('language-ranges')?.opacity || 0.6}
            onFeatureClick={(id) => handleFeatureClick(id, 'language-range')}
            selectedFeatureId={selectedIn('language-range')}
            fillType={territorialFillType}
          />
        )}

        {/* Language Range Polygons Layer (expanded dataset) */}
        {isLayerVisible('language-range-polygons') && filteredLanguageRangePolygons.length > 0 && (
          <LanguageRangeLayer
            published
            features={filteredLanguageRangePolygons}
            opacity={getLayerConfig('language-range-polygons')?.opacity || 0.5}
            onFeatureClick={(id) => handleFeatureClick(id, 'language-range')}
            selectedFeatureId={selectedIn('language-range')}
            fillType={territorialFillType}
          />
        )}

        {filteredLanguagePoints.length > 0 && (
          <LanguageRangeLayer
            published
            features={filteredLanguagePoints}
            opacity={getLayerConfig('language-points')?.opacity || 0.9}
            onFeatureClick={(id) => handleFeatureClick(id, 'language-range')}
            selectedFeatureId={selectedIn('language-range')}
          />
        )}

        {/* Archaeological Sites Layer */}
        {isLayerVisible('archaeological-sites') && filteredArchaeologicalSites.length > 0 && (
          <ArchaeologicalSitesLayer
            features={filteredArchaeologicalSites}
            opacity={getLayerConfig('archaeological-sites')?.opacity || 0.8}
            onFeatureClick={(id) => handleFeatureClick(id, 'archaeological-site')}
            selectedFeatureId={selectedIn('archaeological-site')}
          />
        )}

        {/* Archaeological Cultures Layer */}
        {isLayerVisible('archaeological-cultures') && filteredArchaeologicalCultures.length > 0 && (
          <ArchaeologicalCultureLayer
            features={filteredArchaeologicalCultures}
            opacity={getLayerConfig('archaeological-cultures')?.opacity || 0.5}
            onFeatureClick={(id) => handleFeatureClick(id, 'archaeological-culture')}
            selectedFeatureId={selectedIn('archaeological-culture')}
            fillType={territorialFillType}
          />
        )}

        {/* Rivers & Water Features Layer */}
        {isLayerVisible('rivers-and-waters') && allRiversAndWaters.length > 0 && (
          <RiverWaterLayer
            features={allRiversAndWaters}
            currentYear={displayYear}
            opacity={getLayerConfig('rivers-and-waters')?.opacity || 0.8}
            onFeatureClick={handleFeatureClick}
            selectedFeatureId={activeSelectedFeatureId}
          />
        )}

        {/* Civilizations Layer */}
        {isLayerVisible('civilizations') && filteredCivilizations.length > 0 && (
          <CivilizationLayer
            features={filteredCivilizations}
            opacity={getLayerConfig('civilizations')?.opacity || 0.5}
            onFeatureClick={(id) => handleFeatureClick(id, 'civilization')}
            selectedFeatureId={selectedIn('civilization')}
            fillType={territorialFillType}
            plain={isLayerVisible('routes')}
          />
        )}

        {/* Routes Layer */}
        {isLayerVisible('routes') && filteredRoutes.length > 0 && (
          <RoutesLayer
            features={filteredRoutes}
            opacity={getLayerConfig('routes')?.opacity || 0.7}
            onFeatureClick={(id) => handleFeatureClick(id, 'route')}
            selectedFeatureId={selectedIn('route')}
            isAnimating={isPlaying}
            highlightedRouteIds={highlightedRouteIds}
          />
        )}

        {/* Material Culture Wave Layer */}
        {isLayerVisible('material-culture') && materialCultureItems.length > 0 && (
          <MaterialCultureWaveLayer
            items={materialCultureItems}
            opacity={getLayerConfig('material-culture')?.opacity || 0.7}
            currentYear={displayYear}
            onItemClick={handleFeatureClick}
            selectedItemId={activeSelectedFeatureId}
            animationEnabled={isPlaying}
          />
        )}

        {/* Material Culture Heatmap */}
        {isLayerVisible('material-culture-heatmap') && filteredMaterialCultures.length > 0 && (
          <MaterialCultureHeatmap
            distributions={filteredMaterialCultures}
            opacity={getLayerConfig('material-culture-heatmap')?.opacity || 0.6}
          />
        )}

        {/* Density Heatmap Overlay */}
        {isLayerVisible('density-heatmap') && (
          <DensityHeatmapLayer
            sources={densityHeatmapSources}
            radius={getLayerConfig('density-heatmap')?.renderStyle?.heatmap?.radius ?? 20}
            blur={getLayerConfig('density-heatmap')?.renderStyle?.heatmap?.blur ?? 15}
            maxZoom={getLayerConfig('density-heatmap')?.renderStyle?.heatmap?.maxZoom ?? 12}
            gradient={getLayerConfig('density-heatmap')?.renderStyle?.heatmap?.gradient ?? 'thermal'}
            opacity={getLayerConfig('density-heatmap')?.opacity ?? 0.6}
          />
        )}

        {/* Cuisine Layer */}
        {isLayerVisible('cuisines') && filteredCuisines.length > 0 && (
          <CuisineLayer
            cuisines={filteredCuisines}
            opacity={getLayerConfig('cuisines')?.opacity || 0.8}
            onCuisineClick={(id) => handleFeatureClick(id, 'cuisine')}
            selectedCuisineId={selectedIn('cuisine')}
          />
        )}

        {/* Music Tradition Layer */}
        {isLayerVisible('music') && filteredMusicTraditions.length > 0 && (
          <MusicTraditionLayer
            traditions={filteredMusicTraditions}
            opacity={getLayerConfig('music')?.opacity || 0.8}
            onTraditionClick={(id) => handleFeatureClick(id, 'music')}
            selectedTraditionId={selectedIn('music')}
          />
        )}

        {/* Dance Tradition Layer */}
        {isLayerVisible('dance') && filteredDanceTraditions.length > 0 && (
          <DanceTraditionLayer
            traditions={filteredDanceTraditions}
            opacity={getLayerConfig('dance')?.opacity || 0.8}
            onTraditionClick={(id) => handleFeatureClick(id, 'dance')}
            selectedTraditionId={selectedIn('dance')}
          />
        )}

        {/* Religion Layer */}
        {isLayerVisible('religions') && filteredReligions.length > 0 && (
          <ReligionLayer
            religions={filteredReligions}
            opacity={getLayerConfig('religions')?.opacity || 0.8}
            onReligionClick={(id) => handleFeatureClick(id, 'religion')}
            selectedReligionId={selectedIn('religion')}
          />
        )}

        {/* Mythology Layer */}
        {isLayerVisible('mythology') && filteredDeities.length > 0 && (
          <MythologyLayer
            deities={filteredDeities}
            opacity={getLayerConfig('mythology')?.opacity || 0.8}
            onDeityClick={(id) => handleFeatureClick(id, 'deity')}
            selectedDeityId={selectedIn('deity')}
          />
        )}

        {/* Settlements Layer */}
        {isLayerVisible('settlements') && allSettlements.length > 0 && (
          <SettlementsLayer
            settlements={allSettlements}
            currentYear={displayYear}
            opacity={getLayerConfig('settlements')?.opacity || 0.9}
            onSettlementClick={(id) => handleFeatureClick(id, 'settlement')}
            selectedSettlementId={selectedIn('settlement')}
          />
        )}

        {/* Battles Layer */}
        {isLayerVisible('battles') && allBattles.length > 0 && (
          <BattlesLayer
            battles={allBattles}
            currentYear={displayYear}
            opacity={getLayerConfig('battles')?.opacity || 0.9}
            onBattleClick={(id) => handleFeatureClick(id, 'battle')}
          />
        )}

        {/* Haplogroup Layer */}
        {isLayerVisible('haplogroups') && allHaplogroups.length > 0 && (
          <HaplogroupLayer
            haplogroups={allHaplogroups}
            opacity={getLayerConfig('haplogroups')?.opacity || 0.7}
            onHaplogroupClick={(id) => handleFeatureClick(id, 'haplogroup')}
            selectedHaplogroupId={selectedIn('haplogroup')}
          />
        )}
        {/* Language Contacts Layer */}
        {isLayerVisible('language-contacts') && allLanguageContacts.length > 0 && (
          <LanguageContactsLayer
            contacts={allLanguageContacts}
            languageCoords={languageCoordsMap}
            opacity={getLayerConfig('language-contacts')?.opacity || 0.7}
            onLanguageClick={(id) => handleFeatureClick(id, 'language')}
            onContactClick={handleFeatureClick}
            selectedContactId={activeSelectedFeatureId}
          />
        )}

        {/* Genetic-Linguistic Correlation Layer */}
        {isLayerVisible('genetic-linguistic-correlation') && glcCorrelations.length > 0 && (
          <GeneticLinguisticCorrelationLayer
            correlations={glcCorrelations}
            divergences={glcDivergences}
            opacity={getLayerConfig('genetic-linguistic-correlation')?.opacity || 0.7}
          />
        )}

        {/* Foodway Events Layer */}
        {isLayerVisible('foodway-events') && allFoodwayEvents.length > 0 && (
          <FoodwayEventLayer
            events={allFoodwayEvents}
            opacity={getLayerConfig('foodway-events')?.opacity || 0.8}
            onEventClick={(id) => handleFeatureClick(id, 'foodway-event')}
            selectedEventId={selectedIn('foodway-event')}
            isAnimating={isPlaying}
          />
        )}

        {/* Kinship Systems Layer */}
        {isLayerVisible('kinship-systems') && allKinshipSystems.length > 0 && (
          <KinshipSystemLayer
            systems={allKinshipSystems}
            opacity={getLayerConfig('kinship-systems')?.opacity || 0.8}
            onSystemClick={(id) => handleFeatureClick(id, 'kinship-system')}
            selectedSystemId={selectedIn('kinship-system')}
          />
        )}

        {/* Architectural Styles Layer */}
        {isLayerVisible('architectural-styles') && allArchitecturalStyles.length > 0 && (
          <ArchitecturalStylesLayer
            styles={allArchitecturalStyles}
            opacity={getLayerConfig('architectural-styles')?.opacity || 0.8}
            onStyleClick={(id) => handleFeatureClick(id, 'architectural-style')}
            selectedStyleId={selectedIn('architectural-style')}
          />
        )}

        {/* Ingredient Origins Layer */}
        {isLayerVisible('ingredient-origins') && allIngredientOrigins.length > 0 && (
          <IngredientOriginsLayer
            ingredients={allIngredientOrigins}
            opacity={getLayerConfig('ingredient-origins')?.opacity || 0.8}
            onIngredientClick={(id) => handleFeatureClick(id, 'ingredient-origin')}
            selectedIngredientId={selectedIn('ingredient-origin')}
          />
        )}

        {/* Cooking Techniques Layer */}
        {isLayerVisible('cooking-techniques') && allCookingTechniques.length > 0 && (
          <CookingTechniquesLayer
            techniques={allCookingTechniques}
            opacity={getLayerConfig('cooking-techniques')?.opacity || 0.8}
            onTechniqueClick={(id) => handleFeatureClick(id, 'cooking-technique')}
            selectedTechniqueId={selectedIn('cooking-technique')}
          />
        )}

        {/* Urheimat Hypotheses Layer */}
        {isLayerVisible('urheimat-hypotheses') && allUrheimatHypotheses.length > 0 && (
          <UrheimatHypothesisLayer
            hypotheses={allUrheimatHypotheses}
            opacity={getLayerConfig('urheimat-hypotheses')?.opacity || 0.6}
            currentYear={displayYear}
            onHypothesisClick={(id) => handleFeatureClick(id, 'urheimat-hypothesis')}
            selectedHypothesisId={activeHypothesisId ?? selectedIn('urheimat-hypothesis')}
          />
        )}

        {/* What-If Scenario Overlay (US-001) — speculative, rendered over real layers */}
        {activeScenario && scenarioAppliesAtYear(activeScenario, displayYear) && (
          <WhatIfScenarioLayer scenario={activeScenario} opacity={0.5} />
        )}

        {/* Counterfactual Trade Routes (US-003) — speculative, separate from real routes */}
        {activeCounterfactualIds.size > 0 && (
          <CounterfactualTradeRoutesLayer
            routes={activeCounterfactualRoutes(counterfactualRoutes, activeCounterfactualIds).filter(
              (r) => routeAppliesAtYear(r, displayYear),
            )}
            opacity={0.85}
          />
        )}

        {/* Measurement Layer */}
        <MeasurementLayer measurement={measurementTool} />

        {/* Image Georeferencing Layer */}
        <ImageGeoreferenceLayer georef={georefTool} />

        {/* AI-Extracted Features Layer */}
        {featureExtraction.state.reviewableFeatures.length > 0 && (
          <ExtractedFeaturesLayer features={featureExtraction.state.reviewableFeatures} />
        )}

        {/* Map Labels Layer */}
        <MapLabelsLayer
          languageRanges={isLayerVisible('language-ranges') ? filteredLanguageRanges : undefined}
          civilizations={isLayerVisible('civilizations') ? filteredCivilizations : undefined}
          archaeologicalCultures={isLayerVisible('archaeological-cultures') ? filteredArchaeologicalCultures : undefined}
          archaeologicalSites={isLayerVisible('archaeological-sites') ? filteredArchaeologicalSites : undefined}
          routes={isLayerVisible('routes') ? filteredRoutes : undefined}
          enabledLabelLayers={enabledLabelLayers}
        />

        {/* Territory Overlap Layer */}
        {overlapTerritories.length >= 2 && (
          <TerritoryOverlapLayer
            territories={overlapTerritories}
            opacity={0.5}
          />
        )}

        {comparison?.mode === 'swipe' && (
          <MapComparison
            state={comparison}
            civilizations={allCivilizations}
            languageRanges={allLanguageRanges}
            languageRangePolygons={allLanguageRangePolygons}
            languagePoints={languagePlaces.points}
            prepare={prepareTerritories}
            opacityOf={(layer) => getLayerConfig(layer)?.opacity || 0.5}
            onFeatureClick={handleFeatureClick}
            fillType={territorialFillType}
            selectedIn={selectedIn}
            enabledLabelLayers={enabledLabelLayers}
          />
        )}

        {/* Boundary Drawing Layer */}
        <BoundaryDrawingLayer drawing={drawingTool} />

        {/* Map Context Menu (right-click "What was here?") */}
        <MapContextMenu
          yearAt={(x) => (comparison?.mode === 'swipe' && x > comparison.dividerPosition / 100 ? comparison.rightYear : displayYear)}
          onFeatureSelect={handleFeatureClick}
        />
      </MapContainer>

      {/* Map Comparison Overlays (divider, notices) */}
      <MapComparisonOverlays
        isActive={splitScreen.state.isActive}
        mode={splitScreen.state.mode}
        leftYear={splitScreen.state.leftYear}
        rightYear={splitScreen.state.rightYear}
        dividerPosition={splitScreen.state.dividerPosition}
        blinkShowingLeft={splitScreen.state.blinkShowingLeft}
        emptyLeft={comparison && emptySide(comparison.leftLayers, comparison.leftYear)}
        emptyRight={comparison && emptySide(comparison.rightLayers, comparison.rightYear)}
        onDividerPositionChange={splitScreen.setDividerPosition}
      />

      {/* Controls sit in flow and wrap, so none can cover another. */}
      <div data-map-top className="map-controls inset-x-4 top-4 !z-[1001] flex-wrap items-start justify-between">
        <div className="flex min-w-[12rem] flex-1 flex-wrap items-start gap-2">
        {/* Map Bookmarks & View Presets */}
        <BookmarkPanel
          builtInPresets={builtInPresets}
          userBookmarks={userBookmarks}
          onApplyBookmark={handleApplyBookmark}
          onSaveBookmark={saveBookmark}
          onDeleteBookmark={deleteBookmark}
          onGetShareableURL={getShareableURL}
          currentViewState={currentViewState}
        />

        <SplitScreenToggle isActive={splitScreen.state.isActive} onToggle={toggleComparison} />

        <div ref={setSearchSlot} className="w-80 max-w-full" />

        {/* Genetic-Linguistic Haplogroup Type Toggle */}
        {isLayerVisible('genetic-linguistic-correlation') && (
          <div className="bg-card rounded-lg shadow-lg border p-2 flex items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground mr-1">Filter:</span>
            <button
              onClick={() => setGlcHaplogroupTypeFilter(null)}
              className={`px-2 py-1 rounded ${glcHaplogroupTypeFilter === null ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'}`}
            >
              All
            </button>
            <button
              onClick={() => setGlcHaplogroupTypeFilter(glcHaplogroupTypeFilter === 'Y-chromosome' ? null : 'Y-chromosome')}
              className={`px-2 py-1 rounded ${glcHaplogroupTypeFilter === 'Y-chromosome' ? 'bg-green-100 text-green-700 font-medium' : 'text-muted-foreground hover:bg-accent'}`}
            >
              Y-DNA
            </button>
            <button
              onClick={() => setGlcHaplogroupTypeFilter(glcHaplogroupTypeFilter === 'mtDNA' ? null : 'mtDNA')}
              className={`px-2 py-1 rounded ${glcHaplogroupTypeFilter === 'mtDNA' ? 'bg-purple-100 text-purple-700 font-medium' : 'text-muted-foreground hover:bg-accent'}`}
            >
              mtDNA
            </button>
          </div>
        )}

        {/* Feature-navigation focus indicator (visible + SR status) */}
        {featureNav.navActive && (
          <div
            className="bg-primary text-primary-foreground text-sm px-3 py-1.5 rounded-full shadow-lg flex items-center gap-3 pointer-events-none"
          >
            <span className="font-medium">{focusedNavFeature ? focusedNavFeature.name : navigableFeatures.length === 0 ? 'Nothing on the map to walk through' : 'Arrow keys to move'}</span>
            <span className="opacity-90">{focusedNavFeature && 'Enter to open, '}Esc to stop</span>
          </div>
        )}
        </div>
        <div className="flex max-w-full flex-col items-end gap-2">
        {/* Layer Controls Panel */}
        <LayerPanel
          open={panel === 'layers'}
          onOpenChange={(open) => setPanel(open ? 'layers' : null)}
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
          enabledLabelLayers={enabledLabelLayers}
          onToggleLabelLayer={toggleLabelLayer}
        />

        {/* Story Mode Panel */}
        {showStoryMode && (
          <StoryMode
            onNavigate={handleStoryNavigate}
            onTimeChange={handleStoryTimeChange}
            onLayersChange={handleStoryLayersChange}
            onClose={() => setShowStoryMode(false)}
          />
        )}

        <SplitScreenComparison
          isOpen={splitScreen.state.isActive}
          mode={splitScreen.state.mode}
          leftYear={splitScreen.state.leftYear}
          rightYear={splitScreen.state.rightYear}
          dividerPosition={splitScreen.state.dividerPosition}
          blinkInterval={splitScreen.state.blinkInterval}
          blinkShowingLeft={splitScreen.state.blinkShowingLeft}
          minYear={timeState.minYear}
          maxYear={timeState.maxYear}
          showOptions={panel === 'compare'}
          onShowOptions={(show) => setPanel(show ? 'compare' : null)}
          onClose={toggleComparison}
          onModeChange={splitScreen.setMode}
          onLeftYearChange={splitScreen.setLeftYear}
          onRightYearChange={splitScreen.setRightYear}
          onDividerPositionChange={splitScreen.setDividerPosition}
          onBlinkIntervalChange={splitScreen.setBlinkInterval}
          onSwapYears={splitScreen.swapYears}
          leftLayers={splitScreen.state.leftLayers}
          rightLayers={splitScreen.state.rightLayers}
          onToggleLeftLayer={(id) => toggleSide('left', id)}
          onToggleRightLayer={(id) => toggleSide('right', id)}
        />

        {/* Timeline Events Sidebar */}
        <TimelineEventsSidebar
          currentYear={currentYear}
          civilizations={filteredCivilizations}
          routes={filteredRoutes}
          archaeologicalSites={filteredArchaeologicalSites}
          battles={allBattles}
          isVisible={!comparison && (isPlaying || filteredCivilizations.length > 0 || allBattles.length > 0)}
        />
        </div>
      </div>

      <div ref={setBottomBar} className="map-controls inset-x-4 bottom-5 flex-col items-center">
        <div className="h-0 w-full">
          <div className="w-fit"><div className="absolute bottom-0 left-0">
            {keyShown && (
              <MapLegend layerConfigs={layerState.layerConfigs} activeLayers={layerState.activeLayers} present={present} onClose={() => setAsked(null)} />
            )}
            {placed === 'measure' && <MeasurementCard measurement={measure} />}
            {importing && (
              <div className={placed !== 'import' ? 'hidden' : panel !== null || comparison ? 'max-sm:hidden' : undefined}>
        <ImageGeoreferencePanel
          georef={georefTool}
          mapCenter={initialCenter}
          mapZoom={2}
          extractionState={featureExtraction.state}
          onExtractFeatures={() => {
            const bounds = georefTool.georeferencedBounds || georefTool.state.bounds;
            if (georefTool.state.imageUrl && bounds) {
              featureExtraction.extractFeatures(georefTool.state.imageUrl, bounds);
            }
          }}
          onToggleFeatureAccepted={featureExtraction.toggleAccepted}
          onToggleFeatureVisible={featureExtraction.toggleVisible}
          onRemoveFeature={featureExtraction.removeFeature}
          onAcceptAllFeatures={featureExtraction.acceptAll}
          onRejectAllFeatures={featureExtraction.rejectAll}
          onConfirmFeatures={() => {
            // Features are already displayed on the map; confirming is acknowledgment
            // In the future this could save to TSV storage
            featureExtraction.dismiss();
          }}
          onDismissFeatures={featureExtraction.dismiss}
        />
              </div>
            )}
          </div></div>
        </div>
        {isLoadingAnyLayer && (
          <div
            role="status"
            className="flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm text-foreground shadow-lg"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading map data...
          </div>
        )}
        <MapDataNotice layers={layerQueries} retryColors={colorless ? retryColors : undefined} drawn={comparison ? null : drawnCount} year={displayYear} onLayers={layerState.activeLayers.size === 0 && panel !== 'layers' ? () => setPanel('layers') : undefined} />
        {splitScreen.state.isActive && splitScreen.state.mode === 'blink' && (
          <BlinkIndicator leftYear={splitScreen.state.leftYear} rightYear={splitScreen.state.rightYear} showingLeft={splitScreen.state.blinkShowingLeft} />
        )}

        {(toolsOpen || toolInUse) && (
          <div className="flex w-full flex-wrap items-end gap-2">
        {/* Measurement Panel */}
        <MeasurementButtons measurement={measure} />

        {/* What-If Scenario Control + persistent speculative banner (US-001) */}
        <WhatIfScenarioControl
          scenarios={whatIfScenarios}
          activeScenarioId={activeScenarioId}
          onSelectScenario={handleSelectScenario}
          onClear={handleClearScenario}
        />

        {/* Alternative-Urheimat migration toggle (US-002) */}
        <UrheimatHypothesisControl
          hypotheses={allUrheimatHypotheses}
          activeHypothesisId={activeHypothesisId}
          onSelectHypothesis={handleSelectHypothesis}
          onClear={handleClearHypothesis}
        />

        {/* Counterfactual trade-route overlays (US-003) */}
        <CounterfactualTradeRoutesControl
          routes={counterfactualRoutes}
          activeRouteIds={activeCounterfactualIds}
          onToggleRoute={handleToggleCounterfactual}
          onSelectAll={handleSelectAllCounterfactual}
          onClear={handleClearCounterfactual}
        />
        {/* Story Mode Toggle */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowStoryMode((prev) => !prev)}
          className="bg-card shadow-lg"
          title="Historical Tours"
        >
          <BookOpen className="mr-2 h-4 w-4" />
          Tours
        </Button>

        {/* Territorial Fill Type Selector */}
        {(isLayerVisible('civilizations') || isLayerVisible('archaeological-cultures') || isLayerVisible('language-ranges')) && (
          <div className="bg-card rounded-lg shadow-lg border p-2 flex items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground mr-1">Fill</span>
            {(['solid', 'gradient', 'hatched', 'striped'] as const).map((ft) => (
              <button
                key={ft}
                onClick={() => setTerritorialFillType(ft)}
                className={`px-2 py-1 rounded capitalize ${territorialFillType === ft ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'}`}
              >
                {ft}
              </button>
            ))}
          </div>
        )}
        {placed !== 'import' && (
          <Button variant="outline" size="sm" onClick={() => { if (!importing) georefTool.activate(); setAsked('import'); }} className="bg-card shadow-lg" title="Lay a picture of a map over this one">
            <ImageIcon className="mr-2 h-4 w-4" />
            Import a map
          </Button>
        )}
        {/* High-Contrast Toggle */}
        <Button
          variant="outline"
          size="sm"
          onClick={a11y.toggleHighContrast}
          className="bg-card shadow-lg"
          title={a11y.highContrast ? 'Disable high-contrast mode (H)' : 'Enable high-contrast mode (H)'}
          aria-pressed={a11y.highContrast}
          aria-label="Toggle high-contrast mode"
        >
          <Eye className={`h-4 w-4 ${a11y.highContrast ? 'text-yellow-600' : ''}`} />
        </Button>

        {/* Keyboard Help Toggle */}
        <Button
          variant="outline"
          size="sm"
          onClick={a11y.toggleKeyboardHelp}
          className="bg-card shadow-lg"
          title="Keyboard shortcuts (?)"
          aria-label="Show keyboard shortcuts"
        >
          <Keyboard className="h-4 w-4" />
        </Button>

          </div>
        )}
        {!keyShown && !toolsOpen && !toolInUse && panel === null && (isLayerVisible('language-points') || isLayerVisible('language-ranges')) && <div className="w-full"><FamilyStrip /></div>}
        {!keyShown && !toolsOpen && !toolInUse && panel === null && isLayerVisible('routes') && !isLayerVisible('language-points') && !isLayerVisible('language-ranges') && <div className="w-full"><RouteStrip kinds={routeKinds} /></div>}
        <div className="flex w-full flex-wrap items-end gap-2">
        {/* Base Map Selector */}
        <BaseMapSelector
          currentBaseMapId={baseMapId}
          availableMaps={availableMaps}
          onSelect={setBaseMap}
        />

        <Button variant="outline" size="sm" onClick={toggleKey} className="bg-card shadow-lg" aria-expanded={keyShown} aria-controls={keyShown ? "map-key" : undefined} disabled={!explained} title={explained ? "What the colors stand for" : "Nothing on the map has a color to explain"}>
          <Info className="mr-2 h-4 w-4" />
          Key
        </Button>

        {!toolInUse && (
          <Button variant="outline" size="sm" onKeyDown={(event) => event.key === "Escape" && setToolsOpen(false)} onClick={() => setToolsOpen((open) => !open)} className="bg-card shadow-lg" aria-expanded={toolsOpen} title="Measure, tours, what-if maps and more">
            <Wrench className="mr-2 h-4 w-4" />
            Tools
          </Button>
        )}
          <div className="ml-auto flex gap-2">
        {/* Two fingers do this on a phone */}
        <Button variant="outline" size="sm" className="bg-card shadow-lg max-sm:hidden" aria-label="Zoom in" title="Zoom in" onClick={() => leaflet?.zoomIn()}><Plus className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" className="bg-card shadow-lg max-sm:hidden" aria-label="Zoom out" title="Zoom out" onClick={() => leaflet?.zoomOut()}><Minus className="h-4 w-4" /></Button>
        {/* Export Map Image */}
        <Button
          variant="outline"
          size="sm"
          onClick={exportMapImage}
          disabled={isExportingImage}
          className="bg-card shadow-lg"
          title="Export map as PNG image"
          aria-label="Export map as PNG image"
        >
          {isExportingImage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </Button>

        {/* Fullscreen Toggle */}
        <Button
          variant="outline"
          size="sm"
          onClick={toggleFullscreen}
          className="bg-card shadow-lg"
          title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </Button>
          </div>
        </div>

        {/* A comparison has two years, and its own controls for them */}
        {!comparison && <TimeSlider time={time} periods={periods} />}
      </div>

      {/* Keyboard Shortcuts Help Dialog */}
      <Dialog open={a11y.showKeyboardHelp} onOpenChange={a11y.toggleKeyboardHelp}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
          <DialogTitle className="font-serif text-2xl">Keys for the map</DialogTitle>
          <DialogDescription className="sr-only">What each key does while the map is open.</DialogDescription>
          {[{ title: 'Time and view', keys: a11y.keyboardShortcuts }, { title: 'From place to place', keys: MAP_FEATURE_NAV_SHORTCUTS }].map(({ title, keys }) => (
            <section key={title}>
              <h3 className="mb-1 font-sans font-medium">{title}</h3>
              <dl>
                {keys.map((each) => (
                  <div key={each.key} className="flex items-baseline justify-between gap-4 border-t py-1.5">
                    <dt className="text-muted-foreground">{each.description}</dt>
                    <dd><kbd className="whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-mono text-sm">{each.key}</kbd></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </DialogContent>
      </Dialog>

      <MapFeaturePeek data={selectedFeatureData} onClose={clearSelection} />
    </div>
  );
}
