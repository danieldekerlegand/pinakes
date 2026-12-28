import React from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { KINSHIP_SYSTEM_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface KinshipSystemFeature {
  id: string;
  systemType: string;
  languageIds: string[];
  terminology: Record<string, string>;
  descentRule: string;
  residenceRule: string;
  associatedCivilizations: string;
  coordinates?: { lat: number; lng: number };
}

interface KinshipSystemLayerProps {
  systems: KinshipSystemFeature[];
  opacity?: number;
  onSystemClick?: (id: string) => void;
  selectedSystemId?: string | null;
}

// Kinship system type color scheme
/** Several peoples count their kin the same way, so the name says whose way it is. */
export const kinshipName = ({ systemType, associatedCivilizations }: Pick<KinshipSystemFeature, 'systemType' | 'associatedCivilizations'>) => [`${systemType} kinship`, associatedCivilizations].filter(Boolean).join(', ');

const getSystemColor = (systemType: string): string => {
  return KINSHIP_SYSTEM_COLORS[systemType] || INTERACTION_COLORS.defaultFallback;
};

export function KinshipSystemLayer({
  systems,
  opacity = 0.8,
  onSystemClick,
  selectedSystemId,
}: KinshipSystemLayerProps) {
  if (systems.length === 0) {
    return null;
  }

  return (
    <>
      {systems.map((system) => {
        if (!system.coordinates) return null;
        const { lat, lng } = system.coordinates;
        const isSelected = selectedSystemId === system.id;
        const color = getSystemColor(system.systemType);

        return (
          <CircleMarker
            key={system.id}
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
                if (onSystemClick) {
                  onSystemClick(system.id);
                }
              },
            }}
          >
            <Tooltip>{kinshipName(system)}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default KinshipSystemLayer;
