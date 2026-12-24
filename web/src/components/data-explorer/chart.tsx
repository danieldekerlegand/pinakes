/** What every /explore chart shares: colours, size, tooltip. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

/** The first seven entries of a chart, in fixed order; anything after them is neutral. */
export function entityColor(rank: number): string {
  return rank >= 0 && rank < 7 ? `var(--viz-${rank + 1})` : 'var(--viz-neutral)';
}

/** Rank of each key by its total, largest first. */
export function rankBy(totals: Map<string, number>): Map<string, number> {
  return new Map(
    Array.from(totals)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([key], rank) => [key, rank]),
  );
}

export const count = (value: number) => value.toLocaleString('en');

/** "1 word", "2 words": units are given in the plural. */
export function withUnit(value: number, unit: string): string {
  const one = unit.replace(/^pairs of/, 'pair of').replace(/ies$/, 'y').replace(/(sh|ss|x)es$/, '$1').replace(/([^s])s$/, '$1');
  return `${count(value)} ${value === 1 ? one : unit}`;
}

export function useWidth(): [RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null!);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    setWidth(Math.round(ref.current.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export interface Tip {
  title: string;
  lines?: (string | undefined)[];
}

/** Hover, focus and tap all open the tooltip. One opened by a tap stays until the next. */
export function useTip() {
  const [tip, setTip] = useState<(Tip & { x: number; y: number }) | null>(null);
  const show = useCallback((content: Tip, x: number, y: number) => setTip({ ...content, x, y }), []);
  const hide = useCallback(() => setTip(null), []);
  const leave = useCallback((e: React.PointerEvent) => { if (e.pointerType === 'mouse') hide(); }, [hide]);
  const open = tip !== null;
  useEffect(() => {
    if (!open) return;
    window.addEventListener('pointerdown', hide, true);
    return () => window.removeEventListener('pointerdown', hide, true);
  }, [open, hide]);
  const bind = useCallback(
    (content: Tip) => ({
      onPointerMove: (e: React.PointerEvent) => show(content, e.clientX, e.clientY),
      onPointerDown: (e: React.PointerEvent) => show(content, e.clientX, e.clientY),
      onPointerLeave: leave,
      onFocus: (e: React.FocusEvent) => {
        const box = e.currentTarget.getBoundingClientRect();
        show(content, box.left + box.width / 2, box.top + box.height / 2);
      },
      onBlur: hide,
    }),
    [show, hide, leave],
  );
  return { bind, show, hide, leave, node: tip && <TipBox {...tip} /> };
}

function TipBox({ title, lines, x, y }: Tip & { x: number; y: number }) {
  const left = x > window.innerWidth / 2;
  const above = y > window.innerHeight / 2;
  return (
    <div
      role="status"
      className="pointer-events-none fixed z-50 max-w-[260px] rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      style={{
        left: x,
        top: y,
        transform: `translate(${left ? 'calc(-100% - 12px)' : '12px'}, ${above ? 'calc(-100% - 12px)' : '12px'})`,
      }}
    >
      <div className="text-sm font-medium">{title}</div>
      {lines?.filter(Boolean).map((line, i) => <div key={i} className="text-[var(--viz-ink-2)]">{line}</div>)}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-1 pb-2 text-xs text-[var(--viz-ink-2)]">
      {items.map(({ label, color }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** A chart too detailed to shrink scrolls inside its own box. */
export function ScrollBox({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}
