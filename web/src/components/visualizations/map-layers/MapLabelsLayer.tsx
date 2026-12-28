import { useEffect, useMemo, useRef, useState } from 'react';
import { useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import type {
  LanguageRangeFeature,
  ArchaeologicalSiteFeature,
  CivilizationFeature,
  HistoricalRouteFeature,
  ArchaeologicalCultureFeature,
} from '../../../lib/visualization/geospatial-types';
import {
  type MapLabel,
  type VisibleLabel,
  placeLabels,
  computePriority,
  minZoomForLabel,
  placeRegionLabels,
} from '../../../lib/visualization/map-label-engine';
import { polygonCentroid } from '../../../lib/visualization/territorial-shading';
import { MAP_TEXT_COLORS } from '../../../lib/visualization/color-theme';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface MapLabelsLayerProps {
  languageRanges?: LanguageRangeFeature[];
  civilizations?: CivilizationFeature[];
  archaeologicalCultures?: ArchaeologicalCultureFeature[];
  archaeologicalSites?: ArchaeologicalSiteFeature[];
  routes?: HistoricalRouteFeature[];
  enabledLabelLayers: Set<string>;
  opacity?: number;
  /** The Leaflet pane the names are drawn in; each layer of names needs its own. */
  paneName?: string;
}

// ---------------------------------------------------------------------------
// Label extraction helpers
// ---------------------------------------------------------------------------

function extractRegionLabels(
  features: { geometry: { type: string; coordinates: any }; properties: any }[],
  layerId: string,
  nameKey: string,
  importanceKey?: string,
): MapLabel[] {
  return features.map((f, index) => {
    const { type, coordinates } = f.geometry;
    const ring: [number, number][] | undefined =
      type === 'Point' ? undefined : type === 'MultiPolygon' ? coordinates[0][0] : coordinates[0];
    const [lng, lat] = ring ? polygonCentroid(ring) : coordinates;
    const importance = importanceKey ? f.properties[importanceKey] : undefined;
    return {
      id: `${layerId}-${index}`,
      text: f.properties.name || f.properties[nameKey] || '',
      type: 'region' as const,
      lat,
      lng,
      priority: computePriority('region', undefined, importance),
      minZoom: minZoomForLabel('region'),
      curvePath: ring,
      layerId,
    };
  });
}

function extractSettlementLabels(sites: ArchaeologicalSiteFeature[]): MapLabel[] {
  return sites.map((f) => {
    const [lng, lat] = f.geometry.coordinates;
    const importance = f.properties.importance ?? 50;
    // Derive rank from importance
    let rank: 'capital' | 'major' | 'minor' = 'minor';
    if (importance >= 80) rank = 'capital';
    else if (importance >= 50) rank = 'major';

    return {
      id: `settlement-${f.properties.siteId}`,
      text: f.properties.name,
      type: 'settlement' as const,
      lat,
      lng,
      priority: computePriority('settlement', rank, importance),
      minZoom: minZoomForLabel('settlement', rank),
      settlementRank: rank,
      layerId: 'settlement-labels',
    };
  });
}

function extractRouteLabels(routes: HistoricalRouteFeature[]): MapLabel[] {
  return routes.map((f) => {
    // Place label at midpoint of route
    const coords = f.geometry.coordinates;
    const mid = coords[Math.floor(coords.length / 2)];
    return {
      id: `route-${f.properties.routeId}`,
      text: f.properties.name,
      type: 'route' as const,
      lat: mid[1],
      lng: mid[0],
      priority: computePriority('route'),
      minZoom: minZoomForLabel('route'),
      layerId: 'route-labels',
    };
  });
}

const REGION_FONT = { size: 14, weight: 600, spacing: 0.3, family: '"Source Serif 4 Variable", "Source Serif 4", Georgia, serif' };

let ruler: CanvasRenderingContext2D | null = null;
function regionTextWidth(text: string): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * REGION_FONT.size;
  ruler.font = `${REGION_FONT.weight} ${REGION_FONT.size}px ${REGION_FONT.family}`;
  return ruler.measureText(text).width + text.length * REGION_FONT.spacing;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MapLabelsLayer({
  languageRanges = [],
  civilizations = [],
  archaeologicalCultures = [],
  archaeologicalSites = [],
  routes = [],
  enabledLabelLayers,
  opacity = 1,
  paneName = 'labelsPane',
}: MapLabelsLayerProps) {
  const map = useMap();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(map.getZoom());

  // Labels are placed from the map's pixel origin, so a pan carries them along. They are
  // placed anew when that origin moves: after a zoom, or a jump elsewhere.
  const [origin, setOrigin] = useState(0);
  const replace = () => {
    setZoom(map.getZoom());
    setOrigin((count) => count + 1);
  };
  useMapEvents({ zoomend: replace, viewreset: replace });

  // Build all labels from input features
  const allLabels = useMemo((): MapLabel[] => {
    const labels: MapLabel[] = [];

    if (languageRanges.length > 0) {
      labels.push(
        ...extractRegionLabels(languageRanges, 'region-labels', 'languageName'),
      );
    }
    if (civilizations.length > 0) {
      labels.push(
        ...extractRegionLabels(civilizations, 'civilization-labels', 'name'),
      );
    }
    if (archaeologicalCultures.length > 0) {
      labels.push(
        ...extractRegionLabels(archaeologicalCultures, 'culture-labels', 'name', 'confidence'),
      );
    }
    if (archaeologicalSites.length > 0) {
      labels.push(...extractSettlementLabels(archaeologicalSites));
    }
    if (routes.length > 0) {
      labels.push(...extractRouteLabels(routes));
    }

    return labels;
  }, [languageRanges, civilizations, archaeologicalCultures, archaeologicalSites, routes]);

  const regionLabels = useMemo(
    () =>
      placeRegionLabels(
        allLabels
          .filter((l) => l.curvePath && enabledLabelLayers.has(l.layerId))
          .map((l) => ({
            id: l.id,
            text: l.text,
            priority: l.priority,
            outline: l.curvePath!.map(([lng, lat]) => map.latLngToLayerPoint(L.latLng(lat, lng))),
            textWidth: regionTextWidth(l.text),
            overflows: l.layerId === 'civilization-labels',
          })),
      ),
    [allLabels, enabledLabelLayers, zoom, origin, map],
  );

  // Labels on a point keep clear of the names laid along regions.
  const visibleLabels = useMemo((): VisibleLabel[] => {
    const project = (lat: number, lng: number) => {
      const { x, y } = map.latLngToLayerPoint(L.latLng(lat, lng));
      return { x, y };
    };
    return placeLabels(
      allLabels.filter((l) => !l.curvePath),
      zoom,
      enabledLabelLayers,
      project,
      regionLabels.map((l) => l.rect),
    );
  }, [allLabels, regionLabels, zoom, origin, enabledLabelLayers, map]);

  // Render labels via a Leaflet pane with a custom SVG element
  useEffect(() => {
    // Create or get the labels pane
    let pane = map.getPane(paneName);
    if (!pane) {
      pane = map.createPane(paneName);
      pane.style.zIndex = '650';
      pane.style.pointerEvents = 'none';
    }

    // Create SVG container if needed
    if (!svgRef.current) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'map-labels-svg');
      svg.style.position = 'absolute';
      svg.style.top = '0';
      svg.style.left = '0';
      svg.style.overflow = 'visible';
      svg.style.pointerEvents = 'none';
      pane.appendChild(svg);
      svgRef.current = svg;
    }

    return () => {
      if (svgRef.current && svgRef.current.parentNode) {
        svgRef.current.parentNode.removeChild(svgRef.current);
        svgRef.current = null;
      }
    };
  }, [map, paneName]);

  // Update SVG contents when labels change
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const size = map.getSize();
    svg.setAttribute('width', String(size.x));
    svg.setAttribute('height', String(size.y));

    // Clear previous
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svg.appendChild(defs);

    // Render curved region labels as textPath elements
    for (const rl of regionLabels) {
      const pathId = `${paneName}-${rl.id}`;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('id', pathId);
      path.setAttribute('d', rl.path);
      path.setAttribute('fill', 'none');
      defs.appendChild(path);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('fill', MAP_TEXT_COLORS.name);
      text.setAttribute('opacity', String(opacity * 0.85));
      text.setAttribute('font-size', String(REGION_FONT.size));
      text.setAttribute('font-weight', String(REGION_FONT.weight));
      text.setAttribute('font-family', REGION_FONT.family);
      text.setAttribute('letter-spacing', String(REGION_FONT.spacing));
      text.setAttribute('text-anchor', 'middle');

      const textPath = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
      textPath.setAttribute('href', `#${pathId}`);
      textPath.setAttribute('startOffset', '50%');
      textPath.textContent = rl.text;
      text.appendChild(textPath);

      // Text shadow for readability
      const shadow = text.cloneNode(true) as SVGTextElement;
      shadow.setAttribute('stroke', MAP_TEXT_COLORS.halo);
      shadow.setAttribute('stroke-width', '3');
      shadow.setAttribute('stroke-linejoin', 'round');
      shadow.setAttribute('fill', 'none');
      shadow.setAttribute('opacity', String(opacity * 0.6));

      svg.appendChild(shadow);
      svg.appendChild(text);
    }

    // Render point labels (settlements, routes, non-curved regions)
    for (const label of visibleLabels) {
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');

      // Halo for readability
      const halo = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      halo.setAttribute('x', String(label.screenX));
      halo.setAttribute('y', String(label.screenY));
      halo.setAttribute('text-anchor', 'middle');
      halo.setAttribute('dominant-baseline', 'middle');
      halo.setAttribute('font-size', String(label.fontSize));
      halo.setAttribute('font-family', 'system-ui, sans-serif');
      halo.setAttribute('font-weight', label.type === 'settlement' ? '500' : '400');
      halo.setAttribute('fill', 'none');
      halo.setAttribute('stroke', MAP_TEXT_COLORS.halo);
      halo.setAttribute('stroke-width', '3');
      halo.setAttribute('stroke-linejoin', 'round');
      halo.setAttribute('opacity', String(opacity * 0.7));
      halo.textContent = label.text;
      group.appendChild(halo);

      // Label text
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', String(label.screenX));
      text.setAttribute('y', String(label.screenY));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'middle');
      text.setAttribute('font-size', String(label.fontSize));
      text.setAttribute('font-family', 'system-ui, sans-serif');
      text.setAttribute('fill', label.type === 'route' ? MAP_TEXT_COLORS.route : MAP_TEXT_COLORS.name);
      text.setAttribute('font-weight', label.type === 'settlement' ? '500' : '400');
      text.setAttribute('font-style', label.type === 'route' ? 'italic' : 'normal');
      text.setAttribute('opacity', String(opacity));
      text.textContent = label.text;
      group.appendChild(text);

      svg.appendChild(group);
    }
  }, [visibleLabels, regionLabels, map, zoom, opacity, paneName]);

  return null; // rendering is handled imperatively via SVG
}
