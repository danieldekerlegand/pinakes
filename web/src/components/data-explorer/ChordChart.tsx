import { useMemo, useState } from 'react';
import { arc, chord, descending, ribbon, type Chord, type ChordGroup } from 'd3';
import type { ChordModel, View } from '@/lib/data-explorer/models';
import { entityColor, rankBy, ScrollBox, useTip, useWidth, withUnit } from './chart';

const LABEL_SPACE = 110;

export function ChordChart({ view }: { view: View<ChordModel> }) {
  const { names, matrix } = view.model;
  const [ref, available] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { bind, node: tip } = useTip();
  // Labels need about 15px of circumference each.
  const size = Math.max(Math.min(available, 720), 2 * LABEL_SPACE + (names.length * 15) / Math.PI);
  const radius = size / 2 - LABEL_SPACE;

  const { chords, ranks } = useMemo(() => {
    const chords = chord().padAngle(Math.min(0.04, 1 / names.length)).sortSubgroups(descending)(matrix);
    return { chords, ranks: rankBy(new Map(chords.groups.map((g) => [names[g.index], g.value]))) };
  }, [names, matrix]);

  const color = (index: number) => entityColor(ranks.get(names[index]) ?? -1);
  const arcPath = arc<ChordGroup>().innerRadius(radius).outerRadius(radius + 10).cornerRadius(2);
  const ribbonPath = ribbon<Chord, Chord['source']>().radius(radius - 2);
  // A ribbon takes the colour of the larger group it touches.
  const lead = (c: Chord) =>
    ranks.get(names[c.source.index])! <= ranks.get(names[c.target.index])! ? c.source.index : c.target.index;

  return (
    <div ref={ref}>
      {available > 0 && (
        <ScrollBox>
          <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} className="mx-auto block" role="group" aria-label={`Chord diagram: ${view.caption}`}>
            {chords.map((c) => {
              const [a, b] = [names[c.source.index], names[c.target.index]];
              const on = active === null || c.source.index === active || c.target.index === active;
              return (
                <path
                  key={`${c.source.index}|${c.target.index}`}
                  data-mark
                  d={ribbonPath(c) as unknown as string}
                  fill={color(lead(c))}
                  fillOpacity={on ? (active === null ? 0.45 : 0.75) : 0.06}
                  {...bind({ title: a === b ? `Within ${a}` : `${a} and ${b}`, lines: [withUnit(c.source.value, view.unit)] })}
                />
              );
            })}
            {chords.groups.map((g) => {
              const name = names[g.index];
              const angle = (g.startAngle + g.endAngle) / 2;
              const flip = angle > Math.PI;
              const events = bind({ title: name, lines: [withUnit(g.value, view.unit)] });
              return (
                <g
                  key={name}
                  tabIndex={0}
                  role="img"
                  aria-label={`${name}, ${withUnit(g.value, view.unit)}`}
                  className="outline-none focus-visible:[&>path]:stroke-[var(--viz-ink)]"
                  {...events}
                  onPointerEnter={() => setActive(g.index)}
                  onPointerLeave={(e) => { setActive(null); events.onPointerLeave(e); }}
                  onFocus={(e) => { setActive(g.index); events.onFocus(e); }}
                  onBlur={() => { setActive(null); events.onBlur(); }}
                >
                  <path d={arcPath(g) ?? undefined} fill={color(g.index)} strokeWidth={2} />
                  <text
                    transform={`rotate(${(angle * 180) / Math.PI - 90}) translate(${radius + 16}) ${flip ? 'rotate(180)' : ''}`}
                    textAnchor={flip ? 'end' : 'start'}
                    dy="0.35em"
                    className="fill-[var(--viz-ink)] text-xs"
                  >
                    {name.length > 17 ? `${name.slice(0, 16)}…` : name}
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
