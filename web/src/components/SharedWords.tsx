import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { languageName } from '@/lib/language-name';
import { type Choice, LanguagePicker } from '@/components/shared/LanguagePicker';
import { cn } from '@/lib/utils';
import { type Shared, isVowel, verdict } from '@/lib/shared-words';

const FEW = 12;

/** What two languages share: how many words are of one origin, which sounds answer to which, and the words themselves, sound beneath sound. */
export function SharedWords({ languages, pair, onPair }: { languages: Choice[]; pair: [string, string]; onPair: (pair: [string, string]) => void }) {
  const [first, second] = pair;
  const { data, error, refetch } = useQuery<Shared>({ queryKey: [`/api/linguistic-distance/shared/${first}/${second}`], staleTime: Infinity });
  const [chosen, setChosen] = useState<string | null>();
  const [all, setAll] = useState(false);
  useEffect(() => { setChosen(undefined); setAll(false); }, [first, second]);
  const names = pair.map((id) => languages.find((each) => each.id === id)?.name ?? languageName(id));
  const pick = (side: 0 | 1) => (id: string) => onPair(id === pair[1 - side] ? [second, first] : side === 0 ? [id, second] : [first, id]);
  return (
    <section className="mt-12 scroll-mt-4" id="shared" aria-labelledby="shared-title" data-testid="shared-words">
      <h2 id="shared-title" className="text-2xl">What {names[0]} and {names[1]} share</h2>
      <p className="mt-1 max-w-[65ch] text-muted-foreground">Words that look alike prove little. Languages of one origin differ, but in a regular way: one sound keeps answering to another.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="w-52 max-w-full"><LanguagePicker label="First language" languages={languages} fallback={names[0]} value={first} onChange={pick(0)} /></div>
        <span className="text-muted-foreground">and</span>
        <div className="w-52 max-w-full"><LanguagePicker label="Second language" languages={languages} fallback={names[1]} value={second} onChange={pick(1)} /></div>
      </div>
      {error ? (error.message.startsWith('404') ? <p className="mt-6">Too few words of these two are on record to compare them.</p> : (
        <div className="mt-6 space-y-4" role="alert"><p>Their words could not be compared.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      )) : !data ? <div className="mt-6 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Comparing their words" /> : (
        <Findings data={data} names={names} chosen={chosen} onChoose={(key) => { setChosen(key); setAll(false); }} all={all} onAll={() => setAll(true)} />
      )}
    </section>
  );
}

function Findings({ data, names, chosen, onChoose, all, onAll }: { data: Shared; names: string[]; chosen: string | null | undefined; onChoose: (key: string | null) => void; all: boolean; onAll: () => void }) {
  const { lead, reading, beyond } = verdict(data, names);
  const changes = !beyond ? [] : data.correspondences.filter(({ sounds: [x, y] }) => x !== y).sort((a, b) => Number(isVowel(a.sounds[0])) - Number(isVowel(b.sounds[0])) || b.count - a.count).slice(0, 14);
  const key = (sounds: string[]) => sounds.join(' ');
  // Opens on the commonest change of a consonant, which shows best what is meant
  const shown = changes.find(({ sounds }) => key(sounds) === (chosen === undefined ? key(changes[0].sounds) : chosen));
  const regular = new Set(data.correspondences.map(({ sounds }) => key(sounds)));
  const words = shown ? data.related.filter(({ conceptId }) => shown.conceptIds.includes(conceptId)) : data.related;
  const bars = [['The 100 most basic', data.basic], ['The 100 least basic', data.leastBasic], ['Meanings shuffled', { related: data.mostByChance, of: data.compared }]] as const;
  return (
    <>
      <div className="mt-6 grid gap-x-12 gap-y-6 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <p className="font-serif text-2xl leading-snug sm:text-3xl" data-testid="shared-lead">{lead}</p>
          <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">{reading}</p>
        </div>
        <figure>
          <figcaption className="text-sm font-medium">How many words in a hundred are of one origin</figcaption>
          <dl className="mt-2 space-y-2">
            {bars.map(([label, { related, of }], i) => {
              const share = of ? (100 * related) / of : 0;
              return (
                <div key={label} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <dt>{label}</dt>
                  <dd className="contents"><span className="h-3 rounded-r bg-muted" aria-hidden="true"><span className={cn('block h-full rounded-r', i === 2 ? 'bg-muted-foreground' : 'bg-primary')} style={{ width: `${share}%`, minWidth: 2 }} /></span><span className="text-right tabular-nums">{Math.round(share)}</span></dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-2 text-sm text-muted-foreground">Basic words, such as those for hands, water and counting, are seldom borrowed. The last bar is the most that chance gave in {data.shuffles} shuffles.</p>
        </figure>
      </div>
      {beyond && changes.length > 0 && (
        <div className="mt-8">
          <h3 className="text-xl">Sounds that answer one another</h3>
          <p className="mt-1 text-sm text-muted-foreground">{names[0]} above, {names[1]} below, and in how many words. Choose a pair to see them.</p>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Sounds that answer one another">
            {changes.map(({ sounds, count, byChance }) => (
              <li key={key(sounds)}>
                <button type="button" aria-pressed={shown?.sounds === sounds} onClick={() => onChoose(shown?.sounds === sounds ? null : key(sounds))} aria-label={`${sounds[0]} answers to ${sounds[1]}, ${count} words`} title={`${count} words, where chance would give ${byChance.toLocaleString('en')}`}
                  className={cn('grid min-w-14 justify-items-center rounded-lg border bg-card px-3 py-2 hover:border-primary', shown?.sounds === sounds && 'border-primary bg-accent')}>
                  <span className="text-xl leading-tight">{sounds[0]}</span><span className="my-0.5 h-px w-6 bg-border" /><span className="text-xl leading-tight">{sounds[1]}</span><span className="mt-1 text-xs tabular-nums text-muted-foreground">{count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.related.length > 0 && (
        <div className="mt-8">
          <h3 className="text-xl" aria-live="polite">{shown ? `${shown.count} words where ${names[0]} ${shown.sounds[0]} is ${names[1]} ${shown.sounds[1]}` : beyond ? `All ${data.related.length.toLocaleString('en')} words that are likely of one origin` : `The ${data.related.length} words that happen to fit`}</h3>
          <p className="mt-1 text-sm text-muted-foreground">Sound beneath sound, as they are spoken. Dark: the same sound. Light: a pair that comes back in other words. Without a ground: an ending that most words of a kind have, which does not count.</p>
          <ul className="mt-4 grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {(all ? words : words.slice(0, FEW)).map(({ conceptId, meaning, words: [one, other], sounds, ending }) => (
              <li key={conceptId} className="min-w-0 rounded-lg border bg-card p-3">
                <p className="text-sm text-muted-foreground">{meaning}</p>
                <p className="font-serif text-lg"><bdi>{one}</bdi> <span className="text-muted-foreground" aria-hidden="true">·</span> <bdi>{other}</bdi></p>
                <div className="mt-2 overflow-x-auto"><table className="border-separate border-spacing-0.5" aria-label={`The sounds of ${one} and ${other}`}>
                  <tbody>
                    {([0, 1] as const).map((side) => (
                      <tr key={side}>{sounds.map((met, i) => {
                        const same = met[0] === met[1];
                        const set = i >= sounds.length - ending;
                        const steady = met[0] && met[1] && regular.has(`${met[0]} ${met[1]}`);
                        return <td key={i} className={cn('h-7 w-7 min-w-7 rounded text-center', met[side] === null || set ? 'text-muted-foreground' : same ? 'bg-primary text-primary-foreground' : steady ? 'bg-primary/20' : 'bg-muted', shown && !same && !set && `${met[0]} ${met[1]}` === key(shown.sounds) && 'outline outline-2 outline-highlight')}>{met[side] ?? <span aria-label="nothing">–</span>}</td>;
                      })}</tr>
                    ))}
                  </tbody>
                </table></div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            {!all && words.length > FEW && <Button variant="outline" onClick={onAll}>Show all {words.length.toLocaleString('en')}</Button>}
            {shown && <Button variant="ghost" onClick={() => onChoose(null)}>See every word they share</Button>}
          </div>
        </div>
      )}
      <p className="mt-6 max-w-[75ch] text-sm text-muted-foreground">Worked out here from the word lists of NorthEuraLex, after the LexStat method (List 2012). It finds likely origins and not proven ones: it cannot by itself tell a borrowed word from an inherited one, and it misses words that changed too much.</p>
    </>
  );
}
