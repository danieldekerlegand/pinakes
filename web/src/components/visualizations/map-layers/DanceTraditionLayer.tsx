import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { DANCE_TYPE_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface DanceTraditionFeature {
  id: string;
  name: string;
  nativeName: string;
  region: string;
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  associatedLanguageIds: string[];
  danceType: string;
  associatedMusicTraditionIds: string[];
  costumes: string[];
  keyMovements: string[];
  culturalSignificance: string;
  description: string;
}

interface DanceTraditionLayerProps {
  traditions: DanceTraditionFeature[];
  opacity?: number;
  onTraditionClick?: (id: string) => void;
  selectedTraditionId?: string | null;
}

const getDanceTypeColor = (danceType: string): string => {
  return DANCE_TYPE_COLORS[danceType.toLowerCase()] ?? INTERACTION_COLORS.defaultFallback;
};

export function DanceTraditionLayer({
  traditions,
  opacity = 0.8,
  onTraditionClick,
  selectedTraditionId,
}: DanceTraditionLayerProps) {
  if (traditions.length === 0) {
    return null;
  }

  return (
    <>
      {traditions.map((tradition) => {
        if (!tradition.coordinates) return null;
        const { lat, lng } = tradition.coordinates;
        const isSelected = selectedTraditionId === tradition.id;
        const color = getDanceTypeColor(tradition.danceType);

        return (
          <CircleMarker
            key={tradition.id}
            center={[lat, lng]}
            radius={isSelected ? 12 : 8}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{ click: () => onTraditionClick?.(tradition.id) }}
          >
            <Tooltip>{tradition.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default DanceTraditionLayer;
