/**
 * Map label engine: collision detection, priority ranking, zoom-level
 * filtering, font sizing, and curved-path generation for region labels.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LabelType = 'region' | 'settlement' | 'route';

export type SettlementRank = 'capital' | 'major' | 'minor';

export interface MapLabel {
  id: string;
  text: string;
  type: LabelType;
  lat: number;
  lng: number;
  priority: number; // higher = more important, rendered first
  minZoom: number; // minimum zoom level at which to show
  maxZoom?: number; // optional upper bound
  /** For region labels: ordered [lng, lat] points defining the curve */
  curvePath?: [number, number][];
  /** Settlement rank for priority derivation */
  settlementRank?: SettlementRank;
  /** Source layer id this label belongs to */
  layerId: string;
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisibleLabel extends MapLabel {
  screenX: number;
  screenY: number;
  fontSize: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Priority weights by label type */
export const LABEL_PRIORITY: Record<LabelType, number> = {
  region: 50,
  settlement: 70,
  route: 30,
};

/** Extra priority boost by settlement rank */
export const SETTLEMENT_RANK_BOOST: Record<SettlementRank, number> = {
  capital: 30,
  major: 15,
  minor: 0,
};

/** Zoom thresholds: labels appear at these zoom levels and above */
export const ZOOM_THRESHOLDS: Record<LabelType, number> = {
  region: 3,
  settlement: 5,
  route: 4,
};

/** Settlement rank zoom thresholds */
export const SETTLEMENT_ZOOM: Record<SettlementRank, number> = {
  capital: 4,
  major: 6,
  minor: 8,
};

/** Base font sizes per type (at zoom = reference zoom) */
const BASE_FONT_SIZE: Record<LabelType, number> = {
  region: 14,
  settlement: 12,
  route: 11,
};

const REFERENCE_ZOOM = 5;
const FONT_SCALE_FACTOR = 0.15; // how much font grows per zoom level
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 24;

// Collision detection padding in screen pixels
const LABEL_PADDING_X = 4;
const LABEL_PADDING_Y = 2;

// ---------------------------------------------------------------------------
// Priority
// ---------------------------------------------------------------------------

/**
 * Compute a label's priority from its type and optional attributes.
 * Higher values = higher priority = rendered first and survives collision.
 */
export function computePriority(
  type: LabelType,
  rank?: SettlementRank,
  importance?: number,
): number {
  let p = LABEL_PRIORITY[type];
  if (rank) p += SETTLEMENT_RANK_BOOST[rank];
  if (importance != null) p += importance * 0.2; // importance is 1–100
  return p;
}

// ---------------------------------------------------------------------------
// Zoom-dependent visibility
// ---------------------------------------------------------------------------

export function isVisibleAtZoom(label: MapLabel, zoom: number): boolean {
  if (zoom < label.minZoom) return false;
  if (label.maxZoom != null && zoom > label.maxZoom) return false;
  return true;
}

/**
 * Return the minimum zoom for a label based on its type and rank.
 */
export function minZoomForLabel(type: LabelType, rank?: SettlementRank): number {
  if (type === 'settlement' && rank) {
    return SETTLEMENT_ZOOM[rank];
  }
  return ZOOM_THRESHOLDS[type];
}

// ---------------------------------------------------------------------------
// Font scaling
// ---------------------------------------------------------------------------

export function fontSizeAtZoom(type: LabelType, zoom: number): number {
  const base = BASE_FONT_SIZE[type];
  const scaled = base + (zoom - REFERENCE_ZOOM) * FONT_SCALE_FACTOR * base;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.round(scaled)));
}

// ---------------------------------------------------------------------------
// Collision detection
// ---------------------------------------------------------------------------

function labelBounds(label: VisibleLabel): ScreenRect {
  // Approximate text width: fontSize * 0.6 per character
  const charWidth = label.fontSize * 0.6;
  const width = label.text.length * charWidth + LABEL_PADDING_X * 2;
  const height = label.fontSize + LABEL_PADDING_Y * 2;
  return {
    x: label.screenX - width / 2,
    y: label.screenY - height / 2,
    width,
    height,
  };
}

function rectsOverlap(a: ScreenRect, b: ScreenRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Given a list of candidate labels (already sorted by priority descending),
 * greedily select those clear of each other and of the `occupied` rectangles.
 */
export function resolveCollisions(labels: VisibleLabel[], occupied: ScreenRect[] = []): VisibleLabel[] {
  const placed: { label: VisibleLabel; rect: ScreenRect }[] = [];

  for (const label of labels) {
    const rect = labelBounds(label);
    const overlaps = [...occupied, ...placed.map((p) => p.rect)].some((other) => rectsOverlap(rect, other));
    if (!overlaps) {
      placed.push({ label, rect });
    }
  }

  return placed.map((p) => p.label);
}

// ---------------------------------------------------------------------------
// Curved path generation for region labels
// ---------------------------------------------------------------------------

export interface RegionLabel {
  id: string;
  text: string;
  priority: number;
  /** The outline on screen, in pixels. */
  outline: { x: number; y: number }[];
  /** How long the text runs, in pixels. */
  textWidth: number;
  /** Written level over a region that is too small to hold it, where there is room around */
  overflows?: boolean;
}

export interface PlacedRegionLabel {
  id: string;
  text: string;
  path: string;
  /** The room it takes on screen. */
  rect: ScreenRect;
}

const REGION_TEXT_HEIGHT = 16;
const PATH_SLACK = 4;

/**
 * Lays each region's name along its longest axis, on a path long enough for all of it. A
 * name longer than its region, or on top of a more important one, waits for a closer zoom:
 * SVG would otherwise drop the letters that run past the path. A name with several
 * regions, such as a language spoken in two places, is written once, on the largest.
 */
export function placeRegionLabels(labels: RegionLabel[]): PlacedRegionLabel[] {
  const placed: PlacedRegionLabel[] = [];
  const measured = labels
    .filter((label) => label.text && label.outline.length >= 3)
    .map((label) => ({ label, ...longestAxis(label.outline) }))
    .sort((a, b) => b.label.priority - a.label.priority || b.reach - a.reach);

  for (const { label, center, angle: along, reach } of measured) {
    const fits = label.textWidth <= reach * 2;
    const angle = fits ? along : 0;
    if ((!fits && !label.overflows) || placed.some((other) => other.text === label.text)) continue;
    const half = label.textWidth / 2 + PATH_SLACK;
    const [dx, dy] = [Math.cos(angle) * half, Math.sin(angle) * half];
    const width = 2 * Math.abs(dx) + REGION_TEXT_HEIGHT;
    const height = 2 * Math.abs(dy) + REGION_TEXT_HEIGHT;
    const rect = { x: center.x - width / 2, y: center.y - height / 2, width, height };
    if (placed.some((other) => rectsOverlap(rect, other.rect))) continue;
    const bend = { x: center.x - Math.sin(angle) * half * 0.12, y: center.y + Math.cos(angle) * half * 0.12 };
    placed.push({
      rect,
      id: label.id,
      text: label.text,
      path: `M ${center.x - dx} ${center.y - dy} Q ${bend.x} ${bend.y} ${center.x + dx} ${center.y + dy}`,
    });
  }
  return placed;
}

/** The middle of an outline, the direction of its farthest corner, and how far that is. */
function longestAxis(outline: { x: number; y: number }[]) {
  const center = {
    x: outline.reduce((sum, p) => sum + p.x, 0) / outline.length,
    y: outline.reduce((sum, p) => sum + p.y, 0) / outline.length,
  };
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - center.x, p.y - center.y);
  const far = outline.reduce((best, p) => (distance(p) > distance(best) ? p : best));
  let angle = Math.atan2(far.y - center.y, far.x - center.x);
  // Text reads from left to right.
  if (Math.cos(angle) < 0) angle += Math.PI;
  return { center, angle, reach: distance(far) };
}

// ---------------------------------------------------------------------------
// Pipeline: full label placement pass
// ---------------------------------------------------------------------------

export interface LatLngToScreen {
  (lat: number, lng: number): { x: number; y: number } | null;
}

/**
 * Run the full label placement pipeline:
 * 1. Filter by zoom
 * 2. Filter by enabled label layers
 * 3. Project to screen coordinates
 * 4. Compute font sizes
 * 5. Sort by priority descending
 * 6. Resolve collisions
 */
export function placeLabels(
  labels: MapLabel[],
  zoom: number,
  enabledLabelLayers: Set<string>,
  project: LatLngToScreen,
  occupied: ScreenRect[] = [],
): VisibleLabel[] {
  // Step 1 & 2: filter
  const candidates = labels.filter(
    (l) => isVisibleAtZoom(l, zoom) && enabledLabelLayers.has(l.layerId),
  );

  // Step 3 & 4: project + font size
  const projected: VisibleLabel[] = [];
  for (const label of candidates) {
    const pt = project(label.lat, label.lng);
    if (!pt) continue;
    projected.push({
      ...label,
      screenX: pt.x,
      screenY: pt.y,
      fontSize: fontSizeAtZoom(label.type, zoom),
    });
  }

  // Step 5: sort by priority descending
  projected.sort((a, b) => b.priority - a.priority);

  // Step 6: collision resolution
  return resolveCollisions(projected, occupied);
}
