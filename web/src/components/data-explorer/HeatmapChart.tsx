import type { HeatmapModel, View } from '@/lib/data-explorer/models';
import { count, ScrollBox, useTip, withUnit } from './chart';

const STEPS = 7;

/** A real table, shaded: the numbers are there for anyone who cannot use the colour. */
export function HeatmapChart({ view }: { view: View<HeatmapModel> }) {
  const { rows, columns, cells, rowTitle, columnTitle } = view.model;
  const { bind, node: tip } = useTip();
  const largest = Math.max(...cells.flat());
  const total = cells.flat().reduce((sum, v) => sum + v, 0);
  // Counts are lopsided, so shade by square root; the scale below shows the real values.
  const step = (value: number) => (value === 0 ? 0 : Math.max(1, Math.ceil(Math.sqrt(value / largest) * STEPS)));

  return (
    <div>
      <ScrollBox>
        <table className="w-full min-w-[560px] table-fixed border-separate border-spacing-[2px] text-xs">
          <caption className="sr-only">{view.caption}</caption>
          <thead>
            <tr>
              <td className="w-28" />
              <th colSpan={columns.length} scope="colgroup" className="pb-1 text-left font-medium text-[var(--viz-ink-2)]">{columnTitle}</th>
            </tr>
            <tr>
              <th scope="col" className="pb-1 pr-2 text-right font-medium text-[var(--viz-ink-2)]">{rowTitle}</th>
              {columns.map((c) => <th key={c} scope="col" className="px-1 pb-1 text-left font-normal capitalize">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r}>
                <th scope="row" className="pr-2 text-right font-normal">{r}</th>
                {columns.map((c, j) => {
                  const value = cells[i][j];
                  const s = step(value);
                  return (
                    <td
                      key={c}
                      data-mark
                      className="h-11 rounded-[3px] px-2 tabular-nums"
                      style={{ background: s ? `var(--viz-seq-${s})` : 'var(--viz-seq-0)', color: s ? `var(--viz-on-seq-${s})` : 'var(--viz-ink-2)' }}
                      {...bind({ title: withUnit(value, view.unit), lines: [`${rowTitle}: ${r}`, `${columnTitle}: ${c}`, `${((100 * value) / total).toFixed(1)}% of the total`] })}
                    >
                      {count(value)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      <div className="flex items-center gap-2 pt-3 text-xs text-[var(--viz-ink-2)]">
        <span>1</span>
        <span className="flex" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => <span key={i} className="h-2.5 w-6" style={{ background: `var(--viz-seq-${i + 1})` }} />)}
        </span>
        <span>{withUnit(largest, view.unit)}</span>
      </div>
      {tip}
    </div>
  );
}
