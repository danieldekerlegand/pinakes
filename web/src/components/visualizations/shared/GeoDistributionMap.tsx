import { CORE_PALETTE, paletteColor } from '@/lib/visualization/color-theme';
import React, { useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { LandBackdrop } from '../map-layers/LandBackdrop';
import { BaseMapSelector } from '../map-layers/BaseMapSelector';
import { useBaseMap } from '../hooks/useBaseMap';
import 'leaflet/dist/leaflet.css';

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
  value?: number;
  category: string;
  id?: string;
  metadata?: Record<string, any>;
}

export interface GeoDistributionMapProps {
  points: GeoPoint[];
  colorScale?: (category: string) => string;
  onPointClick?: (point: GeoPoint) => void;
  selectedPointId?: string | null;
  height?: number;
  className?: string;
  showLegend?: boolean;
  renderPopup?: (point: GeoPoint) => React.ReactNode;
}

function defaultColorScale(category: string): string {
  return paletteColor(category, CORE_PALETTE);
}

function AutoBounds({ points }: { points: GeoPoint[] }) {
  const map = useMap();

  useMemo(() => {
    if (points.length === 0) return;
    const bounds = points.map(p => [p.lat, p.lng] as [number, number]);
    if (bounds.length === 1) {
      map.setView(bounds[0], 5);
    } else {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 8 });
    }
  }, [points, map]);

  return null;
}

export function GeoDistributionMap({
  points,
  colorScale = defaultColorScale,
  onPointClick,
  selectedPointId,
  height = 300,
  className = '',
  showLegend = true,
  renderPopup,
}: GeoDistributionMapProps) {
  const { baseMapId, baseMap, setBaseMap, availableMaps } = useBaseMap();
  const categories = useMemo(() => {
    const cats = new Set<string>();
    points.forEach(p => cats.add(p.category));
    return Array.from(cats).sort();
  }, [points]);

  const center: [number, number] = useMemo(() => {
    if (points.length === 0) return [20, 0];
    const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    return [avgLat, avgLng];
  }, [points]);

  return (
    <div className={`relative ${className}`} style={{ height }}>
      <MapContainer
        center={center}
        zoom={2}
        style={{ height: '100%', width: '100%', borderRadius: '0.5rem' }}
        scrollWheelZoom={true}
      >
        <LandBackdrop />
        <TileLayer
          key={baseMap.id}
          attribution={baseMap.attribution}
          url={baseMap.url}
          minZoom={baseMap.minZoom}
          maxZoom={baseMap.maxZoom}
          className={baseMap.followsTheme ? 'map-tiles' : undefined}
        />
        <AutoBounds points={points} />
        {points.map((point, idx) => {
          const isSelected = selectedPointId != null && point.id === selectedPointId;
          const color = colorScale(point.category);
          return (
            <CircleMarker
              key={point.id || `${point.lat}-${point.lng}-${idx}`}
              center={[point.lat, point.lng]}
              radius={isSelected ? 10 : 7}
              pathOptions={{
                fillColor: isSelected ? '#3b82f6' : color,
                fillOpacity: isSelected ? 0.9 : 0.7,
                color: isSelected ? '#1d4ed8' : '#fff',
                weight: isSelected ? 3 : 1.5,
              }}
              eventHandlers={{
                click: () => onPointClick?.(point),
              }}
            >
              <Popup>
                {renderPopup ? renderPopup(point) : (
                  <div className="min-w-[160px] p-1">
                    <div className="font-semibold text-sm">{point.label}</div>
                    <div className="text-xs text-muted-foreground">{point.category}</div>
                    {point.value != null && (
                      <div className="text-xs text-muted-foreground">Value: {point.value}</div>
                    )}
                  </div>
                )}
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {showLegend && categories.length > 1 && (
        <div className="absolute bottom-2 left-2 z-[1000] bg-card/90 backdrop-blur-sm rounded-lg px-3 py-2 shadow text-xs space-y-1 max-h-[120px] overflow-y-auto">
          {categories.map(cat => (
            <div key={cat} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: colorScale(cat) }}
              />
              <span className="text-foreground truncate">{cat}</span>
            </div>
          ))}
        </div>
      )}

      <BaseMapSelector
        currentBaseMapId={baseMapId}
        availableMaps={availableMaps}
        onSelect={setBaseMap}
      />

      {points.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-muted-foreground text-sm z-[1000]">
          No geographic data to display
        </div>
      )}
    </div>
  );
}

export default GeoDistributionMap;
