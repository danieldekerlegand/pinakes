import { useMemo, useState } from 'react';
import { sankey, sankeyLinkHorizontal, type SankeyLink, type SankeyNode } from 'd3-sankey';
import type { FlowModel, View } from '@/lib/data-explorer/models';
import { count, entityColor, rankBy, ScrollBox, useTip, useWidth, withUnit } from './chart';

type NodeDatum = FlowModel['nodes'][number];
type LinkDatum = FlowModel['links'][number];
type Node = SankeyNode<NodeDatum, LinkDatum>;
type Link = SankeyLink<NodeDatum, LinkDatum>;

const NODE_WIDTH = 10;
const HEADING = 28;
/** Roughly the width of one character of a label. */
const CHAR = 6.4;

export function SankeyChart({ view }: { view: View<FlowModel> }) {
  const { model, unit } = view;
  const [ref, available] = useWidth();
  const [active, setActive] = useState<string | null>(null);
  const { bind, node: tip } = useTip();
  const last = model.columns.length - 1;
  const width = Math.max(available, 300 + last * 180);

  const { nodes, links, height, colors, fits } = useMemo(() => {
    const inColumn = model.columns.map((_, c) => model.nodes.filter((n) => n.column === c).length);
    const height = HEADING + Math.max(360, Math.max(...inColumn) * 24);
    // Labels of the outer columns sit outside them, so leave room for the longest.
    const margin = (column: number) =>
      Math.min(width * 0.32, 48 + CHAR * Math.max(...model.nodes.filter((n) => n.column === column).map((n) => n.label.length)));
    const [left, right] = [margin(0), margin(last)];
    const graph = sankey<NodeDatum, LinkDatum>()
      .nodeId((d) => d.id)
      .nodeAlign((d) => (d as Node & NodeDatum).column)
      .nodeWidth(NODE_WIDTH)
      .nodePadding(12)
      .nodeSort((a, b) => Number(a.label === 'Other') - Number(b.label === 'Other') || (b.value ?? 0) - (a.value ?? 0))
      .extent([[left, HEADING], [width - right, height - 8]])({
        nodes: model.nodes.map((n) => ({ ...n })),
        links: model.links.map((l) => ({ ...l })),
      });
    const totals = new Map(
      graph.nodes.filter((n) => n.column === 0 && n.label !== 'Other').map((n) => [n.id, n.value ?? 0]),
    );
    const fits = model.columns.map((_, c) => (c === 0 || c === last ? Math.floor((margin(c) - 48) / CHAR) : Infinity));
    return { ...graph, height, colors: rankBy(totals), fits };
  }, [model, width, last]);

  const end = (side: Link['source']) => side as Node;
  const touches = (link: Link) =>
    active === null || end(link.source).id === active || end(link.target).id === active;

  return (
    <div ref={ref}>
      {available > 0 && (
        <ScrollBox>
          <svg width={width} height={height} role="group" aria-label={`Sankey diagram: ${view.caption}`} className="block">
            {model.columns.map((heading, c) => {
              const x = nodes.find((n) => n.column === c)?.x0 ?? 0;
              return (
                <text
                  key={heading}
                  x={c === 0 ? x + NODE_WIDTH : x}
                  y={14}
                  textAnchor={c === 0 ? 'end' : 'start'}
                  className="fill-[var(--viz-ink-2)] text-xs"
                >
                  {heading}
                </text>
              );
            })}
            <g fill="none">
              {links.map((link) => {
                const [source, target] = [end(link.source), end(link.target)];
                return (
                  <path
                    key={`${source.id}|${target.id}`}
                    data-mark
                    d={sankeyLinkHorizontal()(link as never) ?? undefined}
                    stroke={entityColor(source.column === 0 ? colors.get(source.id) ?? -1 : -1)}
                    strokeWidth={Math.max(1, link.width ?? 1)}
                    strokeOpacity={touches(link) ? (active ? 0.7 : 0.4) : 0.08}
                    {...bind({ title: `${source.label} to ${target.label}`, lines: [withUnit(link.value, unit)] })}
                  />
                );
              })}
            </g>
            {nodes.map((node) => {
              const [x0, x1, y0, y1] = [node.x0!, node.x1!, node.y0!, node.y1!];
              const onLeft = node.column === 0;
              const events = bind({ title: node.label, lines: [withUnit(node.value ?? 0, unit)] });
              return (
                <g
                  key={node.id}
                  tabIndex={0}
                  role="img"
                  aria-label={`${model.columns[node.column]}: ${node.label}, ${withUnit(node.value ?? 0, unit)}`}
                  className="outline-none focus-visible:[&>rect]:stroke-[var(--viz-ink)]"
                  {...events}
                  onPointerEnter={() => setActive(node.id)}
                  onPointerLeave={(e) => { setActive(null); events.onPointerLeave(e); }}
                  onFocus={(e) => { setActive(node.id); events.onFocus(e); }}
                  onBlur={() => { setActive(null); events.onBlur(); }}
                >
                  <rect
                    x={x0}
                    y={y0}
                    width={x1 - x0}
                    height={Math.max(1.5, y1 - y0)}
                    rx={2}
                    fill={onLeft ? entityColor(colors.get(node.id) ?? -1) : 'var(--viz-ink-2)'}
                    strokeWidth={2}
                  />
                  <text
                    x={onLeft ? x0 - 6 : x1 + 6}
                    y={(y0 + y1) / 2}
                    dy="0.35em"
                    textAnchor={onLeft ? 'end' : 'start'}
                    className="fill-[var(--viz-ink)] text-xs [paint-order:stroke] [stroke-width:3px] [stroke:var(--viz-surface)]"
                  >
                    {node.label.length > fits[node.column] ? `${node.label.slice(0, fits[node.column] - 1).trimEnd()}…` : node.label}
                    <tspan className="fill-[var(--viz-ink-2)]" dx={5}>{count(node.value ?? 0)}</tspan>
                  </text>
                </g>
              );
            })}
          </svg>
        </ScrollBox>
      )}
      {tip}
    </div>
  );
}
