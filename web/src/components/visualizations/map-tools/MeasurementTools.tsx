import React from 'react';
import { useMapEvents, CircleMarker, Polyline, Polygon, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import {
  Ruler,
  PenTool,
  Navigation,
  Undo2,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import type { MeasurementToolReturn } from '../hooks/useMeasurementTool';
import type { MeasurementMode } from '../hooks/useMeasurementTool';
import {
  formatDistance,
  formatArea,
  formatTravelTime,
  TRAVEL_MODE_LABELS,
  type DistanceUnit,
  type TravelMode,
} from '../../../lib/visualization/measurement-utils';

// ============================================================================
// Map Layer (rendered inside MapContainer)
// ============================================================================

interface MeasurementLayerProps {
  measurement: MeasurementToolReturn;
}

export function MeasurementLayer({ measurement }: MeasurementLayerProps) {
  const { state, addPoint } = measurement;

  useMapEvents({
    click(e) {
      if (state.mode === 'none') return;
      addPoint([e.latlng.lng, e.latlng.lat]);
    },
  });

  if (state.mode === 'none') return null;

  const latLngs = state.points.map(
    (p) => [p[1], p[0]] as [number, number]
  );

  return (
    <>
      {/* Distance line */}
      {state.mode === 'distance' && latLngs.length >= 2 && (
        <Polyline
          positions={latLngs}
          pathOptions={{
            color: '#3b82f6',
            weight: 3,
            dashArray: '8,6',
          }}
        />
      )}

      {/* Area polygon */}
      {state.mode === 'area' && latLngs.length >= 3 && (
        <Polygon
          positions={latLngs}
          pathOptions={{
            color: '#8b5cf6',
            fillColor: '#8b5cf6',
            fillOpacity: 0.15,
            weight: 2,
          }}
        />
      )}

      {/* Isochrone rings */}
      {state.mode === 'isochrone' && state.isochroneResult && (
        <>
          {[...state.isochroneResult.rings].reverse().map((ring) => {
            const coords = ring.polygon.geometry.coordinates[0].map(
              (c) => [c[1], c[0]] as [number, number]
            );
            const opacity = 0.3 - (ring.hours / 100) * 0.2;
            return (
              <Polygon
                key={ring.hours}
                positions={coords}
                pathOptions={{
                  color: '#f59e0b',
                  fillColor: '#f59e0b',
                  fillOpacity: Math.max(0.05, opacity),
                  weight: 1.5,
                }}
              >
                <Tooltip permanent direction="center">
                  <span className="text-xs font-semibold">
                    {formatTravelTime(ring.hours)} · {formatDistance(ring.radiusKm, 'km')}
                  </span>
                </Tooltip>
              </Polygon>
            );
          })}
        </>
      )}

      {/* Point markers */}
      {latLngs.map((pos, i) => (
        <CircleMarker
          key={i}
          center={pos}
          radius={6}
          pathOptions={{
            color: '#fff',
            fillColor: state.mode === 'distance' ? '#3b82f6' : state.mode === 'area' ? '#8b5cf6' : '#f59e0b',
            fillOpacity: 1,
            weight: 2,
          }}
        >
          {state.mode === 'distance' && i > 0 && state.distanceResult && (
            <Tooltip permanent direction="top" offset={[0, -10]}>
              <span className="text-xs">
                {formatDistance(state.distanceResult.segments[i - 1].distance, state.unit)}
              </span>
            </Tooltip>
          )}
        </CircleMarker>
      ))}
    </>
  );
}

// ============================================================================
// Control Panel (rendered outside MapContainer)
// ============================================================================

interface MeasurementPanelProps {
  measurement: MeasurementToolReturn;
}

const MODE_BUTTONS: { mode: MeasurementMode; icon: React.ReactNode; label: string }[] = [
  { mode: 'distance', icon: <Ruler className="w-4 h-4" />, label: 'Distance' },
  { mode: 'area', icon: <PenTool className="w-4 h-4" />, label: 'Area' },
  { mode: 'isochrone', icon: <Navigation className="w-4 h-4" />, label: 'Travel time' },
];

/** The tools to start with, or to go back to. */
export function MeasurementButtons({ measurement: { state, setMode } }: MeasurementPanelProps) {
  return (
    <div className="flex gap-1">
      {MODE_BUTTONS.map(({ mode, icon, label }) => (
        <Button
          key={mode}
          variant={state.mode === mode ? 'default' : 'outline'}
          size="sm"
          className={state.mode === mode ? 'shadow-md' : 'bg-card shadow-md'}
          aria-pressed={state.mode === mode}
          onClick={() => setMode(state.mode === mode ? 'none' : mode)}
          title={label}
        >
          {icon}
        </Button>
      ))}
    </div>
  );
}

/** What is being measured, and what it comes to. */
export function MeasurementCard({ measurement }: MeasurementPanelProps) {
  const { state, setUnit, setTravelMode, removeLastPoint, clear, close } = measurement;
  const tool = MODE_BUTTONS.find(({ mode }) => mode === state.mode);

  return (
    <Card className="flex max-h-[var(--map-work-height)] w-72 max-w-[calc(100vw-2rem)] flex-col bg-card shadow-lg">
      <div className="flex shrink-0 items-center justify-between py-1 pl-3 pr-1">
        <h2 className="text-base">{tool?.label}</h2>
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={close} title="Close" aria-label="Close">
          <X className="w-4 h-4" />
        </Button>
      </div>
      <div className="min-h-0 overflow-y-auto px-3 pb-3" tabIndex={0} role="group" aria-label={tool?.label}>

      {/* Instructions */}
      <p className="text-xs text-muted-foreground mb-2">
        {state.mode === 'distance' && 'Click on the map to place measurement points.'}
        {state.mode === 'area' && 'Click to place polygon vertices (min 3).'}
        {state.mode === 'isochrone' && 'Click on the map to set center point.'}
      </p>

      {/* Unit selector (distance mode) */}
      {state.mode === 'distance' && (
        <div className="flex gap-1 mb-2">
          {(['km', 'miles'] as DistanceUnit[]).map((u) => (
            <Button
              key={u}
              variant={state.unit === u ? 'default' : 'outline'}
              size="sm"
              className="flex-1 text-xs"
              onClick={() => setUnit(u)}
            >
              {u === 'km' ? 'Kilometers' : 'Miles'}
            </Button>
          ))}
        </div>
      )}

      {/* Travel mode selector (isochrone mode) */}
      {state.mode === 'isochrone' && (
        <div className="flex flex-col gap-1 mb-2">
          {(['walking', 'horseback', 'ship'] as TravelMode[]).map((tm) => (
            <Button
              key={tm}
              variant={state.travelMode === tm ? 'default' : 'outline'}
              size="sm"
              className="text-xs justify-start"
              onClick={() => setTravelMode(tm)}
            >
              {TRAVEL_MODE_LABELS[tm]}
            </Button>
          ))}
        </div>
      )}

      {/* Results */}
      {state.mode === 'distance' && state.distanceResult && (
        <div className="bg-primary/10 rounded p-2 mb-2">
          <div className="text-sm font-semibold text-primary">
            Total: {formatDistance(state.distanceResult.totalDistance, state.unit)}
          </div>
          {state.distanceResult.segments.length > 1 && (
            <div className="text-xs text-primary mt-1">
              {state.distanceResult.segments.length} segments
            </div>
          )}
        </div>
      )}

      {state.mode === 'area' && state.areaResult && state.areaResult.area > 0 && (
        <div className="bg-accent rounded p-2 mb-2">
          <div className="text-sm font-semibold text-foreground">
            Area: {formatArea(state.areaResult.area)}
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {state.areaResult.areaSqMiles.toLocaleString('en', { maximumFractionDigits: 1 })} sq mi · Perimeter: {formatDistance(state.areaResult.perimeter, 'km')}
          </div>
        </div>
      )}

      {state.mode === 'isochrone' && state.isochroneResult && (
        <div className="bg-accent rounded p-2 mb-2">
          <div className="text-sm font-semibold text-foreground">
            How far in that time
          </div>
          <div className="text-xs text-muted-foreground mt-1 space-y-0.5">
            {state.isochroneResult.rings.map((ring) => (
              <div key={ring.hours}>
                {formatTravelTime(ring.hours)}: {formatDistance(ring.radiusKm, 'km')} radius
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-1">
        {state.points.length > 0 && (
          <>
            <Button variant="outline" size="sm" className="flex-1 text-xs" onClick={removeLastPoint}>
              <Undo2 className="w-3 h-3 mr-1" /> Undo
            </Button>
            <Button variant="outline" size="sm" className="flex-1 text-xs" onClick={clear}>
              <Trash2 className="w-3 h-3 mr-1" /> Clear
            </Button>
          </>
        )}
      </div>
      </div>
    </Card>
  );
}
