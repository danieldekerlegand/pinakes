import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { formatYear } from '@/lib/data-explorer/format-year';
import { recordPath } from '@/lib/record';

type Entity = { id: string; name: string; domain: string };
type Match = { entityA: Entity; entityB: Entity; score: number; evidence: string[] };
type Question = { domainA: string; domainB: string; relationshipType: string };

/** What each kind is called, and the kind its records are kept under. */
const KINDS: Record<string, [string, string]> = {
  language: ['languages', 'language'],
  cuisine: ['cuisines', 'cuisine'],
  music: ['music traditions', 'music-tradition'],
  religion: ['religions', 'religion'],
  haplogroup: ['genetic lineages', 'haplogroup'],
  civilization: ['civilizations', 'civilization'],
};
const TIES: Record<string, [string, string]> = {
  'co-occurrence': ['share languages', 'Each dot is a language that one of the two is found with, and a filled one is shared by both. Those that share the most come first.'],
  'temporal-correlation': ['overlap in time', 'Each bar is how much of the longer span the two share, with a little more for each language in common.'],
  'geographic-overlap': ['are near each other', 'A full bar is the same spot, and an empty one 2,000 km away. With only a region in common the bar is half full, and with only a continent a quarter. Languages in common add a little. A civilization is measured from the middle of its earliest borders, which can be far from its capital.'],
};

/** "Temporal overlap: 1337 years (235 to 1572)" as a reader would put it: "1,337 years (235 CE to 1572 CE)". */
const plain = (evidence: string) =>
  evidence
    .replace(/^(Shared languages?|Temporal overlap): /, '')
    .replace(/^Geographic distance: (.*)$/, '$1 apart')
    .replace(/^Shared region: /, 'both in ')
    .replace(/^Places: (.*)$/, (_, places: string) => places.replace('; ', ', '))
    .replace(/^No end on record: (.*)$/, 'no end on record for $1, so counted to today')
    .replace(/^\d+/, (count) => Number(count).toLocaleString('en'))
    .replace(/\((-?\d+) to (-?\d+)\)/, (_, from, to) => `(${formatYear(+from)} to ${formatYear(+to)})`);

/** Of how many languages between them, how many both have: `Jaccard similarity: 4/5`. */
const languagesOf = ({ evidence }: Match): [number, number] | null => {
  const found = /^Jaccard similarity: (\d+)\/(\d+)$/.exec(evidence.find((line) => line.startsWith('Jaccard')) ?? '');
  return found && [Number(found[1]), Number(found[2])];
};

function Choice({ label, value, options, onChange, className }: { className?: string; label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`h-11 min-w-0 max-w-full rounded-md border border-input bg-background px-3 text-base font-medium ${className ?? ''}`}>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
}

/** Two kinds of record side by side: which ones share languages, years or ground, and on what evidence. */
export default function WhatGoesTogether() {
  const [asked, setAsked] = useState<Question>({ domainA: 'religion', domainB: 'music', relationshipType: 'co-occurrence' });
  const { data: suggested } = useQuery<{ queries: { id: string; name: string; request: Question }[] }>({ queryKey: ['/api/cross-domain/prebuilt-queries'] });
  const { data, error, refetch } = useQuery<{ correlations: Match[]; summary: string; comparable?: boolean }>({
    queryKey: ['correlate', asked],
    queryFn: async () => {
      const response = await fetch('/api/cross-domain/correlate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(asked) });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });

  // A kind is not compared with itself, so choosing the other side's kind swaps the two
  const choose = (change: Partial<Question>) =>
    setAsked((was) => {
      const now = { ...was, ...change };
      if (now.domainA !== now.domainB) return now;
      return change.domainA ? { ...now, domainB: was.domainA } : { ...now, domainA: was.domainB };
    });

  // One language out of one says less than four out of five
  const groups = useMemo(() => {
    const weight = (match: Match) => { const [both, all] = languagesOf(match) ?? [match.score, 0]; return all ? both + both / (all + 1) : both; };
    const matches = [...(data?.correlations ?? [])].sort((a, b) => weight(b) - weight(a));
    return [...Map.groupBy(matches, ({ entityA }) => entityA.id).values()];
  }, [data]);
  const kinds = Object.entries(KINDS).map(([id, [name]]): [string, string] => [id, name]);
  const found = data?.correlations.length ?? 0;
  const whole = Number(/^Showing the top \d+ of (?:at least )?([\d,]+)/.exec(data?.summary ?? '')?.[1].replace(/,/g, '') ?? found);
  const [tie, meaning] = TIES[asked.relationshipType];
  const link = ({ id, domain, name }: Entity, className: string) => (
    <Link href={recordPath(KINDS[domain]?.[1] ?? domain, id)} className={`${className} underline-offset-4 hover:underline`}>{name}</Link>
  );

  return (
    <div className="page" data-testid="what-goes-together">
      <h1 className="text-3xl sm:text-4xl">What goes together</h1>
      <p className="mt-2 max-w-[65ch] text-muted-foreground">Match two parts of culture and see what the records have in common. It shows where to look, and proves nothing on its own.</p>

      <div className="mt-6 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-2 sm:flex sm:flex-wrap rounded-lg border bg-card p-4">
        <span>Which</span>
        <Choice label="First kind" value={asked.domainA} options={kinds} onChange={(domainA) => choose({ domainA })} />
        <span>and</span>
        <Choice label="Second kind" value={asked.domainB} options={kinds} onChange={(domainB) => choose({ domainB })} />
        <Choice className="max-sm:col-span-2" label="What they share" value={asked.relationshipType} options={Object.entries(TIES).map(([id, [name]]) => [id, name])} onChange={(relationshipType) => choose({ relationshipType })} />
      </div>
      {suggested && (
        <ul className="mt-3 flex flex-wrap gap-2 text-sm" aria-label="Questions to start from">
          {suggested.queries.map(({ id, name, request }) => (
            <li key={id}>
              <button type="button" aria-pressed={(Object.keys(request) as (keyof Question)[]).every((key) => request[key] === asked[key])} onClick={() => setAsked(request)} className="min-h-9 rounded-full border px-3 py-1.5 text-left hover:bg-accent aria-pressed:border-primary aria-pressed:text-primary">{name}</button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8" aria-live="polite">
        {error ? (
          <div role="alert" className="space-y-3">
            <p>The matches could not be loaded.</p>
            <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
          </div>
        ) : !data ? (
          <div className="h-80 animate-pulse rounded-lg bg-muted" role="status" aria-label="Looking for matches" />
        ) : found === 0 ? (
          <p className="text-lg">{data.comparable === false
            ? `The atlas cannot tell whether ${KINDS[asked.domainA][0]} and ${KINDS[asked.domainB][0]} ${tie}: the two are not recorded in the same way.`
            : `Nothing on record shows that any ${KINDS[asked.domainA][0]} and ${KINDS[asked.domainB][0]} ${tie}.`} Try another pair, or another tie between them.</p>
        ) : (
          <>
            <h2 className="text-xl">
              {whole > found ? `The closest ${found} of ${whole.toLocaleString('en')} matches` : `${found} ${found === 1 ? 'match' : 'matches'}`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{meaning}</p>
            <ul className="mt-4 border-t" data-testid="matches">
              {groups.map((matches) => (
                <li key={matches[0].entityA.id} className="grid gap-x-6 gap-y-2 border-b py-4 sm:grid-cols-[13rem_1fr]">
                  {link(matches[0].entityA, 'text-lg font-medium leading-snug')}
                  <ul className="space-y-3">
                    {matches.map((match) => ({ ...match, languages: asked.relationshipType === 'co-occurrence' ? languagesOf(match) : null })).map(({ entityB, score, evidence, languages }) => (
                      <li key={entityB.id} data-match>
                        <div className="flex items-baseline justify-between gap-3">
                          {link(entityB, 'font-medium')}
                          <span className="text-sm text-muted-foreground tabular-nums">{languages ? `${languages[0]} of ${languages[1]} ${languages[1] === 1 ? 'language' : 'languages'}` : `${Math.round(score * 100)}%`}</span>
                        </div>
                        {languages && languages[1] <= 24
                          ? <div className="my-1.5 flex flex-wrap gap-1" aria-hidden="true">{Array.from({ length: languages[1] }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full border-2 border-primary ${i < languages[0] ? 'bg-primary' : 'opacity-40'}`} />)}</div>
                          : <div className="my-1 h-1.5 rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${score * 100}%` }} /></div>}
                        <p className="text-sm text-muted-foreground">{evidence.filter((line) => !line.startsWith('Jaccard')).map(plain).join(' · ')}</p>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
