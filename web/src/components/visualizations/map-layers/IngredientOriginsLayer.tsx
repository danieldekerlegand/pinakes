import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { REGION_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface IngredientOriginFeature {
  id: string;
  name: string;
  cuisineId: string;
  originRegion: string;
  /** Null when the record gives no place. */
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  nativeName: string;
  description: string;
  sources: string[];
  sourceUrl: string | null;
  confidence: number | null;
  license: string | null;
}

interface IngredientOriginsLayerProps {
  ingredients: IngredientOriginFeature[];
  opacity?: number;
  onIngredientClick?: (id: string) => void;
  selectedIngredientId?: string | null;
}

const getRegionColor = (region: string): string => {
  for (const [key, color] of Object.entries(REGION_COLORS)) {
    if (region.toLowerCase().includes(key.toLowerCase())) {
      return color;
    }
  }
  return INTERACTION_COLORS.defaultFallback;
};

export function IngredientOriginsLayer({
  ingredients,
  opacity = 0.8,
  onIngredientClick,
  selectedIngredientId,
}: IngredientOriginsLayerProps) {
  if (ingredients.length === 0) return null;

  return (
    <>
      {ingredients.map((ingredient) => {
        if (!ingredient.coordinates) return null;
        const { lat, lng } = ingredient.coordinates;
        const isSelected = selectedIngredientId === ingredient.id;
        const color = getRegionColor(ingredient.originRegion);

        return (
          <CircleMarker
            key={ingredient.id}
            center={[lat, lng]}
            radius={isSelected ? 10 : 6}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 1.5,
            }}
            eventHandlers={{
              click: () => onIngredientClick?.(ingredient.id),
            }}
          >
            <Tooltip>{ingredient.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default IngredientOriginsLayer;
