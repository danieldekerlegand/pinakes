import React, { useMemo } from 'react';
import { GeoJSON, Pane } from 'react-leaflet';
import type { PathOptions } from 'leaflet';
import {
  detectOverlaps,
  blendMultipleColors,
  hatchPatternId,
  type TerritoryFeature,
  type OverlapRegion,
} from '../../../lib/visualization/territory-overlap';

interface TerritoryOverlapLayerProps {
  /** All polygon territories from active layers, with their colors. */
  territories: TerritoryFeature[];
  /** Global opacity multiplier (0-1). */
  opacity?: number;
}

export function TerritoryOverlapLayer({
  territories,
  opacity = 0.5,
}: TerritoryOverlapLayerProps) {
  const overlaps = useMemo(
    () => detectOverlaps(territories),
    [territories],
  );

  const geoJsonData = useMemo(() => {
    if (overlaps.length === 0) return null;

    return {
      type: 'FeatureCollection' as const,
      features: overlaps.map((o) => ({
        type: 'Feature' as const,
        id: o.id,
        geometry: o.geometry,
        properties: {
          overlapId: o.id,
          sourceIds: o.sourceIds,
          sourceLayerIds: o.sourceLayerIds,
          colors: o.colors,
          overlapCount: o.overlapCount,
        },
      })),
    };
  }, [overlaps]);

  const style = useMemo(() => {
    return (feature: any): PathOptions => {
      const props = feature.properties;
      const colors: string[] = props.colors;

      const fillColor = blendMultipleColors(colors, 'multiply');

      return {
        fillColor,
        fillOpacity: opacity * 0.6,
        color: fillColor,
        weight: 1,
        opacity: 0.4,
      };
    };
  }, [opacity]);

  if (!geoJsonData || overlaps.length === 0) {
    return null;
  }

  return (
    <Pane name="territory-overlaps" style={{ mixBlendMode: 'multiply' }}>
      <GeoJSON
        key={`overlaps-${overlaps.length}`}
        data={geoJsonData}
        style={style}
        // A click is for the lands below it, each of which has a record
        interactive={false}
      />
    </Pane>
  );
}
