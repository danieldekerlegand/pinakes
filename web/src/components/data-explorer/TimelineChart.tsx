import { useMemo } from 'react';
import { scaleLinear } from 'd3';
import { timeTicks } from '@/lib/time-ticks';
import { formatYear } from '@/lib/data-explorer/format-year';
import type { TimelineModel, View } from '@/lib/data-explorer/models';
import { useTip, useWidth } from './chart';

const ROW = 24;
const NOW = new Date().getFullYear();

const tick = (y: number) => (y === 0 ? '1 CE' : formatYear(y));

export function TimelineChart({ view }: { view: View<TimelineModel> }) {
  const { rows } = view.model;
  const [ref, width] = useWidth();
  const { bind, node: tip } = useTip();
  const label = width < 640 ? 104 : 220;

  const x = useMemo(() => {
    const first = Math.min(...rows.map((r) => r.start));
    const last = Math.max(...rows.map((r) => r.end ?? NOW));
    return scaleLinear().domain([first, last]).range([label + 8, Math.max(label + 60, width - 16)]);
  }, [rows, width, label]);
  const ticks = timeTicks(x, width < 640 ? 52 : 90);

  return (
    <div ref={ref} className="text-xs">
      {width > 0 && (
        <>
          <div className="sticky top-0 z-10 h-6 border-b border-border bg-[var(--viz-surface)]" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} className="absolute top-1 -translate-x-1/2 whitespace-nowrap text-[var(--viz-ink-2)]" style={{ left: Math.min(x(t), width - 28) }}>
                {tick(t)}
              </span>
            ))}
          </div>
          <div className="relative">
            <div aria-hidden="true">
              {ticks.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-[var(--viz-grid)]" style={{ left: x(t) }} />)}
            </div>
            <ul className="relative">
              {rows.map((row) => {
                const moment = row.end === row.start;
                const when = moment
                  ? formatYear(row.start)
                  : `${formatYear(row.start)} to ${row.end === null ? 'no recorded end' : formatYear(row.end)}`;
                const left = x(row.start);
                return (
                  <li
                    key={row.id}
                    data-mark
                    tabIndex={0}
                    aria-label={`${row.label}, ${when}`}
                    className="group relative rounded outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-[var(--viz-ink)]"
                    style={{ height: ROW }}
                    {...bind({ title: row.label, lines: [when, row.detail] })}
                  >
                    <span className="absolute left-0 truncate pr-2 text-right leading-6" style={{ width: label }}>{row.label}</span>
                    {moment && !row.events ? (
                      <span className="absolute top-2 h-2 w-2 -translate-x-1/2 rounded-full bg-[var(--viz-mark)]" style={{ left }} />
                    ) : (
                      <span
                        className="absolute top-[7px] h-2.5 min-w-[3px] rounded-sm"
                        style={{
                          left,
                          width: x(row.end ?? NOW) - left,
                          background: row.end === null
                            ? 'linear-gradient(to right, var(--viz-mark), transparent)'
                            : row.events ? 'var(--viz-seq-2)' : 'var(--viz-mark)',
                        }}
                      />
                    )}
                    {row.events?.map((event, i) => (
                      <span
                        key={i}
                        className="absolute top-1.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[var(--viz-surface)] bg-[var(--viz-mark)]"
                        style={{ left: x(event.year) }}
                        onPointerMove={(e) => { e.stopPropagation(); bind({ title: `${row.label}, ${formatYear(event.year)}`, lines: [event.label] }).onPointerMove(e); }}
                      />
                    ))}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
      {tip}
    </div>
  );
}
