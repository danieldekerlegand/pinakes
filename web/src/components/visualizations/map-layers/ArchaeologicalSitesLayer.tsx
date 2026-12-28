import React, { useMemo } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import type { Path } from 'leaflet';
import type { ArchaeologicalSiteFeature } from '../../../lib/visualization/geospatial-types';
import { ARCHAEOLOGICAL_SITE_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';
import { MarkerClusterGroup } from './MarkerClusterGroup';

const CLUSTER_THRESHOLD = 200;

interface ArchaeologicalSitesLayerProps {
  features: ArchaeologicalSiteFeature[];
  opacity?: number;
  onFeatureClick?: (id: string) => void;
  selectedFeatureId?: string | null;
}

// Get color based on site type
const getSiteColor = (siteType: string): string => {
  return ARCHAEOLOGICAL_SITE_COLORS[siteType] || ARCHAEOLOGICAL_SITE_COLORS.unknown;
};

// Calculate marker radius based on importance
const getMarkerRadius = (importance: number | null): number => {
  return 4 + ((importance ?? 0) / 100) * 8;
};

export function ArchaeologicalSitesLayer({
  features,
  opacity = 0.8,
  onFeatureClick,
  selectedFeatureId,
}: ArchaeologicalSitesLayerProps) {
  // Use clustering for large datasets
  const clusterMarkers = useMemo(() => {
    if (features.length < CLUSTER_THRESHOLD) return null;
    return features.map((feature) => {
      const props = feature.properties;
      const [lng, lat] = feature.geometry.coordinates;
      return {
        position: [lat, lng] as [number, number],
        color: getSiteColor(props.siteType),
        radius: getMarkerRadius(props.importance),
        name: props.name,
        onClick: () => onFeatureClick?.(props.siteId),
      };
    });
  }, [features, onFeatureClick]);

  if (features.length === 0) {
    return null;
  }

  // Use clustered rendering for large datasets
  if (clusterMarkers) {
    return <MarkerClusterGroup markers={clusterMarkers} maxClusterRadius={60} />;
  }

  // Standard rendering for smaller datasets
  return (
    <>
      {features.map((feature) => {
        const props = feature.properties;
        const [lng, lat] = feature.geometry.coordinates;
        const isSelected = selectedFeatureId === feature.id;
        const color = getSiteColor(props.siteType);
        const radius = getMarkerRadius(props.importance);

        return (
          <CircleMarker
            key={feature.id}
            center={[lat, lng]}
            radius={isSelected ? radius * 1.5 : radius}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{
              click: () => onFeatureClick?.(props.siteId),
              mouseover: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({
                    fillOpacity: opacity * 1.2,
                    weight: 3,
                  });
                }
              },
              mouseout: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({
                    fillOpacity: opacity,
                    weight: 2,
                  });
                }
              },
            }}
          >
            <Tooltip>{props.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}
