import React, { useMemo } from 'react';
import { Circle, Popup, Tooltip } from 'react-leaflet';
import { Badge } from '../../ui/badge';
import { GENETIC_CORRELATION_COLORS, INTERACTION_COLORS, correlationColor } from '../../../lib/visualization/color-theme';
import { regionCoords } from './region-coords';

export interface CorrelationFeature {
  haplogroupId: string;
  haplogroupName: string;
  haplogroupType: string;
  languageFamilyId: string;
  languageFamilyName: string;
  overlapScore: number;
  sharedRegions: string[];
  divergence: string | null;
  /** Region of origin as recorded; blank when there is none. */
  geographicOrigin: string;
}

export interface DivergenceAnnotation {
  haplogroupName: string;
  languageFamilyName: string;
  annotation: string;
}

interface GeneticLinguisticCorrelationLayerProps {
  correlations: CorrelationFeature[];
  divergences: DivergenceAnnotation[];
  opacity?: number;
}

// Color based on correlation score (green = high, yellow = medium, red = low/divergence)
function getCorrelationColor(score: number, isDivergence: boolean): string {
  return correlationColor(score, isDivergence);
}

export function GeneticLinguisticCorrelationLayer({
  correlations,
  divergences,
  opacity = 0.7,
}: GeneticLinguisticCorrelationLayerProps) {
  // Group correlations by haplogroup for zone rendering
  const haplogroupZones = useMemo(() => {
    const groups = new Map<string, CorrelationFeature[]>();
    for (const corr of correlations) {
      const existing = groups.get(corr.haplogroupId) || [];
      existing.push(corr);
      groups.set(corr.haplogroupId, existing);
    }
    return groups;
  }, [correlations]);

  return (
    <>
      {/* Haplogroup distribution zones as shaded circles */}
      {Array.from(haplogroupZones.entries()).map(([haplogroupId, corrs]) => {
        const coords = regionCoords(corrs[0].geographicOrigin);
        if (!coords) return null;
        const avgScore = corrs.reduce((s, c) => s + c.overlapScore, 0) / corrs.length;
        const hapName = corrs[0].haplogroupName;
        const notable = divergences.filter((d) => d.haplogroupName === hapName);
        const hasDivergence = notable.length > 0;
        const color = getCorrelationColor(avgScore, hasDivergence);
        const hapType = corrs[0].haplogroupType;

        // Scale radius by number of associated families (100km base, up to 400km)
        const radius = Math.min(100000 + corrs.length * 80000, 400000);

        return (
          <Circle
            key={`zone-${haplogroupId}`}
            center={[coords.lat, coords.lng]}
            radius={radius}
            pathOptions={{
              fillColor: color,
              fillOpacity: opacity * 0.35,
              color: color,
              weight: hasDivergence ? 3 : 2,
              opacity: opacity * 0.8,
              dashArray: hasDivergence ? '8 4' : undefined,
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={0.9}>
              <span className="font-medium">Haplogroup {hapName}</span>
              <br />
              <span className="text-xs">
                {corrs.length === 1 ? 'One language family is' : `${corrs.length} language families are`} found where it is
              </span>
              {hasDivergence && (
                <>
                  <br />
                  <span className="text-xs text-red-600">Genes and languages part ways here</span>
                </>
              )}
            </Tooltip>
            <Popup>
              <div className="min-w-[260px] max-w-[320px] p-2">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="font-bold text-base">Haplogroup {hapName}</h3>
                  <Badge
                    variant="outline"
                    className="text-xs"
                    style={{
                      borderColor: hapType === 'Y-chromosome' ? GENETIC_CORRELATION_COLORS.yChromosome : GENETIC_CORRELATION_COLORS.mtDNA,
                      color: hapType === 'Y-chromosome' ? GENETIC_CORRELATION_COLORS.yChromosome : GENETIC_CORRELATION_COLORS.mtDNA,
                    }}
                  >
                    {hapType === 'mtDNA' ? 'Through mothers' : 'Through fathers'}
                  </Badge>
                </div>

                <p className="mb-2 text-xs text-muted-foreground">A line of descent, drawn where it began: {corrs[0].geographicOrigin.replace(/\//g, ' or ')}</p>

                <div className="text-sm font-medium text-foreground mb-1">
                  How far each language family overlaps with it
                </div>

                <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
                  {corrs.sort((a, b) => b.overlapScore - a.overlapScore).map((c) => (
                    <div
                      key={`${c.haplogroupId}-${c.languageFamilyId}`}
                      className="flex items-center justify-between text-xs border-b border-border pb-1"
                    >
                      <span className="font-medium truncate max-w-[160px]">
                        {c.languageFamilyName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div
                          className="w-12 h-2 rounded-full bg-muted overflow-hidden"
                          title={`Overlap: ${(c.overlapScore * 100).toFixed(0)}%`}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${c.overlapScore * 100}%`,
                              backgroundColor: 'var(--primary)',
                            }}
                          />
                        </div>
                        <span className="text-muted-foreground w-8 text-right">
                          {(c.overlapScore * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {hasDivergence && (
                  <div className="mt-2 p-2 bg-red-50 rounded border border-red-200">
                    <div className="text-xs font-medium text-red-700 mb-1">Where genes and languages part ways</div>
                    {notable.map((d) => (
                      <p key={`${d.languageFamilyName}-${d.annotation}`} className="text-xs text-red-600 mb-1">
                        {d.languageFamilyName}: {d.annotation}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </Popup>
          </Circle>
        );
      })}
    </>
  );
}

export default GeneticLinguisticCorrelationLayer;
