import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { COOKING_TECHNIQUE_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface CookingTechniqueFeature {
  id: string;
  name: string;
  cuisineId: string;
  category: string;
  /** Null when the record gives no place. */
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  description: string;
  sources: string[];
  sourceUrl: string | null;
  confidence: number | null;
  license: string | null;
}

interface CookingTechniquesLayerProps {
  techniques: CookingTechniqueFeature[];
  opacity?: number;
  onTechniqueClick?: (id: string) => void;
  selectedTechniqueId?: string | null;
}

const getCategoryColor = (category: string): string => {
  return COOKING_TECHNIQUE_COLORS[category.toLowerCase()] || INTERACTION_COLORS.defaultFallback;
};

export function CookingTechniquesLayer({
  techniques,
  opacity = 0.8,
  onTechniqueClick,
  selectedTechniqueId,
}: CookingTechniquesLayerProps) {
  if (techniques.length === 0) return null;

  return (
    <>
      {techniques.map((technique) => {
        if (!technique.coordinates) return null;
        const { lat, lng } = technique.coordinates;
        const isSelected = selectedTechniqueId === technique.id;
        const color = getCategoryColor(technique.category);

        return (
          <CircleMarker
            key={technique.id}
            center={[lat, lng]}
            radius={isSelected ? 10 : 6}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 1.5,
            }}
            eventHandlers={{
              click: () => onTechniqueClick?.(technique.id),
            }}
          >
            <Tooltip>{technique.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default CookingTechniquesLayer;
