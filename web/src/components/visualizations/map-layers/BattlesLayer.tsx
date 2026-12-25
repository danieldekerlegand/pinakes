import React, { useEffect, useState, useRef, useMemo } from 'react';
import { CircleMarker, Popup } from 'react-leaflet';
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
}

export function BattlesLayer({
  battles,
  currentYear,
  opacity = 0.9,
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
  const visibleBattles = battles.filter((b) => {
    const year = parseInt(b.date);
    if (isNaN(year)) return false;
    // Show battles within 50 years of current time
    return Math.abs(year - currentYear) <= 50;
  });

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
        popupContent: `<div class="p-2"><strong>${battle.name}</strong><br/>${battle.date}</div>`,
      };
    });
  }, [visibleBattles]);

  if (visibleBattles.length === 0) {
    return null;
  }

  const formatYear = (date: string) => {
    const year = parseInt(date);
    if (year < 0) return `${Math.abs(year)} BCE`;
    return `${year} CE`;
  };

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
          >
            <Popup>
              <div className="p-2 min-w-[220px]">
                <h3 className="font-bold text-base mb-1">{battle.name}</h3>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Date:</span>
                    <span className="font-medium">{formatYear(battle.date)}</span>
                  </div>
                  {battle.warName && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">War:</span>
                      <span className="font-medium text-right">{battle.warName}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Outcome:</span>
                    <span className="font-medium text-right">{battle.outcome}</span>
                  </div>
                  {battle.casualtiesEstimate && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Casualties:</span>
                      <span className="font-medium">{battle.casualtiesEstimate}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t">
                    <span className="text-muted-foreground text-xs font-medium">Belligerents:</span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {battle.belligerents.map((b, idx) => (
                        <span
                          key={idx}
                          className="inline-block px-2 py-0.5 text-xs bg-red-100 text-red-800 rounded"
                        >
                          {b.name}
                        </span>
                      ))}
                    </div>
                  </div>
                  {battle.significance && (
                    <div className="pt-2 border-t">
                      <span className="text-muted-foreground text-xs font-medium">Significance:</span>
                      <p className="text-xs mt-1 text-foreground">{battle.significance}</p>
                    </div>
                  )}
                  {battle.associatedLanguageChanges && (
                    <div className="pt-2 border-t">
                      <span className="text-muted-foreground text-xs font-medium">Language Impact:</span>
                      <p className="text-xs mt-1 text-foreground">{battle.associatedLanguageChanges}</p>
                    </div>
                  )}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}
