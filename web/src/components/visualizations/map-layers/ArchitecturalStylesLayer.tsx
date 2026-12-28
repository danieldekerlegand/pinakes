import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { ARCHITECTURE_REGION_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface ArchitecturalStyleFeature {
  id: string;
  name: string;
  stylePeriod: string;
  originDate: number;
  endDate: number;
  originCoordinates: { lat: number; lng: number } | null;
  region: string;
  description: string;
  associatedCivilizations: string;
  associatedLanguages: string[];
  keyFeatures: string[];
  notableExamples: string[];
  buildingTypes: string[];
}

interface ArchitecturalStylesLayerProps {
  styles: ArchitecturalStyleFeature[];
  opacity?: number;
  onStyleClick?: (id: string) => void;
  selectedStyleId?: string | null;
}

const getRegionColor = (region: string): string => {
  for (const [key, color] of Object.entries(ARCHITECTURE_REGION_COLORS)) {
    if (region.toLowerCase().includes(key.toLowerCase())) {
      return color;
    }
  }
  return INTERACTION_COLORS.defaultFallback;
};

export function ArchitecturalStylesLayer({
  styles,
  opacity = 0.8,
  onStyleClick,
  selectedStyleId,
}: ArchitecturalStylesLayerProps) {
  if (styles.length === 0) {
    return null;
  }

  return (
    <>
      {styles.map((style) => {
        if (!style.originCoordinates) return null;
        const { lat, lng } = style.originCoordinates;
        const isSelected = selectedStyleId === style.id;
        const color = getRegionColor(style.region);

        return (
          <CircleMarker
            key={style.id}
            center={[lat, lng]}
            radius={isSelected ? 14 : 10}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{ click: () => onStyleClick?.(style.id) }}
          >
            <Tooltip>{style.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}
