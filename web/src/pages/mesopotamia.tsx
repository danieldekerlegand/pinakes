import { LoadFailed } from "@/components/shared/LoadFailed";
import { Suspense, lazy, useMemo, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { LaneTimeline, groupSpans } from '@/components/visualizations/LaneTimeline';
import { formatYear } from '@/lib/data-explorer/format-year';
import { recordPath } from '@/lib/record';

const PlacesMap = lazy(() => import('@/components/shared/PlacesMap'));

type Settlement = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  type: string;
  foundedYear: number | null;
  abandonedYear: number | null;
  peakPopulation: number | null;
  notableFeatures: string[];
  modernName: string;
};
type EmpireEvent = { id: string; empireId: string; empireName: string; year: number; eventType: string; ruler: string; description: string };

const POWERS = [
  'sumerian-city-states', 'akkadian-empire', 'ur-third-dynasty', 'old-babylonian', 'kassite-babylonia',
  'middle-assyrian', 'neo-assyrian', 'neo-babylonian', 'persian-achaemenid',
];
const EVENT_NAMES: Record<string, string> = { founding: 'Begins', peak_extent: 'At its height', fall: 'Ends' };
const sentence = (text: string) => (text ? text[0].toUpperCase() + text.slice(1).replace(/-/g, ' ') : '');

const PHONE = window.matchMedia('(max-width: 639px)');
const watchPhone = (changed: () => void) => { PHONE.addEventListener('change', changed); return () => PHONE.removeEventListener('change', changed); };

type Power = { id: string; name: string; from: number; to: number; events: EmpireEvent[] };

/** Each power on one scale of years, with what is recorded of the chosen one beneath it. */
function Powers({ powers }: { powers: Power[] }) {
  const [open, setOpen] = useState<string | null>('akkadian-empire');
  const [first, last] = [Math.min(...powers.map((p) => p.from)), Math.max(...powers.map((p) => p.to))];
  const at = (year: number) => `${((year - first) / (last - first)) * 100}%`;
  const phone = useSyncExternalStore(watchPhone, () => PHONE.matches);
  const ticks = (phone ? [-3500, -2500, -1500, -500] : [-3500, -3000, -2500, -2000, -1500, -1000, -500]).filter((year) => year >= first && year <= last);
  return (
    <div className="mt-4 sm:grid sm:grid-cols-[11rem_1fr]">
      <div className="relative h-6 text-xs text-muted-foreground sm:col-start-2" aria-hidden="true">
        {ticks.map((year) => <span key={year} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0" style={{ left: at(year) }}>{formatYear(year)}</span>)}
      </div>
      <ul className="border-t sm:col-span-2">
        {powers.map((power) => {
          const shown = open === power.id;
          return (
            <li key={power.id} className="border-b">
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? null : power.id)}
                className="grid w-full items-center gap-x-0 gap-y-1.5 py-2.5 text-left hover:bg-accent sm:grid-cols-[11rem_1fr]"
                data-testid={`power-${power.id}`}
              >
                <span className="flex items-baseline justify-between gap-3 pr-3">
                  <span className="flex items-center gap-1.5 text-sm font-medium"><ChevronRight className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${shown ? "rotate-90" : ""}`} aria-hidden="true" />{power.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums sm:hidden">{formatYear(power.from)} to {formatYear(power.to)}</span>
                </span>
                <span className="relative block h-5" aria-hidden="true">
                  {ticks.map((year) => <span key={year} className="absolute inset-y-0 w-px bg-border" style={{ left: at(year) }} />)}
                  <span className={`absolute inset-y-0 rounded ${shown ? 'bg-highlight' : 'bg-primary'}`} style={{ left: at(power.from), right: `calc(100% - ${at(power.to)})` }} />
                  <span
                    className="absolute whitespace-nowrap bg-background px-2 text-xs leading-5 text-muted-foreground tabular-nums max-sm:hidden"
                    style={power.to < (first + last) / 2 ? { left: at(power.to) } : { right: `calc(100% - ${at(power.from)})` }}
                  >
                    {formatYear(power.from)} to {formatYear(power.to)}
                  </span>
                </span>
              </button>
              {shown && (
                <ol className="space-y-3 pb-4 pt-1 sm:pl-44">
                  {power.events.map((event) => (
                    <li key={event.id} className="max-w-[65ch] text-sm">
                      <p className="text-muted-foreground"><span className="font-medium text-foreground">{formatYear(event.year)}</span> · {EVENT_NAMES[event.eventType] ?? sentence(event.eventType)}{event.ruler && ` · ${event.ruler}`}</p>
                      <p>{event.description}</p>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function MesopotamiaPage() {
  const cities = useQuery<{ settlements: Settlement[] }>({ queryKey: ['/api/settlements?region=Mesopotamia'] });
  const empires = useQuery<{ events: EmpireEvent[] }>({ queryKey: ['/api/empires-timeline?year_start=-4000&year_end=-330'] });
  const [chosen, setChosen] = useState<string | null>(null);

  const powers = useMemo(() => {
    const events = Map.groupBy(empires.data?.events ?? [], ({ empireId }) => empireId);
    return POWERS.flatMap((id): Power[] => {
      const mine = [...(events.get(id) ?? [])].sort((a, b) => a.year - b.year);
      return mine.length < 2 ? [] : [{ id, name: mine[0].empireName, from: mine[0].year, to: mine[mine.length - 1].year, events: mine }];
    }).sort((a, b) => a.from - b.from);
  }, [empires.data]);

  // Some cities are recorded twice, once under each spelling of their civilization
  const places = useMemo(() => {
    const byName = new Map<string, Settlement>();
    for (const city of cities.data?.settlements ?? []) if (!byName.has(city.name)) byName.set(city.name, city);
    return [...byName.values()].sort((a, b) => (a.foundedYear ?? Infinity) - (b.foundedYear ?? Infinity));
  }, [cities.data]);
  const pins = useMemo(() => places.map(({ id, name, latitude, longitude }) => ({ id, name, at: [latitude, longitude] as [number, number] })), [places]);
  const lives = useMemo(
    () => groupSpans(places.flatMap((city) => (city.foundedYear === null ? [] : [{
      id: city.id, name: city.name, group: sentence(city.type), start: city.foundedYear, end: city.abandonedYear, href: recordPath('settlement', city.id),
    }]))),
    [places],
  );
  const city = places.find(({ id }) => id === chosen) ?? places.find(({ id }) => id === 'uruk-city') ?? places[0];

  if (cities.isError || empires.isError) {
    return (
      <LoadFailed page what="The cities and empires" retry={() => { void cities.refetch(); void empires.refetch(); }} />
    );
  }

  if (cities.data && empires.data && (!city || powers.length === 0)) {
    return (
      <div className="page" data-testid="mesopotamia">
        <h1 className="text-3xl sm:text-4xl">Mesopotamia</h1>
        <p className="mt-3 text-lg text-muted-foreground">{city ? 'None of its empires is' : powers.length > 0 ? 'None of its cities is' : 'None of its cities and empires is'} on record yet.</p>
      </div>
    );
  }

  return (
    <div className="page space-y-12" data-testid="mesopotamia">
      <header>
        <h1 className="text-3xl sm:text-4xl">Mesopotamia</h1>
        <p className="mt-3 max-w-[65ch] text-lg text-muted-foreground">
          {city && powers.length > 0
            ? `Between the Tigris and the Euphrates, ${powers.length === 9 ? 'nine' : powers.length} powers rose and fell over three thousand years, some of them side by side. Here they are, with ${places.length} cities of the land.`
            : <span role="status">Loading the cities and empires…</span>}
        </p>
      </header>

      <section>
        <h2 className="text-2xl">Who ruled, and when</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose one to read how it began and ended.</p>
        {powers.length > 0 ? <Powers powers={powers} /> : <div className="mt-4 h-96 animate-pulse rounded-lg bg-muted" />}
      </section>

      <section>
        <h2 className="text-2xl">The cities</h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <div className="h-[340px] overflow-hidden rounded-lg border sm:h-[440px]" data-testid="city-map">
            {city && <Suspense fallback={null}><PlacesMap places={pins} chosen={city.id} onChoose={setChosen} /></Suspense>}
          </div>
          {city && (
            <div data-testid="city">
              <label className="text-sm text-muted-foreground" htmlFor="city">Choose a city, here or on the map</label>
              <select id="city" value={city.id} onChange={(e) => setChosen(e.target.value)} className="mt-1 block h-11 w-full rounded-md border border-input bg-background px-3 text-base">
                {[...places].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
              <h3 className="mt-6 text-xl">{city.name}</h3>
              <p className="mt-1 text-muted-foreground">
                {[
                  sentence(city.type),
                  city.foundedYear !== null && `founded about ${formatYear(city.foundedYear)}`,
                  city.abandonedYear !== null && `left about ${formatYear(city.abandonedYear)}`,
                ].filter(Boolean).join(', ')}
              </p>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                {city.peakPopulation ? <><dt className="text-muted-foreground">Most people</dt><dd>about {city.peakPopulation.toLocaleString('en')}</dd></> : null}
                {city.modernName && <><dt className="text-muted-foreground">Today</dt><dd>{city.modernName}</dd></>}
                {city.notableFeatures.length > 0 && <><dt className="text-muted-foreground">Known for</dt><dd>{city.notableFeatures.join(', ')}</dd></>}
              </dl>
              <Link href={recordPath('settlement', city.id)} className="mt-5 inline-block font-medium text-primary underline underline-offset-4">Read the full record of {city.name}</Link>
            </div>
          )}
        </div>
      </section>

      <section>
        <h2 className="text-2xl">How long they were lived in</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">From the founding of each city to its end. A bar that fades has no recorded end.</p>
        {lives.length > 0 && <div data-testid="city-lives"><LaneTimeline groups={lives} /></div>}
      </section>
    </div>
  );
}
