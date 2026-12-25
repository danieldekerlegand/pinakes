import { useMemo, useState } from 'react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  max,
  type SimulationNodeDatum,
} from 'd3';
import type { NetworkModel, View } from '@/lib/data-explorer/models';
import { Legend, ScrollBox, useTip, useWidth, withUnit } from './chart';

type Datum = NetworkModel['nodes'][number] & SimulationNodeDatum & { x: number; y: number; r: number; weight: number };
type LinkDatum = Omit<NetworkModel['links'][number], 'source' | 'target'> & { source: Datum; target: Datum };

type Side = 'right' | 'left' | 'below' | 'above';

/** The box a label takes on one side of its dot. */
function labelBox({ x, y, r, label }: Datum, side: Side): [number, number, number, number] {
  const w = label.length * 6.2;
  if (side === 'right') return [x + r + 3, y - 7, x + r + 3 + w, y + 7];
  if (side === 'left') return [x - r - 3 - w, y - 7, x - r - 3, y + 7];
  const top = side === 'below' ? y + r + 2 : y - r - 16;
  return [x - w / 2, top, x + w / 2, top + 14];
}

/** Where to write a label: anchor, position. */
function labelAt(node: Datum, side: Side) {
  const [x0, y0, x1] = labelBox(node, side);
  const anchor = side === 'right' ? 'start' : side === 'left' ? 'end' : 'middle';
  return { x: anchor === 'start' ? x0 : anchor === 'end' ? x1 : node.x, y: y0 + 7, textAnchor: anchor } as const;
}

/**
 * Places labels greedily, most connected first, on whichever side is free, and drops any
 * that fit nowhere. A hub's label may cover a small dot, but not another hub.
 */
function placeLabels(nodes: Datum[], width: number, height: number): Map<string, Side> {
  const dots = nodes.map((n) => [n.x - n.r, n.y - n.r, n.x + n.r, n.y + n.r]);
  const taken: number[][] = [];
  const shown = new Map<string, Side>();
  const hub = (n: Datum) => n.r > 8;
  const hubs = dots.filter((_, i) => hub(nodes[i]));
  for (const node of [...nodes].sort((a, b) => b.weight - a.weight)) {
    const free = (side: Side, avoid: number[][]) => {
      const box = labelBox(node, side);
      return box[0] >= 0 && box[1] >= 0 && box[2] <= width && box[3] <= height &&
        !avoid.some(([x0, y0, x1, y1]) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0);
    };
    const sides: Side[] = ['right', 'left', 'below', 'above'];
    const side = sides.find((s) => free(s, [...taken, ...dots])) ?? (hub(node) ? sides.find((s) => free(s, [...taken, ...hubs])) : undefined);
    if (!side) continue;
    taken.push(labelBox(node, side));
    shown.set(node.id, side);
  }
  return shown;
}

export function NetworkChart({ view }: { view: View<NetworkModel> }) {
  const { model, unit } = view;
  const [ref, available] = useWidth();
  const [active, setActive] = useState<string | null>(null);
  const { bind, node: tip } = useTip();
  const width = Math.max(available, 640);
  const height = Math.min(820, 420 + model.nodes.length * 3);

  const { nodes, links, labels, neighbours, heaviest } = useMemo(() => {
    const weights = new Map<string, number>();
    const neighbours = new Map<string, Set<string>>(model.nodes.map((n) => [n.id, new Set([n.id])]));
    for (const { source, target, value } of model.links) {
      weights.set(source, (weights.get(source) ?? 0) + value);
      weights.set(target, (weights.get(target) ?? 0) + value);
      neighbours.get(source)!.add(target);
      neighbours.get(target)!.add(source);
    }
    const heaviest = max(model.links, (l) => l.value) ?? 1;
    const top = max(Array.from(weights.values())) ?? 1;
    const nodes = model.nodes.map((n) => {
      const weight = weights.get(n.id) ?? 0;
      return { ...n, weight, r: 4 + 10 * Math.sqrt(weight / top) } as Datum;
    });
    const links = model.links.map((l) => ({ ...l })) as unknown as LinkDatum[];
    // d3 starts from fixed positions, so the same data always gives the same picture.
    forceSimulation(nodes)
      .force('link', forceLink<Datum, LinkDatum>(links).id((d) => d.id).distance(55))
      .force('charge', forceManyBody().strength(-130).distanceMax(320))
      .force('x', forceX(width / 2).strength((0.09 * height) / width))
      .force('y', forceY(height / 2).strength(0.09))
      .force('collide', forceCollide<Datum>((d) => d.r + 5))
      .stop()
      .tick(300);
    for (const node of nodes) {
      node.x = Math.max(node.r + 2, Math.min(width - node.r - 2, node.x));
      node.y = Math.max(node.r + 2, Math.min(height - node.r - 2, node.y));
    }
    return { nodes, links, labels: placeLabels(nodes, width, height), neighbours, heaviest };
  }, [model, width, height]);

  const groups = Array.from(new Set(model.nodes.flatMap((n) => n.group ?? [])));
  const color = (group?: string) => group ? `var(--viz-${groups.indexOf(group) + 1})` : 'var(--viz-mark)';
  const lit = (id: string) => active === null || neighbours.get(active)!.has(id);

  return (
    <div>
      {groups.length > 1 && <Legend items={groups.map((g) => ({ label: g, color: color(g) }))} />}
      <div ref={ref}>
        {available > 0 && (
          <ScrollBox>
            <svg width={width} height={height} className="block" role="group" aria-label={`Network: ${view.caption}`}>
              {links.map((l) => {
                const on = active === null || l.source.id === active || l.target.id === active;
                return (
                  <line
                    key={`${l.source.id}|${l.target.id}|${l.label}`}
                    data-mark
                    x1={l.source.x}
                    y1={l.source.y}
                    x2={l.target.x}
                    y2={l.target.y}
                    stroke="var(--viz-ink-2)"
                    strokeWidth={1 + 7 * Math.sqrt((l.value - 1) / heaviest)}
                    strokeOpacity={on ? (active === null ? 0.35 : 0.8) : 0.06}
                    {...bind({
                      title: `${l.source.label} and ${l.target.label}`,
                      lines: [l.label, l.value > 1 ? withUnit(l.value, unit) : undefined],
                    })}
                  />
                );
              })}
              {nodes.map((n) => {
                const linked = neighbours.get(n.id)!.size - 1;
                const events = bind({ title: n.label, lines: [n.group, `Joined to ${linked} ${linked === 1 ? 'other' : 'others'}`] });
                return (
                  <g
                    key={n.id}
                    tabIndex={0}
                    role="img"
                    aria-label={`${n.label}, joined to ${linked}`}
                    opacity={lit(n.id) ? 1 : 0.15}
                    className="outline-none focus-visible:[&>circle]:stroke-[var(--viz-ink)]"
                    {...events}
                    onPointerEnter={() => setActive(n.id)}
                    onPointerLeave={(e) => { setActive(null); events.onPointerLeave(e); }}
                    onFocus={(e) => { setActive(n.id); events.onFocus(e); }}
                    onBlur={() => { setActive(null); events.onBlur(); }}
                  >
                    {/* A larger target than the dot itself. */}
                    <circle cx={n.x} cy={n.y} r={Math.max(12, n.r)} fill="transparent" stroke="none" />
                    <circle cx={n.x} cy={n.y} r={n.r} fill={color(n.group)} stroke="var(--viz-surface)" strokeWidth={2} />
                    {(labels.has(n.id) || (active !== null && lit(n.id))) && (
                      <text
                        {...labelAt(n, labels.get(n.id) ?? 'right')}
                        dy="0.35em"
                        className="pointer-events-none fill-[var(--viz-ink)] text-[11px] [paint-order:stroke] [stroke-width:3px] [stroke:var(--viz-surface)]"
                      >
                        {n.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </ScrollBox>
        )}
      </div>
      {tip}
    </div>
  );
}
