import { NamesMissing } from '@/components/shared/NamesMissing';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import type { Language } from '@contracts/types';
import { Button } from '@/components/ui/button';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { languageName } from '@/lib/language-name';
import { recordPath } from '@/lib/record';
import { formLabel, matchTenses, sharedStart, tenseLabel, type Table } from '@/lib/verb-tables';

type Paradigm = { id: string; languageId: string; verbConcept: string; infinitiveForm: string; conjugationTable: Table; irregular: boolean; notes: string };

/** A form with what it begins with in both languages marked. */
function Kept({ word, other }: { word: string; other?: string }) {
  const same = sharedStart(word, other ?? '');
  return same ? <><b className="font-semibold text-primary">{word.slice(0, same)}</b>{word.slice(same)}</> : word;
}

/** One verb in two languages, tense by tense. */
export default function VerbParadigmsPanel() {
  const [verb, setVerb] = useState('to be');
  const [[a, b], setPair] = useState(['lat', 'ita']);
  const { data: languages } = useQuery<Language[]>({ queryKey: ['/api/languages'] });
  const { data, error, refetch } = useQuery<{ paradigms: Paradigm[] }>({ queryKey: ['/api/verb-paradigms'] });

  const verbs = useMemo(() => [...Map.groupBy(data?.paradigms ?? [], ({ verbConcept }) => verbConcept)].sort((x, y) => y[1].length - x[1].length), [data]);
  const choices = useMemo(() => {
    const known = new Map(languages?.map(({ id, name }) => [id, name]));
    const ids = verbs.find(([concept]) => concept === verb)?.[1].map(({ languageId }) => languageId) ?? [];
    return [...new Set(ids)].map((id) => ({ id, name: languageName(id, known.get(id)) })).sort((x, y) => x.name.localeCompare(y.name));
  }, [languages, verbs, verb]);
  const names = useMemo(() => new Map(languages?.map(({ id, name }) => [id, languageName(id, name)])), [languages]);
  const name = (id: string) => names.get(id) ?? id;
  const pair = [a, b].map((id) => data?.paradigms.find((p) => p.languageId === id && p.verbConcept === verb));
  const mixed = pair.filter((paradigm) => /suppleti/i.test(paradigm?.notes ?? ''));
  const tenses = useMemo(() => matchTenses(pair[0]?.conjugationTable ?? {}, pair[1]?.conjugationTable ?? {}), [data, a, b, verb]);

  if (error) {
    return (
      <div className="space-y-4 p-6" role="alert">
        <p>The verbs could not be loaded.</p>
        <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }

  return (
    <div className="page" data-testid="verbs">
      <h1 className="text-3xl sm:text-4xl">One verb, two languages</h1>
      <NamesMissing />
      <p className="mt-2 max-w-[65ch] text-muted-foreground">The commonest verbs are often the oddest, and the slowest to change. Set two languages side by side to see what a relative has kept.</p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Verb">
        {verbs.map(([concept, all]) => (
          <Button key={concept} variant={concept === verb ? 'default' : 'outline'} className="min-h-11" aria-pressed={concept === verb} onClick={() => setVerb(concept)}>
            {concept} <span className="ml-1 text-xs opacity-80">in {all.length} languages</span>
          </Button>
        ))}
      </div>

      <div className="sticky top-0 z-10 mt-3 grid grid-cols-[6rem_1fr_1fr] bg-background py-3 sm:grid-cols-[10rem_1fr_1fr]">
        <span />
        <div className="min-w-0 pl-1 pr-1.5"><LanguagePicker label="First language" languages={choices} fallback={name(a)} value={a} onChange={(id) => setPair(([, second]) => (id === second ? [id, a] : [id, second]))} /></div>
        <div className="min-w-0 pl-1.5"><LanguagePicker label="Second language" languages={choices} fallback={name(b)} value={b} onChange={(id) => setPair(([first]) => (id === first ? [b, id] : [first, id]))} /></div>
      </div>

      {!data ? (
        <div className="h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the verbs" />
      ) : (
        <>
          <div className="grid grid-cols-[6rem_1fr_1fr] border-y py-4 sm:grid-cols-[10rem_1fr_1fr]">
            <span className="self-center pr-2 text-sm text-muted-foreground">The verb itself</span>
            {pair.map((paradigm, i) => (
              <div key={i} className="min-w-0 px-3">
                {paradigm ? (
                  <>
                    <p className="break-words font-serif text-2xl">{paradigm.infinitiveForm}</p>
                    <p className="text-sm text-muted-foreground">{paradigm.irregular ? 'Irregular' : 'Regular'}</p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">“{verb}” is not on record for {name([a, b][i])}. Choose another language, or another verb.</p>
                )}
              </div>
            ))}
          </div>

          {mixed.length > 0 && <p className="mt-4 max-w-[65ch]">{mixed.length === 2 ? 'Both are' : `The one in ${name(mixed[0]!.languageId)} is`} built from several older verbs, so some of {mixed.length === 2 ? 'their' : 'its'} forms have nothing to do with each other, as with English “go” and “went”.</p>}
          <p className="mt-4 text-sm text-muted-foreground">Letters that both forms begin with are <b className="font-semibold text-primary">in color</b>: in a relative they are often what was kept, but some are chance. A dot stands where no form is recorded.</p>
          {tenses.map(({ key, rows }) => (
            <section key={key} className="mt-8">
              <h2 className="text-xl">{tenseLabel(key)}</h2>
              <table className="mt-2 w-full table-fixed border-t text-base">
                <caption className="sr-only">{tenseLabel(key)} of “{verb}” in {name(a)} and {name(b)}</caption>
                <colgroup><col className="w-24 sm:w-40" /><col /><col /></colgroup>
                <thead className="sr-only"><tr><th scope="col">Form</th><th scope="col">{name(a)}</th><th scope="col">{name(b)}</th></tr></thead>
                <tbody>
                  {rows.map(({ form, words }) => (
                    <tr key={form} className="border-b">
                      <th scope="row" className="py-2 pr-2 text-left text-sm font-normal text-muted-foreground">{formLabel(form)}</th>
                      {words.map((word, i) => <td key={i} className="break-words px-3 py-2">{word ? <Kept word={word} other={words[1 - i]} /> : <span className="text-muted-foreground" aria-label="not recorded">·</span>}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
          {pair.some((paradigm) => paradigm?.notes) && (
            <details className="mt-8 text-sm">
              <summary className="min-h-11 cursor-pointer py-2 text-primary">Notes for those who study them</summary>
              {pair.map((paradigm) => paradigm?.notes && <p key={paradigm.id} className="mt-1 break-words text-muted-foreground">{name(paradigm.languageId)}: {paradigm.notes}</p>)}
            </details>
          )}
          <p className="mt-2 flex flex-wrap gap-x-5 text-sm">
            {[a, b].map((id) => <Link key={id} href={recordPath('language', id)} className="py-1 text-primary underline underline-offset-4">The full record of {name(id)}</Link>)}
          </p>
        </>
      )}
    </div>
  );
}
