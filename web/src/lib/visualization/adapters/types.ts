import type { ComponentType, LazyExoticComponent } from "react";
import type { ViewMode, VisualizationState } from "../types";
import type { Names } from "@/lib/data-explorer/columns";
import type { Provenance } from "@/lib/graph/provenance";

export type Dimension =
  | "temporal"
  | "spatial"
  | "relational"
  | "hierarchical"
  | "categorical";

export interface TemporalItem {
  id: string;
  label: string;
  startYear: number;
  endYear: number | null;
  isEstimate?: boolean;
  /** Not ended: its bar runs whole up to today */
  lasts?: boolean;
  group?: string;
  payload: unknown;
}

export interface SpatialItem {
  id: string;
  label: string;
  lat: number;
  lng: number;
  region?: string;
  countries?: string[];
  magnitude?: number;
  startYear?: number;
  endYear?: number | null;
  payload: unknown;
}

export interface RelationalNode {
  id: string;
  label: string;
  group?: string;
  magnitude?: number;
  payload: unknown;
}

export interface RelationalLink {
  source: string;
  target: string;
  kind: string;
  weight?: number;
  payload?: unknown;
}

export interface RelationalGraph {
  nodes: RelationalNode[];
  links: RelationalLink[];
}

export interface HierarchicalNode {
  id: string;
  label: string;
  parentId: string | null;
  depth: number;
  payload: unknown;
  children?: HierarchicalNode[];
}

export interface CategoricalRow {
  id: string;
  label: string;
  facets: Record<string, string | number | string[] | null>;
  payload: unknown;
}

export interface DimensionProjections {
  temporal?: TemporalItem[];
  spatial?: SpatialItem[];
  relational?: RelationalGraph;
  hierarchical?: HierarchicalNode[];
  categorical?: CategoricalRow[];
}

export interface ProjectionOptions {
  searchQuery?: string;
  category?: string;
  facetFilters?: Record<string, string>;
  currentYear?: number;
  groupBy?: string;
  /** What the ids in a row stand for. */
  names?: Names;
}

export interface FilterableFacet {
  key: string;
  label: string;
}

export interface DetailDescriptor {
  title: string;
  subtitle?: string;
  fields: Array<{ label: string; value: string | number | string[] | null }>;
  /** Where the entity's facts came from — rendered as a <ProvenanceList> (US-010). */
  provenance?: Provenance;
}

export interface DatasetAdapter<TRaw = unknown> {
  id: string;
  name: string;
  category: string;
  endpoint: string;
  /** Endpoints that say what the ids in its rows stand for. */
  names?: string[];
  /** A second list the rows are made from, given to `unwrap` beside the first. */
  also?: string;
  unwrap: (response: unknown, also?: unknown) => TRaw[];
  dimensions: ReadonlyArray<Dimension>;
  project: (rows: TRaw[], opts: ProjectionOptions) => DimensionProjections;
  detail?: (row: TRaw) => DetailDescriptor;
  filterableFacets?: ReadonlyArray<FilterableFacet>;
}

/** The group of a record that names none. */
export const NO_GROUP = "Other";

export interface VisualizationProps {
  /** The dataset shown, by its adapter's id. */
  dataset: string;
  projections: DimensionProjections;
  state: VisualizationState;
  searchQuery?: string;
  /** A group's colour, the same whatever is filtered out. */
  colorOf: (group?: string) => string;
  onSelect?: (id: string, payload: unknown) => void;
}

export interface VisualizationDescriptor {
  id: ViewMode;
  label: string;
  required: ReadonlyArray<Dimension>;
  optional?: ReadonlyArray<Dimension>;
  Component: LazyExoticComponent<ComponentType<VisualizationProps>>;
}
