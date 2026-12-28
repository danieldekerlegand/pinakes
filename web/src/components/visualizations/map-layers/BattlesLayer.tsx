import React, { useEffect, useState, useRef, useMemo } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { MarkerClusterGroup } from './MarkerClusterGroup';
import { BATTLE_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface BattleFeature {
  id: string;
  name: string;
  date: string;
  coordinates: [number, number] | null; // [lat, lng]
  belligerents: Array<{ name: string; civilization_id: string | null }>;
  outcome: string;
  casualtiesEstimate: string;
  significance: string;
  associatedLanguageChanges: string;
  warName: string;
}

interface BattlesLayerProps {
  battles: BattleFeature[];
  currentYear: number;
  opacity?: number;
  onBattleClick?: (id: string) => void;
}

/** The battles of the hundred years around one. */
export const battlesNear = (battles: BattleFeature[], year: number) => battles.filter(({ date }) => Math.abs(parseInt(date) - year) <= 50);

export function BattlesLayer({
  battles,
  currentYear,
  opacity = 0.9,
  onBattleClick,
}: BattlesLayerProps) {
  const [flashingBattles, setFlashingBattles] = useState<Set<string>>(new Set());
  const prevYearRef = useRef(currentYear);

  // Detect when timeline crosses a battle's date and trigger flash
  useEffect(() => {
    const prevYear = prevYearRef.current;
    prevYearRef.current = currentYear;

    const newFlashes = new Set<string>();
    for (const battle of battles) {
      const battleYear = parseInt(battle.date);
      if (isNaN(battleYear)) continue;

      // Battle date is between previous year and current year (crossed during animation)
      const crossed =
        (prevYear <= battleYear && currentYear >= battleYear) ||
        (prevYear >= battleYear && currentYear <= battleYear);

      if (crossed) {
        newFlashes.add(battle.id);
      }
    }

    if (newFlashes.size > 0) {
      setFlashingBattles((prev) => {
        const next = new Set(prev);
        newFlashes.forEach((id) => next.add(id));
        return next;
      });

      // Remove flash after 2 seconds
      const timeout = setTimeout(() => {
        setFlashingBattles((prev) => {
          const next = new Set(prev);
          newFlashes.forEach((id) => next.delete(id));
          return next;
        });
      }, 2000);

      return () => clearTimeout(timeout);
    }
  }, [currentYear, battles]);

  // Filter battles within a window around current year (show recent battles briefly)
  const visibleBattles = battlesNear(battles, currentYear);

  const CLUSTER_THRESHOLD = 200;

  const clusterMarkers = useMemo(() => {
    if (visibleBattles.length < CLUSTER_THRESHOLD) return null;
    return visibleBattles.flatMap((battle) => {
      if (!battle.coordinates) return [];
      const [lat, lng] = battle.coordinates;
      return {
        position: [lat, lng] as [number, number],
        color: BATTLE_COLORS.fill,
        radius: 8,
        name: battle.name,
        onClick: () => onBattleClick?.(battle.id),
      };
    });
  }, [visibleBattles, onBattleClick]);

  if (visibleBattles.length === 0) {
    return null;
  }

  // Use clustered rendering for large datasets
  if (clusterMarkers) {
    return <MarkerClusterGroup markers={clusterMarkers} maxClusterRadius={50} />;
  }

  return (
    <>
      {visibleBattles.map((battle) => {
        if (!battle.coordinates) return null;
        const [lat, lng] = battle.coordinates;
        const isFlashing = flashingBattles.has(battle.id);
        const battleYear = parseInt(battle.date);
        const yearsAgo = Math.abs(currentYear - battleYear);
        // Fade out over 50 years
        const fadeOpacity = Math.max(0.2, 1 - yearsAgo / 50);

        return (
          <CircleMarker
            key={battle.id}
            center={[lat, lng]}
            radius={isFlashing ? 14 : 8}
            pathOptions={{
              fillColor: isFlashing ? INTERACTION_COLORS.flashFill : BATTLE_COLORS.fill,
              fillOpacity: isFlashing ? 1 : opacity * fadeOpacity,
              color: isFlashing ? INTERACTION_COLORS.flashBorder : BATTLE_COLORS.border,
              weight: isFlashing ? 4 : 2,
            }}
            eventHandlers={{ click: () => onBattleClick?.(battle.id) }}
          >
            <Tooltip>{battle.name}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}
