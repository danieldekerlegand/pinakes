import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from 'd3';
import { ChevronRight } from 'lucide-react';
import type { TreeModel, TreeNode, View } from '@/lib/data-explorer/models';
import { count, useTip, useWidth, withUnit } from './chart';

const MIN_SHARE = 0.0015;

/** Lines the label needs in a tile this wide, or null when a word of it would be cut. */
function labelLines(label: string, width: number): number | null {
  const perLine = Math.floor((width - 12) / 6.6);
  const words = label.split(/(?<=[\s-])/);
  if (words.some((word) => word.trim().length > perLine)) return null;
  let [lines, used] = [1, 0];
  for (const word of words) {
    if (used + word.trimEnd().length > perLine) [lines, used] = [lines + 1, 0];
    used += word.length;
  }
  return lines;
}

/**
 * One level at a time: each tile is a group, sized by what it holds, and opens on click.
 * Groups too small to see are gathered into one tile that opens like the rest.
 */
function level(nodes: TreeNode[]): TreeNode[] {
  const total = nodes.reduce((sum, n) => sum + n.size, 0);
  const small = nodes.filter((n) => n.size / total < MIN_SHARE);
  if (small.length < 3 || small.length === nodes.length) return nodes;
  return [
    ...nodes.filter((n) => n.size / total >= MIN_SHARE),
    {
      id: `small:${small[0].id}`,
      label: `${count(small.length)} smaller groups`,
      size: small.reduce((sum, n) => sum + n.size, 0),
      children: small,
    },
  ];
}

export function TreemapChart({ view }: { view: View<TreeModel> }) {
  const [ref, width] = useWidth();
  const [path, setPath] = useState<TreeNode[]>([]);
  const { bind, hide, node: tip } = useTip();
  const height = width < 640 ? 520 : 560;
  const shown = path.length ? path[path.length - 1].children : view.model.roots;

  const { tiles, largest, total } = useMemo(() => {
    const nodes = level(shown);
    const root = hierarchy<{ children?: TreeNode[]; size?: number }>({ children: nodes }, (d) =>
      (d as { children?: TreeNode[]; label?: string }).label === undefined ? d.children : undefined,
    ).sum((d) => ((d as Partial<TreeNode>).label === undefined ? 0 : d.size ?? 0));
    const laid = treemap<{ children?: TreeNode[]; size?: number }>()
      .size([width, height])
      .tile(treemapSquarify.ratio(1.3))
      .paddingInner(2)
      .round(true)(root);
    return {
      tiles: (laid.children ?? []) as unknown as HierarchyRectangularNode<TreeNode>[],
      largest: Math.max(...nodes.map((n) => n.size)),
      total: nodes.reduce((sum, n) => sum + n.size, 0),
    };
  }, [shown, width, height]);

  // The tile or crumb that was pressed is gone after this, so focus moves to the new level.
  const crumb = useRef<HTMLSpanElement>(null);
  const open = (next: TreeNode[]) => {
    hide();
    flushSync(() => setPath(next));
    crumb.current?.focus();
  };

  return (
    <div>
      <nav aria-label="Treemap level" className="flex min-h-8 flex-wrap items-center gap-1 pb-2 text-sm">
        {[null, ...path].map((node, i) => {
          const here = i === path.length;
          return (
            <span key={node?.id ?? 'all'} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-[var(--viz-ink-2)]" aria-hidden="true" />}
              {here ? (
                <span ref={crumb} tabIndex={-1} aria-current="true" className="font-medium outline-none">{node?.label ?? 'All'}</span>
              ) : (
                <button type="button" className="rounded text-[var(--viz-link)] underline-offset-2 hover:underline" onClick={() => open(path.slice(0, i))}>
                  {node?.label ?? 'All'}
                </button>
              )}
            </span>
          );
        })}
        <span className="ml-1 text-[var(--viz-ink-2)]">{withUnit(total, view.unit)}</span>
      </nav>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && tiles.map(({ data, x0, x1, y0, y1 }) => {
          const [w, h] = [x1 - x0, y1 - y0];
          const leaf = data.children.length === 0;
          // Five steps of one hue; the area says the same thing, more precisely.
          const step = leaf ? 1 : Math.min(5, 1 + Math.floor(Math.sqrt(data.size / largest) * 5));
          const lines = labelLines(data.label, w);
          const named = lines !== null && h > 10 + lines * 15;
          // A long word is cut short in a tile with room for most of it.
          const cut = !named && w >= 56 && h >= 24;
          const share = `${((100 * data.size) / total).toFixed(1)}% of what is shown`;
          const Tag = leaf ? 'div' : 'button';
          return (
            <Tag
              key={data.id}
              data-mark
              {...(leaf ? { tabIndex: 0 } : { type: 'button' as const, onClick: () => open([...path, data]) })}
              aria-label={leaf ? data.label : `Open ${data.label}, ${withUnit(data.size, view.unit)}`}
              className="absolute overflow-hidden rounded-[3px] p-1.5 text-left text-xs leading-tight outline-none transition-[filter] hover:brightness-110 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-[var(--viz-ink)]"
              style={{ left: x0, top: y0, width: w, height: h, padding: w < 24 || h < 24 ? 0 : undefined, background: `var(--viz-seq-${step})`, color: `var(--viz-on-seq-${step})` }}
              {...bind({ title: data.label, lines: leaf ? [data.detail] : [withUnit(data.size, view.unit), share, data.detail] })}
            >
              {named && <span className={`block ${w > 140 && h > 60 ? 'text-sm font-medium' : ''}`}>{data.label}</span>}
              {cut && <span className="block truncate">{data.label}</span>}
              {cut && h >= 42 && !leaf && <span className="block opacity-80">{count(data.size)}</span>}
              {named && h > 26 + lines * 15 && !leaf && <span className="block opacity-80">{count(data.size)}</span>}
            </Tag>
          );
        })}
      </div>
      {tip}
    </div>
  );
}
