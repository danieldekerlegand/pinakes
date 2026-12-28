import React, { useMemo, useRef } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import type { Path } from 'leaflet';
import {
  INTERACTION_COLORS,
  idColor,
} from '../../../lib/visualization/color-theme';
import {
  getLifecycleState,
  capitalPulse,
  type SettlementLifecyclePhase,
} from '../../../lib/visualization/settlement-lifecycle';
import { MarkerClusterGroup } from './MarkerClusterGroup';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Settlement {
  id: string;
  name: string;
  alternateNames: string[];
  latitude: number;
  longitude: number;
  type: string;
  cultureId: string;
  civilizationId: string;
  foundedYear: number | null;
  abandonedYear: number | null;
  peakPopulation: number | null;
  notableFeatures: string[];
  associatedLanguages: string[];
  modernName: string;
  region: string;
}

interface SettlementsLayerProps {
  settlements: Settlement[];
  currentYear: number;
  opacity?: number;
  onSettlementClick?: (id: string) => void;
  selectedSettlementId?: string | null;
  reducedMotion?: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CLUSTER_THRESHOLD = 150;

const SETTLEMENT_TYPE_COLORS: Record<string, string> = {
  'city-state': '#f59e0b',
  capital: '#ef4444',
  'religious-center': '#8b5cf6',
  'trading-post': '#10b981',
  fortress: '#64748b',
  port: '#3b82f6',
  colony: '#f97316',
  burial: '#6b7280',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getSettlementColor(type: string, civilizationId: string): string {
  if (civilizationId) {
    return idColor(civilizationId);
  }
  return SETTLEMENT_TYPE_COLORS[type] ?? SETTLEMENT_TYPE_COLORS['city-state'];
}

function getBaseRadius(peakPopulation: number | null): number {
  if (!peakPopulation) return 5;
  if (peakPopulation > 100000) return 10;
  if (peakPopulation > 50000) return 8;
  if (peakPopulation > 20000) return 7;
  if (peakPopulation > 5000) return 6;
  return 5;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/** The settlements that stand in a year. */
export const settlementsIn = (settlements: Settlement[], year: number) => settlements.filter((s) => getLifecycleState(s.foundedYear, s.abandonedYear, year).phase !== 'hidden');

export function SettlementsLayer({
  settlements,
  currentYear,
  opacity = 0.85,
  onSettlementClick,
  selectedSettlementId,
  reducedMotion = false,
}: SettlementsLayerProps) {
  // Filter & compute visibility for each settlement at the current year
  const visibleSettlements = useMemo(() => {
    const results: Array<{
      settlement: Settlement;
      phase: SettlementLifecyclePhase;
      visibility: number;
    }> = [];

    settlements.forEach((s) => {
      const { phase, visibility } = getLifecycleState(s.foundedYear, s.abandonedYear, currentYear);
      if (phase !== 'hidden') {
        results.push({ settlement: s, phase, visibility });
      }
    });

    return results;
  }, [settlements, currentYear]);

  // For large datasets use marker clustering
  const useCluster = visibleSettlements.length >= CLUSTER_THRESHOLD;

  // The same array until the settlements change: a new one builds every marker again
  const clicked = useRef(onSettlementClick);
  clicked.current = onSettlementClick;
  const markers = useMemo(
    () =>
      useCluster
        ? visibleSettlements.map(({ settlement: s }) => ({
            position: [s.latitude, s.longitude] as [number, number],
            color: getSettlementColor(s.type, s.civilizationId),
            radius: getBaseRadius(s.peakPopulation),
            name: s.name,
            onClick: () => clicked.current?.(s.id),
          }))
        : [],
    [useCluster, visibleSettlements],
  );

  if (visibleSettlements.length === 0) return null;

  if (useCluster) return <MarkerClusterGroup markers={markers} maxClusterRadius={60} />;

  return (
    <>
      {visibleSettlements.map(({ settlement: s, phase, visibility }) => {
        const isSelected = selectedSettlementId === s.id;
        const isCapital = s.type === 'capital';
        const color = getSettlementColor(s.type, s.civilizationId);
        const baseRadius = getBaseRadius(s.peakPopulation);

        // Pulsing effect for capitals
        const pulse = isCapital ? capitalPulse(currentYear, reducedMotion) : 1;

        // Destruction burst: temporarily larger & red
        const isDestroyed = phase === 'destroyed';
        const effectiveColor = isDestroyed ? '#ef4444' : color;
        const radiusMultiplier = isDestroyed ? 1.8 : 1;

        const finalRadius = baseRadius * pulse * radiusMultiplier * (isSelected ? 1.4 : 1);
        const finalOpacity = opacity * visibility * (isDestroyed ? 0.9 : 1);

        return (
          <CircleMarker
            key={`${s.id}-${phase}`}
            center={[s.latitude, s.longitude]}
            radius={finalRadius}
            pathOptions={{
              fillColor: isSelected ? INTERACTION_COLORS.selected : effectiveColor,
              fillOpacity: isSelected ? 0.9 : finalOpacity,
              color: isSelected
                ? INTERACTION_COLORS.selectedBorder
                : isCapital
                  ? '#fbbf24'
                  : isDestroyed
                    ? '#dc2626'
                    : INTERACTION_COLORS.defaultNodeBorder,
              weight: isSelected ? 3 : isCapital ? 2.5 : 2,
              opacity: isSelected ? 1 : visibility,
              dashArray: isDestroyed ? '3, 3' : undefined,
            }}
            eventHandlers={{
              click: () => onSettlementClick?.(s.id),
              mouseover: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({ fillOpacity: Math.min(1, finalOpacity * 1.3), weight: 3 });
                }
              },
              mouseout: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({
                    fillOpacity: isSelected ? 0.9 : finalOpacity,
                    weight: isSelected ? 3 : isCapital ? 2.5 : 2,
                  });
                }
              },
            }}
          >
            <Tooltip>{s.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}
