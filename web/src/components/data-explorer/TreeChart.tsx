import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { TreeModel, TreeNode, View } from '@/lib/data-explorer/models';
import { count, withUnit } from './chart';

const PAGE = 50;

/** An indented outline: eight thousand languages fit, and it reads the same on a phone. */
export function TreeChart({ view }: { view: View<TreeModel> }) {
  const roots = view.model.roots;
  return (
    <ul role="tree" aria-label={view.caption} className="text-sm">
      <Siblings nodes={roots} depth={0} unit={view.unit} openFirst={roots.length <= 60} />
    </ul>
  );
}

function Siblings({ nodes, depth, unit, openFirst }: { nodes: TreeNode[]; depth: number; unit: string; openFirst: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const largest = nodes[0]?.size ?? 1;
  return (
    <>
      {nodes.slice(0, limit).map((node) => (
        <Branch key={node.id} node={node} depth={depth} unit={unit} largest={largest} startOpen={openFirst && depth < 2} openFirst={openFirst} />
      ))}
      {nodes.length > limit && (
        <li role="none" style={{ paddingLeft: depth * 20 + 24 }}>
          <button type="button" className="py-1 text-[var(--viz-link)] underline-offset-2 hover:underline" onClick={() => setLimit(limit + 200)}>
            Show {count(Math.min(200, nodes.length - limit))} more of {count(nodes.length - limit)}
          </button>
        </li>
      )}
    </>
  );
}

function Branch({ node, depth, unit, largest, startOpen, openFirst }: { node: TreeNode; depth: number; unit: string; largest: number; startOpen: boolean; openFirst: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const parent = node.children.length > 0;
  const row = (
    <>
      <span className="flex h-6 w-5 shrink-0 items-center justify-center">
        {parent
          ? <ChevronRight className={`h-3.5 w-3.5 text-[var(--viz-ink-2)] transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
          : <span className="h-1.5 w-1.5 rounded-full bg-[var(--viz-mark)]" aria-hidden="true" />}
      </span>
      <span className="min-w-0 truncate">
        {node.label}
        {node.detail && <span className="ml-2 text-xs text-[var(--viz-ink-2)]">{node.detail}</span>}
      </span>
      {parent && (
        <span className="ml-auto flex shrink-0 items-center gap-2 pl-3 text-xs tabular-nums text-[var(--viz-ink-2)]" title={withUnit(node.size, unit)}>
          {count(node.size)}
          <span className="hidden h-1.5 w-24 sm:block" aria-hidden="true">
            <span className="block h-full rounded-r bg-[var(--viz-mark)]" style={{ width: `${Math.max(2, (100 * node.size) / largest)}%` }} />
          </span>
        </span>
      )}
    </>
  );
  const layout = 'flex w-full items-center rounded py-0.5 pr-2 text-left';
  return (
    <li role="treeitem" aria-expanded={parent ? open : undefined} aria-selected={false} data-mark>
      {parent ? (
        <button type="button" className={`${layout} hover:bg-muted`} style={{ paddingLeft: depth * 20 }} onClick={() => setOpen(!open)}>
          {row}
        </button>
      ) : (
        <div className={layout} style={{ paddingLeft: depth * 20 }}>{row}</div>
      )}
      {parent && open && (
        <ul role="group">
          <Siblings nodes={node.children} depth={depth + 1} unit={unit} openFirst={openFirst} />
        </ul>
      )}
    </li>
  );
}
