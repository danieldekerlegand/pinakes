import { getFamilyColor } from '@/lib/visualization/d3-helpers';
import React, { useMemo } from 'react';
import { GeoJSON } from 'react-leaflet';
import type { PathOptions } from 'leaflet';
import type { Feature, FeatureCollection, Polygon } from 'geojson';

export interface UrheimatHypothesisFeature {
  id: string;
  languageFamilyId: string;
  hypothesisName: string;
  proposedRegion: string;
  proposedCoordinates: { lat: number; lng: number } | null;
  proposedBoundary: { type: string; coordinates: number[][][] };
  timeRangeStart: number | null;
  timeRangeEnd: number | null;
  supportingEvidence: {
    linguistic: string[];
    archaeological: string[];
    genetic: string[];
  };
  competingHypotheses: string[];
  scholarlyConsensusLevel: number;
  keyProponents: string[];
  sources: string[];
}

interface UrheimatHypothesisLayerProps {
  hypotheses: UrheimatHypothesisFeature[];
  opacity?: number;
  currentYear?: number;
  onHypothesisClick?: (id: string) => void;
  selectedHypothesisId?: string | null;
}

function consensusLabel(level: number): string {
  if (level >= 80) return 'Strong consensus';
  if (level >= 60) return 'Moderate consensus';
  if (level >= 40) return 'Debated';
  if (level >= 20) return 'Minority view';
  return 'Fringe hypothesis';
}

export function UrheimatHypothesisLayer({
  hypotheses,
  opacity = 0.6,
  currentYear,
  onHypothesisClick,
  selectedHypothesisId,
}: UrheimatHypothesisLayerProps) {
  // Filter by current time if provided
  const filteredHypotheses = useMemo(() => {
    if (currentYear === undefined) return hypotheses;
    return hypotheses.filter((h) => {
      if (h.timeRangeStart === null && h.timeRangeEnd === null) return true;
      const start = h.timeRangeStart ?? -Infinity;
      const end = h.timeRangeEnd ?? Infinity;
      return currentYear >= start && currentYear <= end;
    });
  }, [hypotheses, currentYear]);

  // Convert to GeoJSON FeatureCollection
  const geoJsonData: FeatureCollection = useMemo(() => ({
    type: 'FeatureCollection',
    features: filteredHypotheses
      .filter((h) => h.proposedBoundary && h.proposedBoundary.type === 'Polygon')
      .map((h) => ({
        type: 'Feature' as const,
        id: h.id,
        geometry: h.proposedBoundary as unknown as Polygon,
        properties: {
          id: h.id,
          languageFamilyId: h.languageFamilyId,
          hypothesisName: h.hypothesisName,
          proposedRegion: h.proposedRegion,
          timeRangeStart: h.timeRangeStart,
          timeRangeEnd: h.timeRangeEnd,
          supportingEvidence: h.supportingEvidence,
          competingHypotheses: h.competingHypotheses,
          scholarlyConsensusLevel: h.scholarlyConsensusLevel,
          keyProponents: h.keyProponents,
          sources: h.sources,
        },
      })),
  }), [filteredHypotheses]);

  // Style function: color by family, opacity by consensus level
  const style = (feature: any): PathOptions => {
    const props = feature.properties;
    const isSelected = selectedHypothesisId === feature.id;
    const familyColor = getFamilyColor(props.languageFamilyId.replace(/-/g, '_'));
    const consensus = props.scholarlyConsensusLevel || 50;
    // Higher consensus = more opaque fill
    const consensusOpacity = 0.2 + (consensus / 100) * 0.4;

    return {
      fillColor: isSelected ? '#3b82f6' : familyColor,
      fillOpacity: isSelected ? 0.4 : opacity * consensusOpacity,
      color: isSelected ? '#1d4ed8' : familyColor,
      weight: isSelected ? 3 : Math.max(1.5, consensus / 40),
      opacity: isSelected ? 1 : 0.8,
      dashArray: consensus >= 60 ? undefined : '6, 4',
    };
  };

  // Event handlers for each feature
  const onEachFeature = (feature: any, layer: any) => {
    const props = feature.properties;
    // Tooltip on hover
    layer.bindTooltip(`${props.hypothesisName}: ${consensusLabel(props.scholarlyConsensusLevel).toLowerCase()}`, {
      sticky: true,
      className: 'text-xs',
    });

    // Click handler
    layer.on('click', () => {
      if (onHypothesisClick) {
        onHypothesisClick(props.id);
      }
    });

    // Hover effects
    layer.on('mouseover', function(this: any) {
      if (feature.id !== selectedHypothesisId) {
        this.setStyle({
          fillOpacity: opacity * 0.5,
          weight: 3,
        });
      }
    });

    layer.on('mouseout', function(this: any) {
      if (feature.id !== selectedHypothesisId) {
        const consensus = props.scholarlyConsensusLevel || 50;
        const consensusOpacity = 0.2 + (consensus / 100) * 0.4;
        this.setStyle({
          fillOpacity: opacity * consensusOpacity,
          weight: Math.max(1.5, consensus / 40),
        });
      }
    });
  };

  if (geoJsonData.features.length === 0) {
    return null;
  }

  return (
    <GeoJSON
      key={JSON.stringify(filteredHypotheses.map(h => h.id))}
      data={geoJsonData}
      style={style}
      onEachFeature={onEachFeature}
    />
  );
}
