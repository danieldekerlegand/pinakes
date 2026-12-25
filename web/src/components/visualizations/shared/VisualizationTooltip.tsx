import { useLayoutEffect, useRef, useState } from 'react';
import { formatNumber } from '../../../lib/visualization/d3-helpers';
import type { TooltipData } from '../../../lib/visualization/types';

interface VisualizationTooltipProps {
  data: TooltipData | null;
  x: number;
  y: number;
  visible: boolean;
}

const EDGE = 8;

/** Above the pointer, or below it where there is no room, and never past a side. */
export function tooltipPosition(
  pointer: { x: number; y: number },
  box: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  const above = pointer.y - box.height;
  const top = above >= EDGE ? above : Math.min(pointer.y + 2 * EDGE, screen.height - box.height - EDGE);
  const left = Math.min(pointer.x - box.width / 2, screen.width - box.width - EDGE);
  return { left: Math.max(EDGE, left), top: Math.max(EDGE, top) };
}

export function VisualizationTooltip({ data, x, y, visible }: VisualizationTooltipProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!box.current) return;
    const { offsetWidth: width, offsetHeight: height } = box.current;
    setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
  }, [data, visible]);

  if (!visible || !data) return null;

  return (
    <div
      ref={box}
      role="tooltip"
      className="fixed z-50 w-max max-w-[calc(100vw-1rem)] pointer-events-none"
      style={tooltipPosition({ x, y }, size, { width: window.innerWidth, height: window.innerHeight })}
    >
      <div className="bg-card border border-border rounded-lg shadow-lg p-3 max-w-sm">
        <div className="space-y-1.5">
          <div>
            <h4 className="font-semibold text-sm">{data.name}</h4>
            {data.nativeName && (
              <p className="text-xs text-muted-foreground">({data.nativeName})</p>
            )}
          </div>

          <div className="text-xs space-y-0.5">
            {data.type && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type:</span>
                <span className="font-medium capitalize">{data.type}</span>
              </div>
            )}

            {data.familyName && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Family:</span>
                <span className="font-medium">{data.familyName}</span>
              </div>
            )}

            {data.region && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Region:</span>
                <span className="font-medium">{data.region}</span>
              </div>
            )}

            {data.politicalStructure && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Political structure:</span>
                <span className="font-medium">{data.politicalStructure}</span>
              </div>
            )}

            {data.capital && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Capital:</span>
                <span className="font-medium">{data.capital}</span>
              </div>
            )}

            {data.status && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status:</span>
                <span className="font-medium capitalize">{data.status}</span>
              </div>
            )}

            {data.totalSpeakers !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Speakers:</span>
                <span className="font-medium">{formatNumber(data.totalSpeakers)}</span>
              </div>
            )}

            {data.population !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Population:</span>
                <span className="font-medium">{formatNumber(data.population)}</span>
              </div>
            )}

            {data.nativeSpeakers !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Native:</span>
                <span className="font-medium">{formatNumber(data.nativeSpeakers)}</span>
              </div>
            )}

            {data.languageCount !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Languages:</span>
                <span className="font-medium">{data.languageCount}</span>
              </div>
            )}

            {data.timeOrigin && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Origin:</span>
                <span className="font-medium">{data.timeOrigin}</span>
              </div>
            )}

            {data.timeEnd && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">End:</span>
                <span className="font-medium">{data.timeEnd}</span>
              </div>
            )}

            {data.coordinates && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Coordinates:</span>
                <span className="font-medium text-xs">
                  {data.coordinates.lat.toFixed(2)}, {data.coordinates.lng.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
