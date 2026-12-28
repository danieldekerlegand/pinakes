import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { REGION_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface CuisineFeature {
  id: string;
  name: string;
  nativeName: string;
  region: string;
  coordinates: { lat: number; lng: number } | null;
  associatedLanguageIds: string[];
  timeOrigin: number | null;
  timeEnd: number | null;
  description: string;
  itemCount?: number;
}

interface CuisineLayerProps {
  cuisines: CuisineFeature[];
  opacity?: number;
  onCuisineClick?: (id: string) => void;
  selectedCuisineId?: string | null;
}

// Region-based color scheme
const getRegionColor = (region: string): string => {
  // Find matching region
  for (const [key, color] of Object.entries(REGION_COLORS)) {
    if (region.toLowerCase().includes(key.toLowerCase())) {
      return color;
    }
  }
  return INTERACTION_COLORS.defaultFallback;
};

export function CuisineLayer({
  cuisines,
  opacity = 0.8,
  onCuisineClick,
  selectedCuisineId,
}: CuisineLayerProps) {
  if (cuisines.length === 0) {
    return null;
  }

  return (
    <>
      {cuisines.map((cuisine) => {
        if (!cuisine.coordinates) return null;
        const { lat, lng } = cuisine.coordinates;
        const isSelected = selectedCuisineId === cuisine.id;
        const color = getRegionColor(cuisine.region);

        return (
          <CircleMarker
            key={cuisine.id}
            center={[lat, lng]}
            radius={isSelected ? 12 : 8}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{ click: () => onCuisineClick?.(cuisine.id) }}
          >
            <Tooltip>{cuisine.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default CuisineLayer;
