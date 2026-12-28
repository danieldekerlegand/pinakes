import { LoadFailed } from "@/components/shared/LoadFailed";
import { NamesMissing } from '@/components/shared/NamesMissing';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import type { Language } from '@contracts/types';
import { Button } from '@/components/ui/button';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { useSpeechController } from '@/lib/audio/use-speech-controller';
import { heardIn, MANNERS, PLACES, placeOf, sameSound, shareSounds, vowelAt } from '@/lib/ipa';
import { languageName } from '@/lib/language-name';
import { recordPath } from '@/lib/record';

type Inventory = { languageId: string; consonants: string[]; vowels: string[]; tones: string[] | null; syllableStructure: string; stressSystem: string };
type Owner = 'both' | 'a' | 'b';
type Sound = { text: string; owner: Owner };

const COLOR: Record<Owner, string> = { both: 'var(--muted-foreground)', a: 'var(--viz-1)', b: 'var(--viz-2)' };

/** What two languages have in their mouths: the sounds both use, and those only one does. */
export default function PhonologyPanel() {
  const [[a, b], setPair] = useState(['eng', 'jpn']);
  const speech = useSpeechController();
  const { data: languages } = useQuery<Language[]>({ queryKey: ['/api/languages'] });
  const { data, error, refetch } = useQuery<{ inventories: Inventory[] }>({ queryKey: ['/api/phonological-inventories'] });

  const byId = useMemo(() => new Map(data?.inventories.map((inventory) => [inventory.languageId, inventory])), [data]);
  const known = useMemo(() => new Map(languages?.map((language) => [language.id, language])), [languages]);
  const name = (id: string) => languageName(id, known.get(id)?.name);
  const choices = useMemo(
    () => [...byId.keys()].map((id) => ({ id, name: languageName(id, known.get(id)?.name) })).sort((x, y) => x.name.localeCompare(y.name)),
    [byId, known],
  );
  const [left, right] = [byId.get(a), byId.get(b)];

  const sounds = useMemo(() => {
    if (!left || !right) return null;
    const owned = (kind: 'consonants' | 'vowels'): Sound[] => {
      const { both, onlyA, onlyB } = shareSounds(left[kind], right[kind]);
      return [...both.map((text) => ({ text, owner: 'both' as const })), ...onlyA.map((text) => ({ text, owner: 'a' as const })), ...onlyB.map((text) => ({ text, owner: 'b' as const }))];
    };
    const [consonants, vowels] = [owned('consonants'), owned('vowels')];
    const cell = (manner: string, place: string) => consonants.filter(({ text }) => { const at = placeOf(text); return at?.manner === manner && at.place === place; });
    const places = PLACES.filter((place) => MANNERS.some((manner) => cell(manner, place).length > 0));
    const rows = MANNERS.map((manner) => ({ manner, cells: places.map((place) => cell(manner, place)) })).filter(({ cells }) => cells.some((c) => c.length > 0));
    const groups = [...Map.groupBy(vowels.filter(({ text }) => vowelAt(text)), ({ text }) => vowelAt(text)!.letter).entries()].map(([letter, these]) => ({ letter, at: vowelAt(letter)!.at, these }));
    return { consonants, vowels, places, rows, groups, unplaced: [...consonants.filter(({ text }) => !placeOf(text)), ...vowels.filter(({ text }) => !vowelAt(text))] };
  }, [left, right]);

  const [picked, setPicked] = useState<string | null>(null);
  const play = ({ text, owner }: Sound) => speech.play({ ipa: text, lang: known.get(owner === 'b' ? b : a)?.iso639_1 ?? undefined });
  const whose = { both: 'both', a: `only ${name(a)}`, b: `only ${name(b)}` };
  const chip = (sound: Sound) => (
    <button
      key={sameSound(sound.text)}
      type="button"
      disabled={!speech.supported}
      onClick={() => { setPicked(sound.text); play(sound); }}
      aria-label={`${sound.text}, ${whose[sound.owner]}`}
      title={[`${sound.text}, ${whose[sound.owner]}`, heardIn(sound.text)].filter(Boolean).join(': ')}
      data-owner={sound.owner}
      className={`min-h-11 min-w-11 rounded border-b-[3px] px-1.5 py-0.5 text-center text-lg leading-snug enabled:hover:bg-accent ${sound.owner === 'both' ? 'bg-primary/20 text-foreground' : 'bg-card'}`}
      style={{ borderColor: sound.owner === 'both' ? 'transparent' : COLOR[sound.owner] }}
    >
      {sound.text}
    </button>
  );
  const count = (kind: 'consonants' | 'vowels', owner: Owner) => sounds![kind].filter((sound) => sound.owner === owner).length;
  const facts: [string, (inventory: Inventory) => string][] = [
    ['Consonants', (i) => String(i.consonants.length)],
    ['Vowels', (i) => String(i.vowels.length)],
    ['Tones', (i) => (i.tones?.length ? String(i.tones.length) : 'None')],
    ['Shape of a syllable', (i) => i.syllableStructure || 'Not recorded'],
    ['Stress', (i) => i.stressSystem || 'Not recorded'],
  ];

  if (error) {
    return (
      <LoadFailed page what="The sounds" retry={refetch} />
    );
  }

  return (
    <div className="page" data-testid="phonology">
      <h1 className="text-3xl sm:text-4xl">The sounds of two languages</h1>
      <NamesMissing />
      <p className="mt-2 max-w-[65ch] text-muted-foreground">
        Which sounds do they share, and which would a speaker of the other have to learn? {data ? `${data.inventories.length.toLocaleString('en')} languages are on record.` : ''}
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <LanguagePicker label="First language" languages={choices} value={a} onChange={(id) => setPair(([, second]) => (id === second ? [id, a] : [id, second]))} color={COLOR.a} />
        <LanguagePicker label="Second language" languages={choices} value={b} onChange={(id) => setPair(([first]) => (id === first ? [b, id] : [first, id]))} color={COLOR.b} />
      </div>

      {data && (!left || !right) ? (
        <p className="mt-8 text-lg text-muted-foreground">{data.inventories.length === 0 ? 'No language has its sounds on record yet.' : `The sounds of ${name(left ? b : a)} are not on record. Choose another.`}</p>
      ) : !sounds || !left || !right ? (
        <div className="mt-8 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the sounds" />
      ) : (
        <>
          <p className="mt-8 text-lg" aria-live="polite">
            They share <strong>{count('consonants', 'both')} consonants</strong> and <strong>{count('vowels', 'both')} vowels</strong>.{' '}
            {name(a)} has {count('consonants', 'a') + count('vowels', 'a')} sounds that {name(b)} does not, and {name(b)} has {count('consonants', 'b') + count('vowels', 'b')} that {name(a)} does not.
          </p>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
            <li className="flex items-center gap-2"><span className="h-4 w-6 rounded bg-primary/20" aria-hidden="true" />Both</li>
            {(['a', 'b'] as const).map((owner) => (
              <li key={owner} className="flex items-center gap-2"><span className="h-4 w-6 rounded border-b-[3px] bg-card" style={{ borderColor: COLOR[owner] }} aria-hidden="true" />Only {name(owner === 'a' ? a : b)}</li>
            ))}
            {speech.supported && <li className="text-muted-foreground">Choose a sound to hear it said and see a word with it</li>}
          </ul>
          {picked && <p className="sticky bottom-3 z-10 mt-3 w-fit rounded-lg border bg-card px-4 py-2 shadow-md" aria-live="polite"><strong className="text-xl">{picked}</strong><span className="ml-3">{heardIn(picked) ?? 'No everyday English word has it.'}</span></p>}

          <section className="mt-8">
            <h2 className="text-xl">Consonants</h2>
            <p className="text-sm text-muted-foreground">Set out by where in the mouth each is made, from the lips back.</p>
            <div className="mt-3 border-t" style={{ '--places': sounds.places.length } as React.CSSProperties}>
              <div className="hidden grid-cols-[9rem_repeat(var(--places),minmax(0,1fr))] gap-x-1 border-b py-2 text-xs text-muted-foreground md:grid" aria-hidden="true">
                <span />
                {sounds.places.map((place) => <span key={place} className="text-center">{place}</span>)}
              </div>
              {sounds.rows.map(({ manner, cells }) => (
                <div key={manner} className="flex flex-wrap items-center gap-1 border-b py-2 md:grid md:grid-cols-[9rem_repeat(var(--places),minmax(0,1fr))]">
                  <span className="text-sm text-muted-foreground max-md:w-full">{manner}</span>
                  {cells.map((these, i) => (
                    <span key={sounds.places[i]} className={`flex flex-wrap justify-center gap-1 ${these.length ? '' : 'max-md:hidden'}`}>{these.map(chip)}</span>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section className="mt-10 grid gap-8 lg:grid-cols-[3fr_2fr]">
            <div>
              <h2 className="text-xl">Vowels</h2>
              <p className="text-sm text-muted-foreground">Set out by where the tongue is: front to back, and closed at the top to open at the bottom.</p>
              <div className="relative mt-3 aspect-[5/4] max-w-xl rounded-lg border bg-card sm:aspect-[8/5]">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
                  <path d="M12,12 H88 V88 H38 Z M20.7,37.3 H88 M29.4,62.7 H88 M50,12 L63,88" fill="none" stroke="var(--border)" vectorEffect="non-scaling-stroke" />
                </svg>
                {sounds.groups.map(({ letter, at: [back, open], these }) => {
                  const front = 12 + open * 26;
                  return (
                    <span key={letter} className="absolute flex max-w-[30%] -translate-x-1/2 -translate-y-1/2 flex-wrap justify-center gap-0.5 rounded bg-card" style={{ left: `${front + back * (88 - front)}%`, top: `${12 + open * 76}%` }}>
                      {these.map(chip)}
                    </span>
                  );
                })}
              </div>
              {sounds.unplaced.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">Not on the charts: {sounds.unplaced.map(chip)}</p>}
            </div>
            <div>
              <h2 className="text-xl">In numbers</h2>
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <td />
                    {[a, b].map((id) => <th key={id} scope="col" className="py-2 pl-3 align-bottom font-medium"><Link href={recordPath('language', id)} className="underline-offset-4 hover:underline">{name(id)}</Link></th>)}
                  </tr>
                </thead>
                <tbody>
                  {facts.map(([label, of]) => (
                    <tr key={label} className="border-b">
                      <th scope="row" className="py-2 text-left font-normal text-muted-foreground">{label}</th>
                      {[left, right].map((inventory) => <td key={inventory.languageId} className="break-words py-2 pl-3">{of(inventory)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">In a syllable, C is a consonant, V a vowel and N a nasal. What is in brackets may be left out.</p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
