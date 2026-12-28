import React, { useEffect, useRef, useMemo } from 'react';
import { Polyline, Popup, CircleMarker, Tooltip } from 'react-leaflet';
import type { LatLngExpression, Path } from 'leaflet';
import { useQuery } from '@tanstack/react-query';
import { formatTimePeriod } from '../../../lib/visualization/geospatial-transformers';
import type { HistoricalRouteFeature } from '../../../lib/visualization/geospatial-types';
import { ROUTE_TYPE_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';
import { LAND_MASK_SOURCE, loadLandMask, type IsLand } from '../../../lib/geo/land-mask';
import {
  splitRouteByTerrain,
  unwrapRoute,
  routeTerrain,
  describeTerrain,
  getTerrainStyle,
  type RouteSegment,
} from '../../../lib/visualization/terrain-route-utils';
import { RouteElevationProfile } from './RouteElevationProfile';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';

interface RoutesLayerProps {
  features: HistoricalRouteFeature[];
  opacity?: number;
  onFeatureClick?: (id: string) => void;
  selectedFeatureId?: string | null;
  isAnimating?: boolean;
  /**
   * Route ids to emphasise (US-002 hypothesis-driven selection). When non-empty, these
   * routes are boosted and any route NOT in the set is dimmed. Empty/undefined = no
   * emphasis (all routes render normally).
   */
  highlightedRouteIds?: string[];
}

// Opacity multiplier applied to routes dimmed by an active hypothesis selection.
const DIMMED_OPACITY_FACTOR = 0.15;
// Extra stroke weight for routes an active hypothesis highlights.
const HIGHLIGHT_WEIGHT_BONUS = 2;

// Water crossings shorter than this get no marker of their own.
const MIN_MARKED_CROSSING_KM = 250;

// A route drawn before, or without, the coastline.
const UNMEASURED = { terrainType: 'land', lengthKm: 0, midpoint: [0, 0] } as const;

// Playing the timeline re-filters the features every frame but hands back the same
// objects, so each route is only measured against the coastline once.
const segmentCache = new WeakMap<HistoricalRouteFeature, RouteSegment[]>();

function segmentsOf(feature: HistoricalRouteFeature, isLand: IsLand): RouteSegment[] {
  let segments = segmentCache.get(feature);
  if (!segments) {
    segments = splitRouteByTerrain(feature.geometry.coordinates, isLand);
    segmentCache.set(feature, segments);
  }
  return segments;
}

export function RoutesLayer({
  features,
  opacity = 0.7,
  onFeatureClick,
  selectedFeatureId,
  isAnimating = false,
  highlightedRouteIds,
}: RoutesLayerProps) {
  const styleRef = useRef<HTMLStyleElement | null>(null);

  // Hypothesis-driven emphasis (US-002): when a selection is active, highlighted routes
  // are boosted and all others dimmed. No selection ⇒ every route renders 'normal'.
  const emphasisFor = useMemo(() => {
    const highlighted = new Set(highlightedRouteIds ?? []);
    const active = highlighted.size > 0;
    return (routeId: string): 'highlight' | 'dim' | 'normal' => {
      if (!active) return 'normal';
      return highlighted.has(routeId) ? 'highlight' : 'dim';
    };
  }, [highlightedRouteIds]);

  useEffect(() => {
    if (!styleRef.current) {
      const style = document.createElement('style');
      style.textContent = `
        @keyframes dash-flow {
          to { stroke-dashoffset: -30; }
        }
        .animated-route {
          animation: dash-flow 1s linear infinite;
        }
      `;
      document.head.appendChild(style);
      styleRef.current = style;
    }
    return () => {
      if (styleRef.current) {
        document.head.removeChild(styleRef.current);
        styleRef.current = null;
      }
    };
  }, []);

  // Until the coastline has loaded (or if it cannot be), routes are drawn plainly and
  // nothing is said about what they cross.
  const { data: isLand, isError: coastlineFailed } = useQuery({
    queryKey: ['land-mask'],
    queryFn: async () => ({ test: await loadLandMask() }),
    staleTime: Infinity,
    retry: 1,
    // Offline, fail and say so instead of waiting for a connection.
    networkMode: 'always',
    select: (mask) => mask.test,
  });

  const routes = useMemo(
    () =>
      features.map((feature) => ({
        feature,
        segments: isLand ? segmentsOf(feature, isLand) : null,
      })),
    [features, isLand],
  );

  const getRouteColor = (routeType: string): string => {
    return ROUTE_TYPE_COLORS[routeType] || ROUTE_TYPE_COLORS.unknown;
  };

  if (features.length === 0) return null;

  return (
    <>
      {routes.map(({ feature, segments }) => {
        const props = feature.properties;
        const isSelected = selectedFeatureId === feature.id;
        const baseColor = getRouteColor(props.routeType);
        const emphasis = emphasisFor(props.routeId);
        // Dim non-selected routes when a hypothesis is active; boost highlighted ones.
        // A directly-selected route always renders at full emphasis.
        const dimFactor = emphasis === 'dim' && !isSelected ? DIMMED_OPACITY_FACTOR : 1;
        const weightBonus = emphasis === 'highlight' && !isSelected ? HIGHLIGHT_WEIGHT_BONUS : 0;
        const pieces = segments ?? [
          { ...UNMEASURED, coordinates: unwrapRoute(feature.geometry.coordinates) },
        ];

        return (
          <React.Fragment key={feature.id}>
            {pieces.map((piece, index) => {
              const style = getTerrainStyle(piece.terrainType);
              const positions = piece.coordinates.map(
                ([lng, lat]) => [lat, lng] as LatLngExpression,
              );
              const weight = isSelected ? 5 : style.weight + weightBonus;
              const lineOpacity = isSelected ? 1 : opacity * style.opacity * dimFactor;

              const popup = (
                <Popup>
                  <RoutePopupContent
                    feature={feature}
                    segments={segments}
                    isLand={isLand}
                    coastlineFailed={coastlineFailed}
                    baseColor={baseColor}
                    onFeatureClick={onFeatureClick}
                  />
                </Popup>
              );

              return (
                <React.Fragment key={index}>
                  <Polyline
                    positions={positions}
                    pathOptions={{
                      color: isSelected ? INTERACTION_COLORS.selectedBorder : baseColor,
                      weight,
                      opacity: lineOpacity,
                      dashArray: isAnimating ? '10, 10' : style.dashArray,
                      lineCap: style.lineCap,
                      className: isAnimating && !isSelected && emphasis !== 'dim'
                        ? 'animated-route'
                        : undefined,
                    }}
                    eventHandlers={{
                      mouseover: function (this: Path) {
                        if (!isSelected) this.setStyle({ weight: 5, opacity: opacity * 1.2 });
                      },
                      mouseout: function (this: Path) {
                        if (!isSelected) this.setStyle({ weight, opacity: lineOpacity });
                      },
                    }}
                  >
                    {popup}
                  </Polyline>

                  {piece.terrainType === 'maritime' && piece.lengthKm >= MIN_MARKED_CROSSING_KM && (
                    <CircleMarker
                      center={[piece.midpoint[1], piece.midpoint[0]]}
                      radius={4}
                      pathOptions={{
                        color: baseColor,
                        fillColor: '#ffffff',
                        fillOpacity: 0.9 * dimFactor,
                        opacity: dimFactor,
                        weight: 1.5,
                      }}
                    >
                      <Tooltip direction="top" offset={[0, -5]} permanent={false}>
                        <span className="text-xs">
                          Crosses about {Math.round(piece.lengthKm / 50) * 50} km of sea
                        </span>
                      </Tooltip>
                      {popup}
                    </CircleMarker>
                  )}
                </React.Fragment>
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
}

function RoutePopupContent({
  feature,
  segments,
  isLand,
  coastlineFailed,
  baseColor,
  onFeatureClick,
}: {
  feature: HistoricalRouteFeature;
  segments: RouteSegment[] | null;
  isLand: IsLand | undefined;
  coastlineFailed: boolean;
  baseColor: string;
  onFeatureClick?: (id: string) => void;
}) {
  const props = feature.properties;
  return (
    <div className="p-2 min-w-[220px]">
      <h3 className="font-bold text-base mb-1">{props.name}</h3>

      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Kind</span>
          <Badge variant="outline" className="text-xs capitalize">
            {props.routeType}
          </Badge>
        </div>

        {segments ? (
          <div className="flex justify-between">
            <span className="text-muted-foreground">It crosses</span>
            <span className="font-medium">{describeTerrain(segments)}</span>
          </div>
        ) : (
          <p className="!my-0 text-xs text-muted-foreground">
            {coastlineFailed
              ? 'The coastline could not be loaded, so land, sea and elevation are not shown.'
              : 'Loading the coastline…'}
          </p>
        )}

        <div className="flex justify-between">
          <span className="text-muted-foreground">When</span>
          <span className="font-medium text-right">
            {formatTimePeriod(props.timePeriod.start, props.timePeriod.end)}
          </span>
        </div>

        <div className="flex justify-between">
          <span className="text-muted-foreground">Traveled</span>
          <span className="font-medium first-letter:uppercase">{props.direction === 'unidirectional' ? 'One way' : props.direction === 'bidirectional' ? 'Both ways' : props.direction}</span>
        </div>

        {/* Above the chart, which is loaded late and pushes what is below it out of view */}
        <Button size="sm" className="w-full" onClick={() => onFeatureClick?.(props.routeId)}>Open the record</Button>

        {segments && isLand && routeTerrain(segments) !== 'maritime' && (
          <div className="pt-2 border-t">
            <RouteElevationProfile
              routeId={props.routeId}
              coordinates={feature.geometry.coordinates}
              isLand={isLand}
              color={baseColor}
            />
          </div>
        )}

        {segments && (
          <p className="!my-0 text-[10px] text-muted-foreground">Coastline: {LAND_MASK_SOURCE}.</p>
        )}

        {props.linguisticImpact && (
          <div className="pt-2 border-t">
            <span className="text-muted-foreground text-xs font-medium">What it did to languages</span>
            <p className="text-xs mt-1 text-foreground">{props.linguisticImpact}</p>
          </div>
        )}

        {props.tradedGoods && props.tradedGoods.length > 0 && (
          <div className="pt-2 border-t">
            <span className="text-muted-foreground text-xs font-medium">What was carried</span>
            <div className="flex flex-wrap gap-1 mt-1">
              {props.tradedGoods.slice(0, 4).map((good, idx) => (
                <span
                  key={idx}
                  className="inline-block px-2 py-0.5 text-xs bg-green-100 text-green-800 rounded"
                >
                  {good}
                </span>
              ))}
              {props.tradedGoods.length > 4 && (
                <span className="text-xs text-muted-foreground">
                  and {props.tradedGoods.length - 4} more
                </span>
              )}
            </div>
          </div>
        )}

        {props.associatedLanguageIds && props.associatedLanguageIds.length > 0 && (
          <div className="pt-2 border-t">
            <span className="text-muted-foreground text-xs">
              It touched {props.associatedLanguageIds.length === 1 ? 'one language' : `${props.associatedLanguageIds.length} languages`}
            </span>
          </div>
        )}

        {props.sources && props.sources.length > 0 && (
          <div className="pt-2 border-t">
            <span className="text-muted-foreground text-xs">
              {props.sources.length === 1 ? 'One source' : `${props.sources.length} sources`}
            </span>
          </div>
        )}
      </div>

    </div>
  );
}
