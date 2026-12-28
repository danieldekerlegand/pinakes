import { useMemo, useState } from 'react';
import { ticks } from 'd3';
import { ChevronLeft, ChevronRight, Pause, Play, Settings2, X } from 'lucide-react';
import { formatYear } from '@/lib/data-explorer/format-year';
import { Button } from '../../ui/button';
import type { useTimeSlider } from '../hooks/useTimeSlider';
import { MapPopover } from './MapPopover';

export type Period = { start: number | null; end: number | null };

const BINS = 120;
const SPEEDS = [50, 100, 250, 500];
const STEPS = [10, 25, 50, 100, 500];

const epoch = (year: number) =>
  year < -3300 ? 'Prehistory' : year < -1200 ? 'Bronze Age' : year < -500 ? 'Iron Age' : year < 500 ? 'Classical'
    : year < 1500 ? 'Medieval' : year < 1800 ? 'Early modern' : 'Modern';

/** The first year anything on the map begins, to the thousand below, and never after the year on show. */
export function firstYear(periods: Period[], currentYear: number, minYear: number): number {
  const starts = periods.flatMap(({ start }) => (start === null ? [] : [start]));
  const first = starts.reduce((a, b) => Math.min(a, b), starts.length > 0 ? Infinity : -3000);
  return Math.max(minYear, Math.min(Math.floor(first / 1000) * 1000, currentYear));
}

/** How many records are on the map in each stretch of time. */
export function recordsOver(periods: Period[], first: number, last: number, bins = BINS): number[] {
  const count = new Array<number>(bins + 1).fill(0);
  const bin = (year: number) => Math.max(0, Math.min(bins - 1, Math.floor(((year - first) / (last - first)) * bins)));
  for (const { start, end } of periods) {
    if ((start === null && end === null) || (end !== null && end < first)) continue;
    count[start === null ? 0 : bin(start)] += 1;
    count[bin(end ?? last) + 1] -= 1;
  }
  let sum = 0;
  return count.slice(0, bins).map((change) => (sum += change));
}

interface TimeSliderProps {
  time: ReturnType<typeof useTimeSlider>;
  /** The years of everything the visible layers hold. */
  periods: Period[];
}

/** The year the map shows: play it, drag it or step it. The bars say how much is recorded when. */
export function TimeSlider({ time, periods }: TimeSliderProps) {
  const { currentYear, isPlaying, activeNarration, state: { minYear, maxYear, playbackSpeed, stepSize } } = time;
  const [open, setOpen] = useState(false);
  const earliest = useMemo(() => firstYear(periods, maxYear, minYear), [periods, minYear, maxYear]);
  const first = Math.min(earliest, currentYear);
  const bars = useMemo(() => recordsOver(periods, first, maxYear), [periods, first, maxYear]);
  // The thousands of languages recorded only for today would flatten every earlier century, so the last bar is cut
  const most = Math.sqrt(Math.max(1, ...bars.slice(0, -1)));
  const height = (n: number) => Math.min(1, Math.sqrt(n) / most);
  const at = (year: number) => ((year - first) / (maxYear - first)) * 100;
  // Far enough apart for their names on a phone
  const marks = ticks(first, maxYear, 5).reduce<number[]>((kept, year) => (kept.length > 0 && at(year) - at(kept[kept.length - 1]) < 19 ? kept : [...kept, year]), []);

  return (
    <div
      role="region"
      aria-label="Time navigation controls"
      className="absolute bottom-4 left-1/2 z-[1000] w-full max-w-4xl -translate-x-1/2 rounded-lg border bg-card px-3 py-2 shadow-lg low:py-0.5"
    >
      {activeNarration && (
        <div role="status" data-testid="narration-card" className="mb-2 flex items-start gap-2 border-b pb-2 text-sm">
          <p className="flex-1">
            <span className="font-semibold">{formatYear(activeNarration.year)}: {activeNarration.title}.</span>{' '}
            <span className="text-muted-foreground">{activeNarration.description}</span>
          </p>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={time.dismissNarration} aria-label="Dismiss caption">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
        <Button className="h-10 w-10 shrink-0 rounded-full p-0" onClick={() => time.toggle(earliest)} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause' : 'Play'}>
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </Button>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" className="h-8 w-6 p-0" onClick={time.stepBackward} disabled={currentYear <= minYear} aria-label={`Back ${stepSize} years`} title={`Back ${stepSize} years`}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="w-24 text-center">
            <div className="whitespace-nowrap font-serif text-xl font-semibold leading-tight tabular-nums">{formatYear(currentYear)}</div>
            <div className="text-xs leading-tight text-muted-foreground">{epoch(currentYear)}</div>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-6 p-0" onClick={time.stepForward} disabled={currentYear >= maxYear} aria-label={`Forward ${stepSize} years`} title={`Forward ${stepSize} years`}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
          <div className="relative h-9">
            <svg viewBox={`0 0 ${BINS} 1`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-7 w-full" aria-hidden="true">
              {bars.map((n, i) => (
                <rect
                  key={i}
                  x={i + 0.1}
                  width={0.8}
                  y={1 - height(n)}
                  height={height(n)}
                  className={(i / BINS) * 100 <= at(currentYear) ? 'fill-primary/60' : 'fill-muted-foreground/25'}
                />
              ))}
            </svg>
            <input
              type="range"
              className="time-range absolute inset-x-0 bottom-0"
              aria-label="Year"
              aria-valuetext={`${formatYear(currentYear)}, ${epoch(currentYear)}`}
              min={first}
              max={maxYear}
              step={1}
              value={currentYear}
              onChange={(event) => time.setCurrentYear(Number(event.target.value))}
            />
          </div>
          <div className="relative h-4 text-[11px] low:hidden text-muted-foreground" aria-hidden="true">
            {marks.map((year) => (
              <span
                key={year}
                className="absolute whitespace-nowrap"
                style={{ left: `${at(year)}%`, transform: `translateX(-${at(year) < 4 ? 0 : at(year) > 96 ? 100 : 50}%)` }}
              >
                {formatYear(year === 0 ? 1 : year)}
              </span>
            ))}
          </div>
        </div>
        <div className="ml-auto sm:ml-0">
          <MapPopover open={open} onOpenChange={setOpen} title="Playback" buttonClassName="h-8 w-8 border-0 p-0 shadow-none" button={<Settings2 className="h-4 w-4" />}>
            <Choice name="Years a second" options={SPEEDS} value={playbackSpeed} onChange={time.setPlaybackSpeed} />
            <Choice name="Years a step" options={STEPS} value={stepSize} onChange={time.setStepSize} />
          </MapPopover>
        </div>
      </div>
    </div>
  );
}

function Choice({ name, options, value, onChange }: { name: string; options: number[]; value: number; onChange: (value: number) => void }) {
  return (
    <fieldset className="p-1">
      <legend className="mb-1 text-xs font-medium text-muted-foreground">{name}</legend>
      <div className="flex gap-1">
        {options.map((option) => (
          <Button key={option} size="sm" variant={option === value ? 'default' : 'outline'} className="h-8 flex-1 px-2" aria-pressed={option === value} onClick={() => onChange(option)}>
            {option}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
