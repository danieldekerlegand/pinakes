import React from 'react';
import { CircleMarker, Tooltip, Polyline } from 'react-leaflet';
import { MYTHOLOGY_COLORS, INTERACTION_COLORS, MAP_TEXT_COLORS } from '../../../lib/visualization/color-theme';

export interface DeityFeature {
  id: string;
  name: string;
  nativeName: string;
  mythology: string;
  domain: string[];
  coordinates: { lat: number; lng: number } | null;
  timeOrigin: number | null;
  timeEnd: number | null;
  associatedLanguageIds: string[];
  equivalentDeityIds: string[];
  attributes: string[];
  symbols: string[];
  description: string;
}

interface MythologyLayerProps {
  deities: DeityFeature[];
  opacity?: number;
  onDeityClick?: (id: string) => void;
  selectedDeityId?: string | null;
  showEquivalentLinks?: boolean;
}

const getMythologyColor = (mythology: string): string => {
  return MYTHOLOGY_COLORS[mythology] || INTERACTION_COLORS.defaultFallback;
};

export function MythologyLayer({
  deities,
  opacity = 0.8,
  onDeityClick,
  selectedDeityId,
  showEquivalentLinks = true,
}: MythologyLayerProps) {
  if (deities.length === 0) return null;

  // Build equivalent links between deities that are both in the dataset
  const deityMap = new Map(deities.map((d) => [d.id, d]));
  const equivalentLinks: Array<{ from: DeityFeature; to: DeityFeature; line: { lat: number; lng: number }[] }> = [];

  if (showEquivalentLinks) {
    const seen = new Set<string>();
    for (const deity of deities) {
      for (const eqId of deity.equivalentDeityIds) {
        const other = deityMap.get(eqId);
        if (!deity.coordinates || !other?.coordinates) continue;
        const key = [deity.id, eqId].sort().join('-');
        if (seen.has(key)) continue;
        seen.add(key);
        equivalentLinks.push({ from: deity, to: other, line: [deity.coordinates, other.coordinates] });
      }
    }
  }

  return (
    <>
      {/* Equivalent deity connection lines */}
      {equivalentLinks.map(({ from, to, line }) => (
        <Polyline
          key={`link-${from.id}-${to.id}`}
          positions={line}
          interactive={false}
          pathOptions={{
            color: MAP_TEXT_COLORS.muted,
            weight: 1.5,
            opacity: 0.4,
            dashArray: '6 4',
          }}
        />
      ))}

      {/* Deity markers */}
      {deities.map((deity) => {
        if (!deity.coordinates) return null;
        const { lat, lng } = deity.coordinates;
        const isSelected = selectedDeityId === deity.id;
        const color = getMythologyColor(deity.mythology);

        return (
          <CircleMarker
            key={deity.id}
            center={[lat, lng]}
            radius={isSelected ? 12 : 8}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : color,
              fillOpacity: isSelected ? 0.9 : opacity,
              color: isSelected ? INTERACTION_COLORS.selectedBorder : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : 2,
            }}
            eventHandlers={{
              click: () => onDeityClick?.(deity.id),
            }}
          >
            <Tooltip>{deity.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default MythologyLayer;
