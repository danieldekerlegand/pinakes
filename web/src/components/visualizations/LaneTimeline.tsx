import { useMemo, useState } from 'react';
import { scaleLinear } from 'd3';
import { Link } from 'wouter';
import { useTip, useWidth } from '@/components/data-explorer/chart';
import { timeTicks } from '@/lib/time-ticks';
import { formatYear } from '@/lib/data-explorer/format-year';
import { packLanes } from '@/lib/pack-lanes';

export type Span = {
  id: string;
  name: string;
  group: string;
  start: number;
  /** null when none is recorded; the bar then fades towards today */
  end: number | null;
  /** It has not ended, so its bar is whole up to today */
  lasts?: boolean;
  /** Stands out from the rest */
  told?: boolean;
  lines?: (string | undefined)[];
  href?: string;
};
export type SpanGroup = { name: string; spans: Span[] };

export const NOT_RECORDED = 'Not recorded';
const LANE = 24;
const NOW = new Date().getFullYear();
/** Groups drawn before the reader asks for the rest */
const FIRST = 12;
/** Room for a name in the 12px type of the chart, wide letters included. */
const nameWidth = (name: string) => name.length * 6.6 + 18;

/** The largest group first, what has none last. */
export function groupSpans(spans: Span[]): SpanGroup[] {
  return Array.from(Map.groupBy(spans, ({ group }) => group), ([name, spans]) => ({ name, spans }))
    .sort((a, b) => Number(a.name === NOT_RECORDED) - Number(b.name === NOT_RECORDED) || b.spans.length - a.spans.length);
}

/** Every span named on or beside its bar, packed so that none covers another, under a scale of years that stays in view. */
export function LaneTimeline({ groups, onChoose, counts }: { groups: SpanGroup[]; onChoose?: (id: string) => void; /** How many there were at a time, drawn over the bars */ counts?: { year: number; count: number }[] }) {
  const [ref, width] = useWidth();
  const [all, setAll] = useState(false);
  const { bind, node: tip } = useTip();
  const x = useMemo(() => {
    const starts = groups.flatMap(({ spans }) => spans.map(({ start }) => start)).sort((a, b) => a - b);
    // One or two far older than the rest would leave the chart half empty: they start at its edge
    const usual = starts[Math.floor(starts.length * 0.02)];
    const from = NOW - usual < (NOW - starts[0]) * 0.75 ? usual : starts[0];
    return scaleLinear().domain([from, NOW]).clamp(true).range([12, Math.max(60, width - 12)]);
  }, [groups, width]);
  const ticks = timeTicks(x, width < 640 ? 60 : 100).filter((year) => x(year) < width - 70);
  const fullest = counts?.reduce((most, each) => (each.count > most.count ? each : most));
  const drawn = useMemo(() => (all ? groups : groups.slice(0, FIRST)).map(({ name, spans }) => {
    const bars = [...spans].sort((a, b) => a.start - b.start).map((span) => {
      const [left, right] = [x(span.start), Math.max(x(span.start) + 4, x(span.end ?? NOW))];
      const text = nameWidth(span.name);
      // A name goes in its bar, or after it, or before it where the window ends; where neither has room for all of it, the wider side
      const place = right - left >= text ? 'in' as const : right + text <= width || width - right > left ? 'after' as const : 'before' as const;
      return { span, left, right, place, room: place === 'in' ? undefined : place === 'after' ? width - right : left, from: place === 'before' ? left - text : left, to: place === 'after' ? right + text : right };
    });
    // On a phone one to a row, in order: packed, they read as in no order at all
    if (width < 640) return { name, count: spans.length, placed: bars.map((bar, lane) => ({ ...bar, lane })), lanes: bars.length };
    return { name, count: spans.length, ...packLanes(bars) };
  }), [groups, all, x, width]);

  return (
    <div ref={ref} className="text-xs">
      {width > 0 && groups.length > 0 && (
        <>
          {groups.length > 5 && (
            <label className="mb-3 flex w-fit items-center gap-2 text-sm">Go to
              <select value="" onChange={(event) => {
                const wanted = Number(event.target.value);
                if (wanted >= FIRST) setAll(true);
                requestAnimationFrame(() => requestAnimationFrame(() => ref.current?.querySelector(`[data-group="${wanted}"]`)?.scrollIntoView({ block: 'start' })));
              }} className="h-11 max-w-[16rem] rounded-md border border-input bg-card px-3">
                <option value="" disabled>a group</option>
                {groups.map(({ name, spans }, i) => <option key={name} value={i}>{name} ({spans.length})</option>)}
              </select>
            </label>
          )}
          <div className="sticky top-0 z-10 h-7 border-b bg-background" aria-hidden="true">
            {ticks.map((year) => <span key={year} className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap text-muted-foreground first:-ml-3 first:translate-x-0" style={{ left: x(year) }}>{year === 0 ? '1 CE' : formatYear(year)}</span>)}
            <span className="absolute right-3 top-1.5 text-muted-foreground">Today</span>
          </div>
          <div className="relative">
            <div aria-hidden="true">{ticks.map((year) => <span key={year} className="absolute inset-y-0 w-px bg-border" style={{ left: x(year) }} />)}</div>
            {counts && fullest && (
              <div className="relative h-24 border-b" role="img" aria-label={`How many there were at one time: the most, ${fullest.count}, around ${formatYear(fullest.year || 1)}`}>
                <span className="absolute left-3 top-2 text-sm text-muted-foreground">How many at one time</span>
                {counts.filter(({ year }) => year >= x.domain()[0]).map(({ year, count }) => (
                  <span key={year} className={`absolute bottom-0 ${year === fullest.year ? 'bg-highlight' : 'bg-primary/45'}`} style={{ left: x(year), width: Math.max(1, x(year + 100) - x(year) - 1), height: (count / fullest.count) * 64 }} />
                ))}
                <span className="absolute -translate-x-1/2 text-sm font-semibold text-highlight" style={{ left: x(fullest.year + 50), bottom: 66 }}>{fullest.count}</span>
              </div>
            )}
            {drawn.map(({ name, count, placed, lanes }, i) => (
              <section key={name} data-group={i} className="relative scroll-mt-7 border-b py-3">
                <h2 className="relative mb-1 inline-block bg-background pr-2 text-base">{name}{groups.length > FIRST && <span className="ml-2 font-sans text-xs text-muted-foreground">{count}</span>}</h2>
                <ul className="relative" style={{ height: lanes * LANE }}>
                  {placed.map(({ span, left, right, place, room, lane }) => {
                    const when = `${formatYear(span.start)} to ${span.end !== null ? formatYear(span.end) : span.lasts ? 'today' : 'no recorded end'}`;
                    const { onPointerDown: _tap, ...hover } = bind({ title: span.name, lines: [when, ...(span.lines ?? [])] });
                    const mark = {
                      'data-mark': true, 'aria-label': `${span.name}, ${when}`, ...hover,
                      className: 'group block h-5 w-full rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                      children: (
                        <>
                          <span className="block h-full rounded" style={{ background: span.end === null && !span.lasts ? `linear-gradient(to right, var(--${span.told ? 'highlight' : 'primary'}) 60%, transparent)` : `var(--${span.told ? 'highlight' : 'primary'})` }} />
                          <span style={{ maxWidth: room }} className={`absolute top-0 truncate px-1.5 leading-5 group-hover:underline ${place === 'in' ? 'left-0 text-primary-foreground' : place === 'after' ? 'left-full text-foreground' : 'right-full text-foreground'}`}>{span.start < x.domain()[0] && '‹ '}{span.name}</span>
                        </>
                      ),
                    };
                    return (
                      <li key={span.id} className="absolute" style={{ left, top: lane * LANE, width: right - left }}>
                        {span.href ? <Link href={span.href} {...mark} /> : <button type="button" onClick={() => onChoose?.(span.id)} {...mark} />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          {!all && groups.length > FIRST && (
            <button type="button" onClick={() => setAll(true)} className="mt-4 text-sm text-primary hover:underline">Show {(groups.length - FIRST).toLocaleString('en')} more groups</button>
          )}
        </>
      )}
      {tip}
    </div>
  );
}
