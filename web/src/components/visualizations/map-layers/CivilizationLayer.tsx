import { escapeHtml } from '@/lib/culture-profile-report';
import { idColor } from '@/lib/visualization/color-theme';
import React, { useMemo } from 'react';
import { GeoJSON } from 'react-leaflet';
import type { PathOptions, Path } from 'leaflet';
import { smoothFeature, generateGradientEdgeRings } from '../../../lib/visualization/spline-interpolation';
import type { CivilizationFeature } from '../../../lib/visualization/geospatial-types';
import { INTERACTION_COLORS } from '../../../lib/visualization/color-theme';
import { shapesKey, useBoundaryResolver } from '../hooks/useBoundaryResolver';
import {
  type TerritorialFillType,
  generateInwardGradientRings,
  territorialClassName,
} from '../../../lib/visualization/territorial-shading';

interface CivilizationLayerProps {
  features: CivilizationFeature[];
  opacity?: number;
  onFeatureClick?: (id: string) => void;
  selectedFeatureId?: string | null;
  smoothBoundaries?: boolean;
  showGradientEdges?: boolean;
  /** Use precise GeoJSON boundaries from boundary resolver when available */
  usePreciseBoundaries?: boolean;
  fillType?: TerritorialFillType;
  /** All in one quiet ink, where colors stand for something else on the same map */
  plain?: boolean;
}

export function CivilizationLayer({
  features,
  opacity = 0.5,
  onFeatureClick,
  selectedFeatureId,
  smoothBoundaries = true,
  showGradientEdges = true,
  usePreciseBoundaries = true,
  fillType = 'solid',
  plain = false,
}: CivilizationLayerProps) {
  // Civilization colors (different from language family colors)
  const getCivilizationColor = (civilizationId: string) => (plain ? 'var(--foreground)' : idColor(civilizationId));

  // Resolve precise GeoJSON boundaries where available
  const { resolvedFeatures } = useBoundaryResolver(features, {
    enabled: usePreciseBoundaries,
    regionNameKey: 'name',
  });

  // Apply spline smoothing only to features without precise boundaries
  const processedFeatures = useMemo(() => {
    return resolvedFeatures.map(feature => {
      // Skip smoothing for features with resolved precise boundaries
      if ((feature.properties as any)._boundaryResolved || !smoothBoundaries) {
        return feature;
      }
      return smoothFeature(feature, 6, 0.5);
    });
  }, [resolvedFeatures, smoothBoundaries]);

  // Generate gradient edge features for transition zones
  const gradientEdgeData = useMemo(() => {
    if (!showGradientEdges) return null;

    const edgeFeatures: Array<{
      type: 'Feature';
      geometry: { type: 'Polygon'; coordinates: [number, number][][] };
      properties: { civilizationId: string; opacityMultiplier: number };
    }> = [];

    for (const feature of processedFeatures) {
      // Skip gradient edges for precisely-resolved boundaries
      if ((feature.properties as any)._boundaryResolved) continue;

      const coords = feature.geometry.type === 'Polygon'
        ? [feature.geometry.coordinates[0]]
        : feature.geometry.type === 'MultiPolygon'
          ? feature.geometry.coordinates.map((p) => p[0])
          : [];

      for (const ring of coords) {
        const gradientRings = generateGradientEdgeRings(ring, 3, 0.3);
        for (const { ring: edgeRing, opacityMultiplier } of gradientRings) {
          edgeFeatures.push({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [edgeRing as [number, number][]] },
            properties: {
              civilizationId: feature.properties.civilizationId,
              opacityMultiplier,
            },
          });
        }
      }
    }

    return {
      type: 'FeatureCollection' as const,
      features: edgeFeatures,
    };
  }, [processedFeatures, showGradientEdges]);

  // Generate inward gradient rings for core-to-periphery fill
  const inwardGradientData = useMemo(() => {
    if (fillType !== 'gradient') return null;

    const gradientFeatures: Array<{
      type: 'Feature';
      geometry: { type: 'Polygon'; coordinates: [number, number][][] };
      properties: { civilizationId: string; opacityMultiplier: number };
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
              civilizationId: feature.properties.civilizationId,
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
    const civColor = getCivilizationColor(props.civilizationId);
    return {
      fillColor: civColor,
      fillOpacity: opacity * 0.5 * props.opacityMultiplier,
      color: civColor,
      weight: 0,
      opacity: 0,
    };
  };

  // Style function for each feature
  const style = (feature: any): PathOptions => {
    const props = feature.properties;
    const isSelected = selectedFeatureId === feature.id;
    const civColor = getCivilizationColor(props.civilizationId);
    const isPrecise = props._boundaryResolved;
    const className = territorialClassName(fillType, civColor);

    return {
      fillColor: isSelected ? INTERACTION_COLORS.selected : civColor,
      fillOpacity: isSelected ? 0.3 : fillType === 'gradient' ? opacity * 0.15 : opacity * (plain ? 0.6 : 0.4),
      color: isSelected ? INTERACTION_COLORS.selectedBorder : civColor,
      weight: isSelected ? 3 : (isPrecise ? 2.5 : 2),
      opacity: isSelected ? 1 : 0.7,
      dashArray: isPrecise ? undefined : '5, 5',
      ...(className ? { className } : {}),
    };
  };

  // Style for gradient edge features
  const gradientEdgeStyle = (feature: any): PathOptions => {
    const props = feature.properties;
    const civColor = getCivilizationColor(props.civilizationId);

    return {
      fillColor: civColor,
      fillOpacity: opacity * 0.15 * props.opacityMultiplier,
      color: civColor,
      weight: 0.5,
      opacity: 0.2 * props.opacityMultiplier,
    };
  };

  // Event handlers for each feature
  const onEachFeature = (feature: any, layer: any) => {
    const props = feature.properties;
    layer.bindTooltip(escapeHtml(props.name), { sticky: true });

    // Click handler
    layer.on('click', () => {
      if (onFeatureClick) {
        onFeatureClick(props.civilizationId);
      }
    });

    // Hover effects
    layer.on('mouseover', function (this: Path) {
      if (feature.id !== selectedFeatureId) {
        this.setStyle({
          fillOpacity: opacity * 0.6,
          weight: 3,
        });
      }
    });

    layer.on('mouseout', function (this: Path) {
      if (feature.id !== selectedFeatureId) {
        this.setStyle({
          fillOpacity: opacity * 0.4,
          weight: 2,
        });
      }
    });
  };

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
      {/* Gradient edge layers (rendered behind main boundaries) */}
      {gradientEdgeData && gradientEdgeData.features.length > 0 && (
        <GeoJSON
          key={`gradient-${plain}-${shapesKey(processedFeatures)}`}
          data={gradientEdgeData as any}
          style={gradientEdgeStyle}
          interactive={false}
        />
      )}
      {/* Inward gradient rings for core-to-periphery fill */}
      {inwardGradientData && inwardGradientData.features.length > 0 && (
        <GeoJSON
          key={`inward-gradient-${plain}-${shapesKey(processedFeatures)}`}
          data={inwardGradientData as any}
          style={inwardGradientStyle}
          interactive={false}
        />
      )}
      {/* Main boundary layer - precise GeoJSON where available, smoothed fallback */}
      <GeoJSON
        key={`${plain} ${shapesKey(processedFeatures)}`}
        data={geoJsonData}
        style={style}
        onEachFeature={onEachFeature}
      />
    </>
  );
}
