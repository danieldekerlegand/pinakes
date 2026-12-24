import React from 'react';
import { CircleMarker, Popup } from 'react-leaflet';
import { Badge } from '../../ui/badge';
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

const formatYear = (year: number | null): string => {
  if (year === null) return 'Unknown';
  if (year < 0) return `${Math.abs(year).toLocaleString()} BCE`;
  return `${year.toLocaleString()} CE`;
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
            <Popup>
              <div className="min-w-[220px] p-2">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-base">{haplo.name}</h3>
                  <Badge
                    variant="outline"
                    className="text-xs"
                    style={{ borderColor: color, color: color }}
                  >
                    {haplo.haplogroupType}
                  </Badge>
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Origin:</span>
                    <span className="font-medium">{haplo.geographicOrigin}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-600">Time:</span>
                    <span className="font-medium">{formatYear(haplo.timeOrigin)}</span>
                  </div>

                  {haplo.associatedLanguageFamilyIds.length > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Language Families:</span>
                      <span className="font-medium text-right max-w-[120px] truncate">
                        {haplo.associatedLanguageFamilyIds.slice(0, 3).join(', ')}
                        {haplo.associatedLanguageFamilyIds.length > 3 &&
                          ` +${haplo.associatedLanguageFamilyIds.length - 3}`}
                      </span>
                    </div>
                  )}
                </div>

                {haplo.description && (
                  <p className="text-xs text-gray-500 mt-2 line-clamp-3">
                    {haplo.description}
                  </p>
                )}
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default HaplogroupLayer;
