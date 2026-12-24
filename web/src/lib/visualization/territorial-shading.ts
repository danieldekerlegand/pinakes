/**
 * Territorial shading utilities for cultural region fill patterns.
 *
 * Supports four fill types:
 * - solid: uniform fill (default)
 * - gradient: center-outward radial gradient (core = full saturation, periphery fades)
 * - hatched: diagonal line pattern (disputed/uncertain regions)
 * - striped: vertical stripe pattern (overlapping claims)
 */

import { mean, polygonCentroid as d3PolygonCentroid } from 'd3';
import type { Position } from 'geojson';

export type TerritorialFillType = 'solid' | 'gradient' | 'hatched' | 'striped';

/** The centre of a ring by area, or the mean of its points when it has no area. */
export function polygonCentroid(ring: Position[]): Position {
  if (ring.length === 0) return [0, 0];
  const centre = d3PolygonCentroid(ring as [number, number][]);
  return centre.every(Number.isFinite) ? centre : [mean(ring, (p) => p[0])!, mean(ring, (p) => p[1])!];
}

/**
 * Generate concentric inward rings for gradient fill.
 * Creates rings from the boundary inward toward the centroid,
 * with increasing opacity toward the center (core-to-periphery gradient).
 *
 * @param ring - Outer polygon ring
 * @param layers - Number of concentric layers
 * @returns Array of { ring, opacityMultiplier } where higher multiplier = closer to core
 */
export function generateInwardGradientRings(
  ring: Position[],
  layers: number = 4,
): { ring: Position[]; opacityMultiplier: number }[] {
  const centroid = polygonCentroid(ring);
  const pts =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : [...ring];

  const result: { ring: Position[]; opacityMultiplier: number }[] = [];

  // Generate rings from outermost (lowest opacity) to innermost (highest opacity)
  for (let i = 1; i <= layers; i++) {
    const fraction = i / (layers + 1); // how far toward centroid (0 = boundary, 1 = centroid)
    const interpolated: Position[] = pts.map((pt) => [
      pt[0] + (centroid[0] - pt[0]) * fraction,
      pt[1] + (centroid[1] - pt[1]) * fraction,
    ]);
    // Close the ring
    interpolated.push([interpolated[0][0], interpolated[0][1]]);

    result.push({
      ring: interpolated,
      opacityMultiplier: 0.3 + fraction * 0.7, // 0.3 at periphery → 1.0 at core
    });
  }

  return result;
}

/**
 * Unique SVG pattern ID for a given color + fill type.
 */
export function patternId(fillType: TerritorialFillType, colorHex: string): string {
  const colorKey = colorHex.replace('#', '');
  return `territorial-${fillType}-${colorKey}`;
}

/**
 * Create SVG pattern markup for hatched fill.
 * Produces diagonal lines at 45 degrees.
 */
export function createHatchedPatternSVG(color: string, id: string, size: number = 8): string {
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}" patternTransform="rotate(45)">
    <rect width="${size}" height="${size}" fill="${color}" fill-opacity="0.15"/>
    <line x1="0" y1="0" x2="0" y2="${size}" stroke="${color}" stroke-width="1.5" stroke-opacity="0.6"/>
  </pattern>`;
}

/**
 * Create SVG pattern markup for striped fill.
 * Produces vertical stripes.
 */
export function createStripedPatternSVG(color: string, id: string, size: number = 10): string {
  const halfSize = size / 2;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}">
    <rect width="${halfSize}" height="${size}" fill="${color}" fill-opacity="0.3"/>
    <rect x="${halfSize}" width="${halfSize}" height="${size}" fill="${color}" fill-opacity="0.1"/>
  </pattern>`;
}

/**
 * Build the className string for a feature based on its fill type.
 * Layers use className to apply CSS fill via url(#pattern-id).
 */
export function territorialClassName(fillType: TerritorialFillType, colorHex: string): string {
  if (fillType === 'solid' || fillType === 'gradient') return '';
  return `territorial-fill-${patternId(fillType, colorHex)}`;
}

/**
 * Build a CSS rule that applies the pattern fill to elements with the given className.
 */
export function buildPatternCSS(fillType: TerritorialFillType, colorHex: string): string {
  if (fillType === 'solid' || fillType === 'gradient') return '';
  const id = patternId(fillType, colorHex);
  const cls = `territorial-fill-${id}`;
  return `.${cls} { fill: url(#${id}) !important; }`;
}
