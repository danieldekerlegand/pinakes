import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { RELIGION_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface ReligionFeature {
  id: string;
  name: string;
  nativeName: string;
  religionType: string;
  originRegion: string;
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  sacredTexts: string[];
  associatedLanguageIds: string[];
  deityPantheon: string[];
  ritualPractices: string[];
  description: string;
}

interface ReligionLayerProps {
  religions: ReligionFeature[];
  opacity?: number;
  onReligionClick?: (id: string) => void;
  selectedReligionId?: string | null;
}

// Religion type-based color scheme
const getReligionColor = (religionType: string): string => {
  return RELIGION_COLORS[religionType] || INTERACTION_COLORS.defaultFallback;
};

export function ReligionLayer({
  religions,
  opacity = 0.8,
  onReligionClick,
  selectedReligionId,
}: ReligionLayerProps) {
  if (religions.length === 0) {
    return null;
  }

  return (
    <>
      {religions.map((religion) => {
        if (!religion.coordinates) return null;
        const { lat, lng } = religion.coordinates;
        const isSelected = selectedReligionId === religion.id;
        const color = getReligionColor(religion.religionType);

        return (
          <CircleMarker
            key={religion.id}
            center={[lat, lng]}
            radius={isSelected ? 12 : 8}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{
              click: () => {
                if (onReligionClick) {
                  onReligionClick(religion.id);
                }
              },
            }}
          >
            <Tooltip>{religion.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default ReligionLayer;
