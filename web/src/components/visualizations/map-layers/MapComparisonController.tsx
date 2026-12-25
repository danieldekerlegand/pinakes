import { useEffect, useMemo, type ComponentProps } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import { Pane, useMap } from 'react-leaflet';
import { filterGeoJSONByTime } from '../../../lib/visualization/geospatial-transformers';
import type { CivilizationFeature, LanguageRangeFeature } from '../../../lib/visualization/geospatial-types';
import { pointsIn } from '../hooks/useLanguagePoints';
import { formatYear, type ComparisonLayerType, type SplitScreenState } from '../hooks/useSplitScreen';
import { CivilizationLayer } from './CivilizationLayer';
import { LAND_PANE } from './LandBackdrop';
import { LanguageRangeLayer } from './LanguageRangeLayer';
import { MapLabelsLayer } from './MapLabelsLayer';
import { SwipeDivider } from './SwipeDivider';

const RIGHT_PANES = ['comparison-ranges', 'comparison', 'comparison-labels'];
/** Both sides share the base map, and a popup may cross the divider. */
const SHARED_PANES = new Set([LAND_PANE, 'mapPane', 'tilePane', 'tooltipPane', 'popupPane']);

interface MapComparisonProps {
  state: SplitScreenState;
  /** Every loaded feature of each layer, whatever its year. */
  civilizations: CivilizationFeature[];
  languageRanges: LanguageRangeFeature[];
  languageRangePolygons: LanguageRangeFeature[];
  languagePoints: LanguageRangeFeature[];
  /** The map's own culling and simplifying, so both sides draw alike. */
  prepare: <F extends CivilizationFeature | LanguageRangeFeature>(features: F[]) => F[];
  opacityOf: (layer: ComparisonLayerType) => number;
  onFeatureClick: (id: string, type: 'civilization' | 'language-range') => void;
  fillType?: ComponentProps<typeof CivilizationLayer>['fillType'];
  selectedIn: (type: 'civilization' | 'language-range') => string | null | undefined;
  enabledLabelLayers: Set<string>;
}

/** The right half of a swipe: the same layers as the left, drawn for the other year. */
export function MapComparison({ state, civilizations, languageRanges, languageRangePolygons, languagePoints, prepare, opacityOf, onFeatureClick, fillType, selectedIn, enabledLabelLayers }: MapComparisonProps) {
  const map = useMap();
  const { rightYear, rightLayers, dividerPosition } = state;

  useEffect(() => {
    const clip = () => clipSides(map, dividerPosition);
    clip();
    // Layers switched on while comparing bring panes of their own.
    map.on('move zoom resize viewreset layeradd', clip);
    return () => {
      map.off('move zoom resize viewreset layeradd', clip);
      for (const pane of Object.values(map.getPanes())) if (pane) pane.style.clipPath = '';
    };
  }, [map, dividerPosition]);

  const at = <F extends CivilizationFeature | LanguageRangeFeature>(layer: ComparisonLayerType, all: F[]) =>
    rightLayers.has(layer) ? prepare(filterGeoJSONByTime(all, rightYear)) : [];
  const right = useMemo(() => ({
    civilizations: at('civilizations', civilizations),
    ranges: at('language-ranges', languageRanges),
    polygons: at('language-range-polygons', languageRangePolygons),
    points: rightLayers.has('language-points') ? prepare(pointsIn(languagePoints, rightYear)) : [],
  }), [civilizations, languageRanges, languageRangePolygons, languagePoints, prepare, rightLayers, rightYear]);

  const range = { fillType, selectedFeatureId: selectedIn('language-range') };
  const openRange = (id: string) => onFeatureClick(id, 'language-range');
  return (
    <>
      <Pane name={RIGHT_PANES[0]} style={{ zIndex: 440 }}>
        <LanguageRangeLayer {...range} published features={right.polygons} opacity={opacityOf('language-range-polygons')} onFeatureClick={openRange} />
        <LanguageRangeLayer {...range} published features={right.points} opacity={opacityOf('language-points')} onFeatureClick={openRange} />
      </Pane>
      <Pane name={RIGHT_PANES[1]} style={{ zIndex: 450 }}>
        <LanguageRangeLayer {...range} features={right.ranges} opacity={opacityOf('language-ranges')} onFeatureClick={openRange} />
        <CivilizationLayer fillType={fillType} selectedFeatureId={selectedIn('civilization')} features={right.civilizations} opacity={opacityOf('civilizations')} onFeatureClick={(id) => onFeatureClick(id, 'civilization')} />
      </Pane>
      <MapLabelsLayer paneName={RIGHT_PANES[2]} languageRanges={right.ranges} civilizations={right.civilizations} enabledLabelLayers={enabledLabelLayers} />
    </>
  );
}

/**
 * Cuts every pane at the divider. A Leaflet pane has no size of its own and slides as the
 * map is dragged, so the cut is in pixels from the pane's origin, never in per cent.
 */
function clipSides(map: LeafletMap, dividerPosition: number) {
  const { x, y } = map.containerPointToLayerPoint([0, 0]);
  const { x: width, y: height } = map.getSize();
  const divider = x + (width * dividerPosition) / 100;
  const box = (from: number, to: number) =>
    `polygon(${from}px ${y}px, ${to}px ${y}px, ${to}px ${y + height}px, ${from}px ${y + height}px)`;
  for (const [name, pane] of Object.entries(map.getPanes())) {
    if (!pane || SHARED_PANES.has(name)) continue;
    pane.style.clipPath = RIGHT_PANES.includes(name) ? box(divider, x + width) : box(x, divider);
  }
}

/** What a comparison lays over the map: the divider, and why a side shows nothing. */
export function MapComparisonOverlays({ isActive, mode, leftYear, rightYear, dividerPosition, blinkShowingLeft, emptyLeft, emptyRight, onDividerPositionChange }: {
  isActive: boolean;
  mode: 'swipe' | 'blink';
  leftYear: number;
  rightYear: number;
  dividerPosition: number;
  blinkShowingLeft: boolean;
  emptyLeft: string | null;
  emptyRight: string | null;
  onDividerPositionChange: (position: number) => void;
}) {
  return (
    <>
      {/* Swipe divider */}
      {isActive && mode === 'swipe' && (
        <SwipeDivider
          position={dividerPosition}
          leftYear={leftYear}
          rightYear={rightYear}
          onPositionChange={onDividerPositionChange}
        />
      )}

      {isActive && (mode === 'swipe'
        ? [[emptyLeft, 0, dividerPosition], [emptyRight, dividerPosition, 100]] as const
        : [[blinkShowingLeft ? emptyLeft : emptyRight, 0, 100]] as const
      ).map(([message, from, to]) => message && (
        <div
          key={from}
          role="status"
          className="pointer-events-none absolute top-1/2 z-[1000] flex justify-center px-4"
          style={{ left: `${from}%`, width: `${to - from}%` }}
        >
          <span className="rounded-lg border bg-card px-3 py-2 text-center text-sm text-foreground shadow-lg">
            {message}
          </span>
        </div>
      ))}
    </>
  );
}

/** Which of the two years a blinking map shows now. */
export function BlinkIndicator({ leftYear, rightYear, showingLeft }: { leftYear: number; rightYear: number; showingLeft: boolean }) {
  return (
    <div className={`rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg transition-colors ${showingLeft ? 'bg-blue-500' : 'bg-orange-500'}`}>
      {showingLeft ? `Period A: ${formatYear(leftYear)}` : `Period B: ${formatYear(rightYear)}`}
    </div>
  );
}
