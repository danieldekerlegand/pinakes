import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { HAPLOGROUP_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';
import { regionCoords } from './region-coords';

export interface HaplogroupFeature {
  id: string;
  name: string;
  haplogroupType: string;
  geographicOrigin: string;
  timeOrigin: number | null;
  description: string;
  associatedLanguageFamilyIds: string[];
  associatedCivilizationIds: string[];
}

interface HaplogroupLayerProps {
  haplogroups: HaplogroupFeature[];
  opacity?: number;
  onHaplogroupClick?: (id: string) => void;
  selectedHaplogroupId?: string | null;
}

// Color by haplogroup type (Y-DNA vs mtDNA)
const getHaplogroupColor = (type: string): string => {
  return HAPLOGROUP_COLORS[type] || INTERACTION_COLORS.defaultFallback;
};

export function HaplogroupLayer({
  haplogroups,
  opacity = 0.7,
  onHaplogroupClick,
  selectedHaplogroupId,
}: HaplogroupLayerProps) {
  if (haplogroups.length === 0) {
    return null;
  }

  return (
    <>
      {haplogroups.map((haplo) => {
        const coords = regionCoords(haplo.geographicOrigin);
        if (!coords) return null;
        const isSelected = selectedHaplogroupId === haplo.id;
        const color = getHaplogroupColor(haplo.haplogroupType);

        return (
          <CircleMarker
            key={haplo.id}
            center={[coords.lat, coords.lng]}
            radius={isSelected ? 14 : 10}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{
              click: () => {
                if (onHaplogroupClick) {
                  onHaplogroupClick(haplo.id);
                }
              },
            }}
          >
            <Tooltip>{haplo.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default HaplogroupLayer;
