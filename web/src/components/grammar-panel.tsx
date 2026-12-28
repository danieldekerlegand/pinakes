import { LoadFailed } from "@/components/shared/LoadFailed";
import { NamesMissing } from '@/components/shared/NamesMissing';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Link } from 'wouter';
import type { Language } from '@contracts/types';
import { Button } from '@/components/ui/button';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { languageName } from '@/lib/language-name';
import { recordPath } from '@/lib/record';

type Value = string | number | string[] | Record<string, string[]> | null;
type Profile = { id: string; languageId: string } & Record<string, Value>;

/** Each feature with the question that it answers. */
const FEATURES: Record<string, [string, string]> = {
  wordOrder: ['Word order', 'In what order do the subject (S), verb (V) and object (O) come?'],
  morphologicalType: ['How words are built', 'Do words take on many parts, or stay as they are?'],
  caseSystem: ['Cases', 'Which jobs in a sentence are marked on nouns or pronouns, as in “she” and “her”?'],
  genderSystem: ['Genders', 'Which genders do nouns or pronouns tell apart?'],
  nounClassCount: ['Noun classes', 'How many classes of noun are there?'],
  numberSystem: ['Number', 'Is one told from two, and two from many?'],
  tenseAspectMood: ['Tense, aspect and mood', 'What does a verb say of when and how?'],
  ergativity: ['Alignment', 'Who is marked like the one who sleeps: the one who sees, or the one who is seen?'],
  agreementSystem: ['Agreement', 'Which words change to match others?'],
  negationStrategy: ['Saying no', 'What makes a sentence negative?'],
  questionFormation: ['Asking', 'What makes a sentence a question?'],
  relativeClauseStrategy: ['Relative clauses', 'How is “the woman who left” said?'],
  verbValencyChanges: ['Voices of the verb', 'How can a verb gain or lose a part, as in “was seen”?'],
  evidentiality: ['Evidence', 'Must a speaker say how they know?'],
};
/** What the commonest answers mean, for a reader who does not know the terms. */
const MEANINGS: Record<string, string> = {
  SVO: 'Subject, verb, object: “she eats rice”', SOV: 'Subject, object, verb: “she rice eats”', VSO: 'Verb, subject, object: “eats she rice”',
  VOS: 'Verb, object, subject: “eats rice she”', OVS: 'Object, verb, subject: “rice eats she”', OSV: 'Object, subject, verb: “rice she eats”', free: 'No order is fixed',
  isolating: 'Words stay as they are', agglutinative: 'Parts are strung on, one meaning to each', fusional: 'One ending says several things at once', polysynthetic: 'One word can hold a whole sentence',
  'nominative-accusative': 'The one who sees is marked like the one who sleeps', 'ergative-absolutive': 'The one who is seen is marked like the one who sleeps',
  split: 'Now one way, now the other', 'split-ergative': 'Now one way, now the other', 'multi-term': 'Yes, and in several ways', 'two-term': 'Yes, in two ways',
};
/** What a term says, in few enough words to stand beside it. */
const SHORT: Record<string, string> = {
  nominative: 'who does it', accusative: 'whom it is done to', genitive: 'whose', dative: 'to whom', ablative: 'from where', instrumental: 'with what', locative: 'where', vocative: 'calling someone',
  ergative: 'who does it to another', absolutive: 'who sleeps, or is seen', allative: 'toward', comitative: 'together with', oblique: 'any other job',
  dual: 'exactly two', paucal: 'a few', trial: 'exactly three', collective: 'as one group',
  imperative: 'an order', perfective: 'done as a whole', imperfective: 'going on', conditional: 'would', progressive: 'is doing', subjunctive: 'wished or doubted', perfect: 'has done', indicative: 'stated as fact',
  optative: 'may it be', irrealis: 'not real, or not yet', habitual: 'again and again',
  causative: 'makes another do it', passive: 'is done to', applicative: 'does it for, or with', reflexive: 'does it to oneself', reciprocal: 'to each other', antipassive: 'leaves out whom', middle: 'happens to itself',
  gap: 'the noun is left out', participial: 'as in “the leaving woman”', nominalization: 'the verb is made a noun', 'relative pronoun': 'a word such as “who”', 'internally-headed': 'the noun stays inside', 'internally headed': 'the noun stays inside',
  'preverbal particle': 'a small word before the verb', 'postverbal particle': 'a small word after the verb', particle: 'a small word', suffix: 'an ending', prefix: 'something put in front', circumfix: 'both in front and at the end', intonation: 'the voice alone',
  enclitic: 'leans on the word before it', clitic: 'leans on a neighboring word', 'active-stative': 'by whether one acts or undergoes', 'direct-inverse': 'by who ranks above whom',
};
const BARS = 10;
const NAMES = 40;

const valuesOf = (value: Value): string[] =>
  value === null || value === undefined || value === '' ? []
    : Array.isArray(value) ? value
      : typeof value === 'object' ? Object.values(value).flat()
        : [String(value)];
const said = (value: string): string => value === '0' ? 'None' : /^[SOV]{3}\//.test(value) ? value.split('/').map((part) => part === 'V2' ? 'the verb second' : part).join(', or ') : (/^[A-Z]/.test(value) || value === '' ? value : value[0].toUpperCase() + value.slice(1)).replace(/[_]/g, ' ').replace(/do-support/g, '“do” added');

/** A language with two profiles counts once, by the later, as it does in the distances between languages. */
const oneEach = ({ features }: { features: Profile[] }) => ({ features: [...new Map(features.map((profile) => [profile.languageId, profile])).values()] });

/** Two languages feature by feature, then how common each way of doing it is among all that are recorded. */
export default function GrammarPanel() {
  const [[a, b], setPair] = useState(['eng', 'jpn']);
  const [feature, setFeature] = useState('wordOrder');
  const [picked, setPicked] = useState<string | null>(null);
  const [allNames, setAllNames] = useState(false);
  const { data: languages } = useQuery<Language[]>({ queryKey: ['/api/languages'] });
  const { data, error, refetch } = useQuery({ queryKey: ['/api/grammar-features'], select: oneEach });

  const names = useMemo(() => {
    const known = new Map(languages?.map(({ id, name }) => [id, name]));
    return new Map(data?.features.map(({ languageId }) => [languageId, languageName(languageId, known.get(languageId))]));
  }, [data, languages]);
  const choices = useMemo(() => [...names].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name)), [names]);
  const name = (id: string) => names.get(id) ?? languageName(id);
  const [left, right] = [a, b].map((id) => data?.features.find(({ languageId }) => languageId === id));

  const total = data?.features.length ?? 0;
  const spread = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const profile of data?.features ?? []) for (const value of new Set(valuesOf(profile[feature]))) by.set(value, [...(by.get(value) ?? []), profile.languageId]);
    return [...by].sort((x, y) => y[1].length - x[1].length);
  }, [data, feature]);
  const recorded = data?.features.filter((profile) => valuesOf(profile[feature]).length > 0).length ?? 0;
  const shown = spread.find(([value]) => value === picked) ?? spread[0];
  const speakers = shown ? shown[1].map((id) => ({ id, name: name(id) })).sort((x, y) => x.name.localeCompare(y.name)) : [];
  const explore = (key: string) => { setFeature(key); setPicked(null); setAllNames(false); };

  if (error) {
    return (
      <LoadFailed page what="The grammars" retry={refetch} />
    );
  }

  const share = (key: string, value: string) => {
    const recorded = data!.features.map((profile) => valuesOf(profile[key])).filter(({ length }) => length > 0);
    const part = recorded.filter((values) => values.includes(value)).length / recorded.length;
    const of = recorded.length < total ? ` of the ${recorded.length.toLocaleString('en')} languages with this on record` : ' of languages';
    return `${part < 0.01 ? 'Under 1%' : `${Math.round(part * 100)}%`}${of}`;
  };
  const alike = left && right ? Object.keys(FEATURES).filter((key) => { const [x, y] = [left, right].map((side) => valuesOf(side[key]).slice().sort().join()); return x !== '' && x === y; }).length : 0;
  const partly = left && right ? Object.keys(FEATURES).filter((key) => { const [x, y] = [left, right].map((side) => valuesOf(side[key])); return x.some((value) => y.includes(value)); }).length - alike : 0;
  const cell = (key: string, value: Value, other: Value) => {
    const [mine, theirs] = [valuesOf(value), new Set(valuesOf(other))];
    if (mine.length === 0) return <span className="text-muted-foreground">Not recorded</span>;
    return (
      <>
        <ul className="flex flex-wrap gap-1.5">
          {mine.map((item) => <li key={item} className={`flex items-center gap-1 rounded px-2 py-0.5 ${theirs.has(item) ? 'bg-primary/10 font-medium' : 'bg-muted'}`}>{theirs.has(item) && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="both" />}<span>{said(item)}{SHORT[item] && <span className="font-normal text-muted-foreground"> · {SHORT[item]}</span>}</span></li>)}
        </ul>
        {mine.length === 1 && <p className="mt-1.5 text-muted-foreground">{MEANINGS[mine[0]] && `${MEANINGS[mine[0]]}. `}{share(key, mine[0])}.</p>}
      </>
    );
  };

  return (
    <div className="page" data-testid="grammar">
      <h1 className="text-3xl sm:text-4xl">How languages work</h1>
      <NamesMissing />
      <p className="mt-2 max-w-[65ch] text-muted-foreground">
        Set two grammars side by side, then see how common each way of doing things is{total > 0 && ` among the ${total.toLocaleString('en')} languages on record`}.
      </p>

      <section className="mt-6">
        <div className="sticky top-0 z-10 grid grid-cols-2 gap-3 bg-background py-3 md:grid-cols-[11rem_1fr_1fr]">
          <span className="flex items-center gap-1 self-center text-sm text-muted-foreground max-md:col-span-2"><Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />Both do this</span>
          <LanguagePicker label="First language" languages={choices} value={a} onChange={(id) => setPair(([, second]) => (id === second ? [id, a] : [id, second]))} />
          <LanguagePicker label="Second language" languages={choices} value={b} onChange={(id) => setPair(([first]) => (id === first ? [b, id] : [first, id]))} />
        </div>
        {data && (!left || !right) ? (
          <p className="py-8 text-lg text-muted-foreground">{total === 0 ? 'No grammar is on record yet.' : `The grammar of ${name(left ? b : a)} is not on record. Choose another.`}</p>
        ) : !left || !right ? (
          <div className="h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the grammars" />
        ) : (
          <>
          <p className="pb-4 text-lg">{alike === 0 ? `${name(a)} and ${name(b)} do none of these things in quite the same way.` : `${name(a)} and ${name(b)} do ${alike} of these ${Object.keys(FEATURES).length} things the same way${partly > 0 ? `, and ${partly} more in part` : ''}.`}</p>
          <dl className="border-t" data-testid="grammar-pair">
            {Object.entries(FEATURES).map(([key, [title, question]]) => (
              <div key={key} className="grid grid-cols-2 gap-x-3 gap-y-1 border-b py-3 text-sm md:grid-cols-[11rem_1fr_1fr]">
                <dt className="font-serif text-base max-md:col-span-2">{title}<span className="block font-sans text-sm text-muted-foreground">{question}</span></dt>
                <dd className="px-3 max-md:px-0">{cell(key, left[key], right[key])}</dd>
                <dd className="px-3 max-md:px-0">{cell(key, right[key], left[key])}</dd>
              </div>
            ))}
          </dl>
          </>
        )}
        <p className="mt-3 flex flex-wrap gap-x-5 text-sm">
          {[a, b].map((id) => <Link key={id} href={recordPath('language', id)} className="py-1 text-primary underline underline-offset-4">The full record of {name(id)}</Link>)}
        </p>
      </section>

      {!(data && total === 0) && <section className="mt-12" data-testid="grammar-spread">
        <h2 className="text-2xl">How common is it?</h2>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          Feature
          <select value={feature} onChange={(e) => explore(e.target.value)} className="h-11 rounded-md border border-input bg-background px-3 text-base font-medium">
            {Object.entries(FEATURES).map(([key, [title]]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        <p className="mt-3 text-lg">{FEATURES[feature][1]}</p>
        {recorded < total && <p className="mt-1 text-sm text-muted-foreground">On record for {recorded.toLocaleString('en')} of the {total.toLocaleString('en')} languages. The shares are of those.</p>}
        <div className="mt-4 grid gap-8 lg:grid-cols-[3fr_2fr]">
          <ul className="space-y-1">
            {spread.slice(0, BARS).map(([value, ids]) => {
              const on = value === shown[0];
              return (
                <li key={value}>
                  <button type="button" aria-pressed={on} onClick={() => { setPicked(value); setAllNames(false); }} className="block w-full rounded px-2 py-1.5 text-left hover:bg-accent">
                    <span className="flex justify-between gap-3 text-sm">
                      <span className={on ? 'font-semibold' : ''}>{said(value)}{SHORT[value] && <span className="font-normal text-muted-foreground"> · {SHORT[value]}</span>}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">{ids.length.toLocaleString('en')} · {ids.length / recorded < 0.01 ? 'under 1' : Math.round((ids.length / recorded) * 100)}%</span>
                    </span>
                    <span className="mt-1 block h-2 rounded-full bg-muted" aria-hidden="true"><span className={`block h-full min-w-[3px] rounded-full ${on ? 'bg-highlight' : 'bg-primary'}`} style={{ width: `${(ids.length / spread[0][1].length) * 100}%` }} /></span>
                  </button>
                </li>
              );
            })}
            {spread.length > BARS && <li className="px-2 pt-2 text-sm text-muted-foreground">And {spread.length - BARS} rarer answers.</li>}
          </ul>
          {shown && (
            <div aria-live="polite">
              <h3 className="text-lg">{said(shown[0])}</h3>
              {MEANINGS[shown[0]] && <p className="text-muted-foreground">{MEANINGS[shown[0]]}</p>}
              <p className="mt-2 text-sm leading-7">
                {speakers.slice(0, allNames ? undefined : NAMES).map(({ id, name }, i) => <span key={id}>{i > 0 && ', '}<Link href={recordPath('language', id)} className="underline-offset-4 hover:text-primary hover:underline">{name}</Link></span>)}
              </p>
              {!allNames && speakers.length > NAMES && <Button variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => setAllNames(true)}>Show all {speakers.length.toLocaleString('en')}</Button>}
            </div>
          )}
        </div>
      </section>}
    </div>
  );
}
