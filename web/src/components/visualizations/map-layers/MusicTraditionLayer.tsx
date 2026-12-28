import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { MUSIC_REGION_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface MusicTraditionFeature {
  id: string;
  name: string;
  nativeName: string;
  region: string;
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  associatedLanguageIds: string[];
  instruments: string[];
  scales: string[];
  rhythmicPatterns: string[];
  relatedTraditions: string[];
  description: string;
}

interface MusicTraditionLayerProps {
  traditions: MusicTraditionFeature[];
  opacity?: number;
  onTraditionClick?: (id: string) => void;
  selectedTraditionId?: string | null;
}

// Region-based color scheme (musical note inspired)
const getRegionColor = (region: string): string => {
  for (const [key, color] of Object.entries(MUSIC_REGION_COLORS)) {
    if (region.toLowerCase().includes(key.toLowerCase())) {
      return color;
    }
  }
  return INTERACTION_COLORS.defaultFallback;
};

export function MusicTraditionLayer({
  traditions,
  opacity = 0.8,
  onTraditionClick,
  selectedTraditionId,
}: MusicTraditionLayerProps) {
  if (traditions.length === 0) {
    return null;
  }

  return (
    <>
      {traditions.map((tradition) => {
        if (!tradition.coordinates) return null;
        const { lat, lng } = tradition.coordinates;
        const isSelected = selectedTraditionId === tradition.id;
        const color = getRegionColor(tradition.region);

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

export default MusicTraditionLayer;
