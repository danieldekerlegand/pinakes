/** What each /explore chart draws, free of any dataset's own field names. */

export interface FlowModel {
  kind: 'sankey';
  /** A heading per column, left to right. */
  columns: string[];
  nodes: { id: string; label: string; column: number }[];
  links: { source: string; target: string; value: number }[];
}

export interface ChordModel {
  kind: 'chord';
  names: string[];
  /** Symmetric: the count between each pair, on both sides of the diagonal. */
  matrix: number[][];
}

export interface TreeNode {
  id: string;
  label: string;
  detail?: string;
  /** Records under this node, itself included when it is one. */
  size: number;
  children: TreeNode[];
}

export interface TreeModel {
  kind: 'tree' | 'treemap';
  roots: TreeNode[];
}

export interface NetworkModel {
  kind: 'network';
  nodes: { id: string; label: string; group?: string }[];
  links: { source: string; target: string; value: number; label?: string }[];
}

export interface HeatmapModel {
  kind: 'heatmap';
  rowTitle: string;
  columnTitle: string;
  rows: string[];
  columns: string[];
  /** cells[row][column] */
  cells: number[][];
}

export interface MapModel {
  kind: 'map';
  points: { lng: number; lat: number; label: string; detail?: string }[];
  lines: { coordinates: [number, number][]; label: string; detail?: string }[];
  areas: { rings: [number, number][][]; label: string; detail?: string }[];
}

export interface TimelineRow {
  id: string;
  label: string;
  detail?: string;
  start: number;
  /** Null when the record gives no end. Equal to `start` for a single moment. */
  end: number | null;
  /** Dated events inside the row. */
  events?: { year: number; label: string }[];
}

export interface TimelineModel {
  kind: 'timeline';
  rows: TimelineRow[];
}

export type ChartModel =
  | FlowModel
  | ChordModel
  | TreeModel
  | NetworkModel
  | HeatmapModel
  | MapModel
  | TimelineModel;

export interface View<M extends ChartModel = ChartModel> {
  model: M;
  /** What one unit of width, area or colour counts, in the plural: "loanwords". */
  unit: string;
  /** What the reader is looking at, and what was left out of it. */
  caption: string;
}
