import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import type { Language } from '@contracts/types';
import { SharedWords } from '@/components/SharedWords';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { LanguageSet } from '@/components/shared/LanguageSet';
import { Button } from '@/components/ui/button';
import { languageName } from '@/lib/language-name';
import { prefersStill } from '@/hooks/use-motion';
import { recordPath } from '@/lib/record';

const KINDS = {
  vocabulary: ['Words', 'By how their basic words sound: 0 is no more alike than chance, 100 the same.'],
  phonological: ['Sounds', 'By the sounds they use: 0 is none in common, 100 all.'],
  grammatical: ['Grammar', 'By how their sentences work: 0 is nothing in common, 100 everything.'],
  combined: ['All together', 'By words, sounds and grammar at once, as far as each is recorded.'],
} as const;
type Kind = keyof typeof KINDS;
type Near = { nearestLanguages: { language: { id: string; name: string }; distance: number }[] };
const MOST = 8;
const NEAREST = 15;

/** The distance the service gives, turned about: 100 the same, and 0 for all that is no nearer than chance. */
const alike = (distance: number) => Math.max(0, Math.round((1 - distance) * 100));

/** The pair in the address, as in `pair=eng-deu`. */
function asked(): [string, string] {
  const [first, second] = new URLSearchParams(window.location.search).get('pair')?.split('-') ?? [];
  return first && second && first !== second ? [first, second] : ['eng', 'deu'];
}

/** Which languages stand nearest to one, and how near each of a few stands to the others. */
export default function LinguisticDistanceAnalyzer() {
  const [centre, setCentre] = useState('eng');
  const [kind, setKind] = useState<Kind>('vocabulary');
  const [pair, setPair] = useState(asked);
  const share = (next: [string, string]) => {
    setPair(next);
    const address = new URLSearchParams(window.location.search);
    address.set('pair', next.join('-'));
    window.history.replaceState(null, '', `?${address}`);
  };
  const compare = (first: string, second: string) => {
    share([first, second]);
    document.getElementById('shared')?.scrollIntoView({ behavior: prefersStill() ? 'auto' : 'smooth' });
  };
  const [chosen, setChosen] = useState(['eng', 'deu', 'nld', 'swe', 'fra', 'ita', 'spa', 'rus']);
  const { data: available } = useQuery<{ languages: Language[] }>({ queryKey: ['/api/linguistic-distance/available-languages'] });
  const near = useQuery<Near>({
    queryKey: ['/api/linguistic-distance/enhanced/nearest', centre, kind],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/linguistic-distance/enhanced/nearest/${centre}?mode=${kind}&phoneticMode=asjp&k=${NEAREST}`, { signal });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });
  const grid = useQuery<{ matrix: number[][]; languages: { id: string }[] }>({
    queryKey: ['/api/linguistic-distance/matrix', chosen],
    staleTime: Infinity,
    placeholderData: (before) => before,
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/linguistic-distance/matrix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ languageIds: chosen, metric: 'ldnd', phoneticMode: 'asjp' }), signal });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });

  const choices = useMemo(() => (available?.languages ?? []).map(({ id, name }) => ({ id, name: languageName(id, name) })).sort((a, b) => a.name.localeCompare(b.name)), [available]);
  const name = (id: string) => choices.find((choice) => choice.id === id)?.name ?? languageName(id);
  const nearest = near.data?.nearestLanguages.map(({ language, distance }) => ({ id: language.id, name: languageName(language.id, language.name), score: alike(distance) })) ?? [];
  // Near ones score low by words, so the scale ends just past the nearest
  const full = [20, 40, 60, 80].find((end) => nearest.every(({ score }) => score <= end)) ?? 100;
  const ids = grid.data?.languages.map(({ id }) => id) ?? [];
  const scores = grid.data?.matrix.map((row) => row.map(alike)) ?? [];
  const nearestPair = Math.max(1, ...scores.flatMap((row, i) => row.filter((_, j) => j !== i)));
  const failed = (retry: () => void) => (
    <div className="mt-6 space-y-4" role="alert">
      <p>The distances could not be worked out.</p>
      <Button variant="outline" onClick={retry}>Try again</Button>
    </div>
  );

  return (
    <div className="page" data-testid="distance">
      <h1 className="text-3xl sm:text-4xl">Which languages are nearest?</h1>
      <p className="mt-2 max-w-[65ch] text-muted-foreground">Languages can be near because they share an ancestor, or because their speakers have long been neighbors. Compare by words, sounds or grammar and the neighbors change.</p>

      <section className="mt-8">
        <h2 className="text-2xl">Nearest to {name(centre)}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="w-60 max-w-full"><LanguagePicker label="Language" languages={choices} fallback={name(centre)} value={centre} onChange={setCentre} /></div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Compare by">
            {(Object.keys(KINDS) as Kind[]).map((key) => <Button key={key} variant={key === kind ? 'default' : 'outline'} className="min-h-11" aria-pressed={key === kind} onClick={() => setKind(key)}>{KINDS[key][0]}</Button>)}
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{KINDS[kind][1]}{choices.length > 0 && kind === 'vocabulary' && ` Only the ${choices.length} languages with a word list are compared.`}{nearest.length > 0 && full < 100 && ` Even the nearest score low, so the bars are drawn on a scale that stops at ${full}.`}</p>
        {near.error ? failed(() => void near.refetch()) : near.isPending ? (
          <div className="mt-4 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Working out the distances" />
        ) : nearest.length === 0 ? <p className="mt-6">Nothing is on record to compare {name(centre)} by.</p> : (
          <>
          <div className="mt-4 grid grid-cols-[7.5rem_1fr_2rem] gap-3 text-xs text-muted-foreground sm:grid-cols-[12rem_1fr_2rem]" aria-hidden="true"><span /><span className="flex justify-between"><span>0</span><span>{full / 2}</span><span>{full < 100 ? `${full} of 100` : full}</span></span></div>
          <ol data-testid="nearest">
            {nearest.map(({ id, name, score }) => (
              <li key={id} className="grid min-h-9 grid-cols-[7.5rem_1fr_2rem] items-center gap-3 sm:grid-cols-[12rem_1fr_2rem]">
                <Link href={recordPath('language', id)} className="truncate py-1.5 underline-offset-4 hover:text-primary hover:underline">{name}</Link>
                <span className="h-3" aria-hidden="true"><span className="block h-full rounded-r bg-primary" style={{ width: `${(score / full) * 100}%`, minWidth: 2 }} /></span>
                <button type="button" onClick={() => compare(centre, id)} aria-label={`${score}: what ${name} shares`} title="See what they share" className="min-h-9 rounded text-right text-sm tabular-nums underline decoration-dotted underline-offset-4 hover:text-primary">{score}</button>
              </li>
            ))}
          </ol>
          </>
        )}
      </section>

      <SharedWords languages={choices} pair={pair} onPair={share} />

      <section className="mt-12">
        <h2 className="text-2xl">Each against each</h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">By their words. The darker, the nearer. Choose a pair to see what they share.</p>
        <LanguageSet languages={choices} chosen={chosen} most={MOST} onChange={setChosen} />
        {grid.error ? failed(() => void grid.refetch()) : grid.isPending ? (
          <div className="mt-4 h-80 animate-pulse rounded-lg bg-muted" role="status" aria-label="Working out the distances" />
        ) : (
          <div className="relative mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Table of how near each is to each">
            <table className="border-separate border-spacing-0.5 text-sm" data-testid="distance-grid">
              <thead><tr><td />{ids.map((id) => <th key={id} scope="col" className="h-24 w-14 min-w-14 max-w-14 px-1 pb-1 align-bottom font-normal"><span className="inline-block max-h-24 truncate [writing-mode:vertical-rl] rotate-180">{name(id)}</span></th>)}</tr></thead>
              <tbody>
                {scores.map((row, i) => (
                  <tr key={ids[i]}>
                    <th scope="row" className="sticky left-0 z-10 max-w-32 truncate bg-background pr-3 text-left font-normal">{name(ids[i])}</th>
                    {row.map((score, j) => {
                      const share = score / nearestPair;
                      return i === j ? <td key={ids[j]} className="h-11 rounded bg-muted"><span className="sr-only">the same</span></td> : (
                        <td key={ids[j]} title={`${name(ids[i])} and ${name(ids[j])}: ${score}`} className={`h-11 rounded text-center tabular-nums ${share > 0.55 ? 'text-primary-foreground' : ''}`} style={{ background: `color-mix(in srgb, var(--primary) ${share > 0.55 ? 85 + share * 15 : share * 70}%, var(--card))` }}><button type="button" onClick={() => compare(ids[i], ids[j])} aria-label={`${name(ids[i])} and ${name(ids[j])}: ${score}`} className="h-11 w-full rounded hover:underline">{score}</button></td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
