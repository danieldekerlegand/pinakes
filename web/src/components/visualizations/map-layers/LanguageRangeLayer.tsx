import React, { useMemo } from 'react';
import { useLeafletContext } from '@react-leaflet/core';
import { GeoJSON } from 'react-leaflet';
import { canvas, circleMarker, type PathOptions, type Path } from 'leaflet';
import { useFamilyColors } from '../../../hooks/use-family-colors';
import { formatTimePeriod } from '../../../lib/visualization/geospatial-transformers';
import { smoothFeature } from '../../../lib/visualization/spline-interpolation';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { LanguageRangeFeature, LanguageRangeProperties } from '../../../lib/visualization/geospatial-types';
import { canvasColors } from '@/hooks/use-theme';
import { escapeHtml } from '../../../lib/culture-profile-report';
import { INTERACTION_COLORS } from '../../../lib/visualization/color-theme';
import { shapesKey, useBoundaryResolver } from '../hooks/useBoundaryResolver';
import {
  type TerritorialFillType,
  generateInwardGradientRings,
  territorialClassName,
} from '../../../lib/visualization/territorial-shading';

interface LanguageRangeLayerProps {
  features: LanguageRangeFeature[];
  opacity?: number;
  onFeatureClick?: (id: string) => void;
  selectedFeatureId?: string | null;
  smoothBoundaries?: boolean;
  /** Use precise GeoJSON boundaries from boundary resolver when available */
  usePreciseBoundaries?: boolean;
  fillType?: TerritorialFillType;
  /** Published outlines: drawn exactly as they came, thousands at a time. */
  published?: boolean;
}

export function LanguageRangeLayer({
  features,
  opacity = 0.6,
  onFeatureClick,
  selectedFeatureId,
  published = false,
  smoothBoundaries = !published,
  usePreciseBoundaries = !published,
  fillType = 'solid',
}: LanguageRangeLayerProps) {
  const { colorOf } = useFamilyColors();
  // Resolve precise GeoJSON boundaries where available
  const { resolvedFeatures } = useBoundaryResolver(features, {
    enabled: usePreciseBoundaries,
    regionNameKey: 'languageName',
  });

  // Apply spline smoothing only to features without precise boundaries
  const processedFeatures = useMemo(() => {
    return resolvedFeatures.map(feature => {
      if ((feature.properties as any)._boundaryResolved || !smoothBoundaries || feature.geometry.type === 'Point') {
        return feature;
      }
      return smoothFeature(feature as Feature<Polygon | MultiPolygon, LanguageRangeProperties>, 6, 0.5);
    });
  }, [resolvedFeatures, smoothBoundaries]);

  // Generate inward gradient rings for core-to-periphery fill
  const inwardGradientData = useMemo(() => {
    if (fillType !== 'gradient') return null;

    const gradientFeatures: Array<{
      type: 'Feature';
      geometry: { type: 'Polygon'; coordinates: [number, number][][] };
      properties: { familyId: string; opacityMultiplier: number };
    }> = [];

    for (const feature of processedFeatures) {
      const coords =
        feature.geometry.type === 'Polygon'
          ? [feature.geometry.coordinates[0]]
          : feature.geometry.type === 'MultiPolygon'
            ? feature.geometry.coordinates.map((p) => p[0])
            : [];

      for (const ring of coords) {
        const inwardRings = generateInwardGradientRings(ring, 4);
        for (const { ring: innerRing, opacityMultiplier } of inwardRings) {
          gradientFeatures.push({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [innerRing as [number, number][]] },
            properties: {
              familyId: feature.properties.familyId,
              opacityMultiplier,
            },
          });
        }
      }
    }

    return { type: 'FeatureCollection' as const, features: gradientFeatures };
  }, [processedFeatures, fillType]);

  // Style for inward gradient rings
  const inwardGradientStyle = (feature: any): PathOptions => {
    const props = feature.properties;
    const familyColor = colorOf(props.familyId);
    return {
      fillColor: familyColor,
      fillOpacity: opacity * 0.5 * props.opacityMultiplier,
      color: familyColor,
      weight: 0,
      opacity: 0,
    };
  };

  // A dot is parted from its neighbors by the color of the page, so that a dark map has no bright rings
  const parting = canvasColors()('var(--card)');
  // Style function for each feature
  const style = (feature: any): PathOptions => {
    const props = feature.properties;
    const isSelected = selectedFeatureId === feature.id;
    const familyColor = colorOf(props.familyId);
    const isPrecise = props._boundaryResolved;
    const className = territorialClassName(fillType, familyColor);

    return {
      fillColor: isSelected ? INTERACTION_COLORS.selected : familyColor,
      fillOpacity: isSelected ? 0.5 : fillType === 'gradient' ? opacity * 0.15 : opacity * 0.5,
      color: isSelected ? INTERACTION_COLORS.selectedBorder : parting,
      weight: isSelected ? 3 : published ? 0.5 : isPrecise ? 2.5 : 2,
      opacity: isSelected ? 1 : 0.8,
      dashArray: published || isPrecise ? undefined : '6 4',
      ...(className ? { className } : {}),
    };
  };

  // Event handlers for each feature
  const onEachFeature = (feature: any, layer: any) => {
    const props = feature.properties;

    layer.bindPopup(() => {
      const container = document.createElement('div');
      container.className = 'p-2 min-w-[220px]';

      container.innerHTML = `
        <div>
          <h3 class="font-bold text-base mb-1">${escapeHtml(props.languageName)}</h3>
          ${props.nativeName ? `<p class="text-sm text-muted-foreground mb-2">(${escapeHtml(props.nativeName)})</p>` : ''}

          <div class="space-y-1.5 text-sm">
            <div class="flex justify-between">
              <span class="text-muted-foreground">Family:</span>
              <span class="font-medium">${escapeHtml(props.familyName || 'Not recorded')}</span>
            </div>

            <div class="flex justify-between">
              <span class="text-muted-foreground">Range Type:</span>
              <span class="font-medium capitalize">${escapeHtml(props.rangeType)}</span>
            </div>

            <div class="flex justify-between">
              <span class="text-muted-foreground">Time Period:</span>
              <span class="font-medium text-right">${formatTimePeriod(props.timePeriod.start, props.timePeriod.end)}</span>
            </div>

            ${props.totalSpeakers ? `
              <div class="flex justify-between">
                <span class="text-muted-foreground">Speakers:</span>
                <span class="font-medium">${props.totalSpeakers.toLocaleString()}</span>
              </div>
            ` : ''}

            ${props.status ? `
              <div class="flex justify-between">
                <span class="text-muted-foreground">Status:</span>
                <span class="font-medium">${escapeHtml(props.status)}</span>
              </div>
            ` : ''}

            ${props.confidence ? `
              <div class="flex justify-between">
                <span class="text-muted-foreground">Confidence:</span>
                <span class="font-medium">${props.confidence}%</span>
              </div>
            ` : ''}

            ${props.iso639_1 || props.iso639_2 ? `
              <div class="flex justify-between">
                <span class="text-muted-foreground">ISO Code:</span>
                <span class="font-medium font-mono text-xs">${props.iso639_1 || props.iso639_2}</span>
              </div>
            ` : ''}

            <div class="pt-2 border-t text-muted-foreground text-xs">
              ${props.sourceUrl
                ? `<a href="${escapeHtml(props.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(props.sources?.[0] ?? 'Published data')}</a> · ${escapeHtml(props.license ?? 'licence unknown')}`
                : props.rangeType === 'place'
                  ? 'A single place: no area has been published for this language.'
                  : 'Drawn by hand; the outline is approximate.'}
            </div>

            ${props._boundarySource ? `
              <div class="pt-2 border-t">
                <span class="text-muted-foreground text-xs">Boundary: ${props._boundarySource}</span>
              </div>
            ` : ''}
          </div>
        </div>
      `;

      return container;
    });

    // Click handler
    layer.on('click', () => {
      if (onFeatureClick) {
        onFeatureClick(props.languageId);
      }
    });

    // Hover effects
    layer.on('mouseover', function (this: Path) {
      if (feature.id !== selectedFeatureId) {
        this.setStyle({
          fillOpacity: opacity * 0.7,
          weight: published ? 1.5 : 3,
        });
      }
    });

    layer.on('mouseout', function (this: Path) {
      if (feature.id !== selectedFeatureId) {
        this.setStyle({
          fillOpacity: opacity * 0.5,
          weight: published ? 0.5 : 2,
        });
      }
    });
  };

  // A canvas joins the overlay pane unless told which pane it is in.
  const { pane } = useLeafletContext();
  const renderer = useMemo(
    () => (published ? canvas({ padding: 0.5, ...(pane ? { pane } : {}) }) : undefined),
    [published, pane],
  );

  // Convert features to GeoJSON FeatureCollection
  const geoJsonData = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: processedFeatures,
  }), [processedFeatures]);

  if (features.length === 0) {
    return null;
  }

  return (
    <>
      {/* Inward gradient rings for core-to-periphery fill */}
      {inwardGradientData && inwardGradientData.features.length > 0 && (
        <GeoJSON
          key={`inward-gradient-${shapesKey(processedFeatures)}`}
          data={inwardGradientData as any}
          style={inwardGradientStyle}
        />
      )}
      <GeoJSON
        key={shapesKey(processedFeatures)}
        data={geoJsonData}
        {...(renderer ? { renderer } : {})}
        style={style}
        pointToLayer={(_, at) => circleMarker(at, { radius: 3.5, ...(renderer ? { renderer } : {}) })}
        onEachFeature={onEachFeature}
      />
    </>
  );
}
