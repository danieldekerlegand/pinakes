import { CORE_PALETTE, paletteColor } from './color-theme';

// ============================================================================
// Generic NetworkGraph types and utilities
// ============================================================================

export interface GraphNode {
  id: string;
  label: string;
  size?: number;
  group?: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
  [key: string]: any;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  strength?: number;
  [key: string]: any;
}

export interface GraphData<N extends GraphNode = GraphNode, L extends GraphLink = GraphLink> {
  nodes: N[];
  links: L[];
}

export interface SimulationConfig {
  linkDistance?: number;
  chargeStrength?: number;
  centerStrength?: number;
  collisionRadius?: number;
}

// ============================================================================
// Default styling utilities
// ============================================================================

export function defaultNodeColor(node: GraphNode): string {
  if (!node.group) return CORE_PALETTE[0];
  return paletteColor(node.group, CORE_PALETTE);
}

export function defaultNodeRadius(node: GraphNode): number {
  return node.size ?? 6;
}

export function defaultLabelText(node: GraphNode): string {
  return node.label.length > 20 ? node.label.substring(0, 17) + '...' : node.label;
}
