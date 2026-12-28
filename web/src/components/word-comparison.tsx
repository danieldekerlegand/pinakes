import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import type { Language, LanguageFamily, WordComparison } from '@contracts/types';
import FamilySoundSequence from '@/components/FamilySoundSequence';
import IpaAudioButton from '@/components/IpaAudioButton';
import { LoadFailed } from '@/components/shared/LoadFailed';
import { LanguageSet } from '@/components/shared/LanguageSet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { languageName } from '@/lib/language-name';
import { resolvePronunciationAsset, type MediaManifestResponse } from '@/lib/media-manifest';
import { csvCell, formOf, likeness } from '@/lib/word-likeness';

const MOST = 5;
const STEP = 50;
const ORDERS = { alike: 'Most alike first', unlike: 'Least alike first', name: 'A to Z' } as const;

/** The same meanings said in a few languages, with the words that have stayed alike on top. */
export default function WordComparisonPanel() {
  const [chosen, setChosen] = useState(['eng', 'deu', 'nld', 'swe']);
  const [typed, setTyped] = useState('');
  const [order, setOrder] = useState<keyof typeof ORDERS>('alike');
  const [shown, setShown] = useState(STEP);

  // Only languages with a word list have anything to compare
  const { data: available, error: noLanguages, refetch: askLanguages } = useQuery<{ languages: Language[] }>({ queryKey: ['/api/linguistic-distance/available-languages'] });
  const { data: families = [] } = useQuery<LanguageFamily[]>({ queryKey: ['/api/language-families'] });
  const { data: media } = useQuery<MediaManifestResponse>({ queryKey: ['/api/media-manifest'], staleTime: 15 * 60 * 1000 });
  const { data: words, error, isPending, refetch } = useQuery<WordComparison[]>({
    queryKey: ['/api/word-comparisons', chosen],
    queryFn: async () => {
      const response = await fetch(`/api/word-comparisons?${new URLSearchParams(chosen.map((id) => ['languages', id]))}`);
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
    placeholderData: (before) => before,
  });

  const languages = available?.languages ?? [];
  const choices = useMemo(() => languages.map(({ id, name }) => ({ id, name: languageName(id, name) })).sort((a, b) => a.name.localeCompare(b.name)), [available]);
  const columns = chosen.map((id) => ({ id, name: choices.find((choice) => choice.id === id)?.name ?? languageName(id), record: languages.find((language) => language.id === id) }));

  const sorted = useMemo(() => {
    const scored = (words ?? []).map((word) => ({ word, score: likeness(word, chosen) }));
    if (order === 'name') return scored.sort((a, b) => a.word.baseWord.localeCompare(b.word.baseWord));
    // A word missing from one of them is last either way
    return scored.sort((a, b) => Number(a.score < 0) - Number(b.score < 0) || (order === 'alike' ? b.score - a.score : a.score - b.score));
  }, [words, chosen, order]);
  const text = typed.trim().toLowerCase();
  const found = text ? sorted.filter(({ word }) => word.baseWord.toLowerCase().includes(text) || chosen.some((id) => formOf(word, id)?.form?.toLowerCase().includes(text))) : sorted;
  const first = found[0]?.word;

  const download = () => {
    const rows = [['Meaning', ...columns.flatMap(({ name }) => [name, `${name}, in IPA`])], ...found.map(({ word }) => [word.baseWord, ...chosen.flatMap((id) => { const form = formOf(word, id); return [form?.form ?? '', form?.ipa ?? '']; })])];
    // The mark at the start tells a spreadsheet that the file is UTF-8
    const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `words-${chosen.join('-')}.csv` });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page" data-testid="word-comparison">
      <h1 className="text-3xl sm:text-4xl">The same words, side by side</h1>
      <p className="mt-2 max-w-[65ch] text-muted-foreground">Words that sound alike in several languages are often one old word, or one that traveled. The most alike come first.</p>
      <div className="mt-6">
        <LanguageSet languages={choices} chosen={chosen} most={MOST} onChange={(ids) => { setChosen(ids); setShown(STEP); }} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={typed} onChange={(e) => { setTyped(e.target.value); setShown(STEP); }} placeholder="Find a meaning or a word" aria-label="Find a meaning or a word" className="h-11 pl-9" />
        </div>
        <select value={order} onChange={(e) => setOrder(e.target.value as keyof typeof ORDERS)} aria-label="Order" className="h-11 rounded-md border border-input bg-background px-3 text-sm">
          {Object.entries(ORDERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <Button variant="outline" className="h-11" disabled={found.length === 0} onClick={download}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Download</Button>
      </div>

      {error || noLanguages ? (
        <LoadFailed what="The words" retry={() => { if (error) void refetch(); if (noLanguages) void askLanguages(); }} className="mt-4" />
      ) : isPending ? (
        <div className="mt-6 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the words" />
      ) : found.length === 0 ? (
        <p className="mt-8">{typed ? `No meaning or word here has “${typed}” in it.` : "These languages have no words on record to compare."}</p>
      ) : (
        <>
          <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">{found.length.toLocaleString('en')} meanings</p>
          <table className="mt-1 w-full table-fixed text-left max-sm:block">
            <thead className="sticky top-0 z-10 border-b bg-background max-sm:hidden">
              <tr>
                <th scope="col" className="w-[18%] py-3 pr-3 text-sm font-normal text-muted-foreground">Meaning, and how alike</th>
                {columns.map(({ id, name }) => <th key={id} scope="col" className="py-3 pr-3 font-medium">{name}</th>)}
              </tr>
            </thead>
            <tbody className="max-sm:block">
              {found.slice(0, shown).map(({ word, score }) => (
                <tr key={word.conceptId ?? word.baseWord} className="border-b align-top max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4 max-sm:py-3">
                  <th scope="row" className="py-3 pr-3 text-sm font-normal text-muted-foreground max-sm:col-span-2 max-sm:pb-1 max-sm:pt-0">
                    {word.baseWord}
                    {score >= 0 && <span className="mt-1 flex items-center gap-2 whitespace-nowrap text-xs"><span className="h-1 w-12 shrink-0 rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-primary" style={{ width: `${score * 100}%` }} /></span>{Math.round(score * 100)}% alike</span>}
                  </th>
                  {columns.map(({ id, name, record }) => {
                    const form = formOf(word, id);
                    return (
                      <td key={id} className="min-w-0 break-words py-2.5 pr-3 max-sm:py-1.5">
                        <span className="block text-xs text-muted-foreground sm:hidden">{name}</span>
                        {form ? (
                          <>
                            <span className="text-lg leading-tight">{form.form}</span>{' '}
                            <IpaAudioButton form={form.form ?? undefined} ipa={form.ipa ?? undefined} lang={record?.iso639_1 ?? undefined} label={`${word.baseWord} in ${name}`} size={16} className="p-1.5" recording={resolvePronunciationAsset(media?.assets, 'language', id, form.form ?? null) ?? undefined} />
                            {form.ipa && <span className="block text-sm text-muted-foreground">{form.ipa.replace(/\s/g, '').replace(/([aeiouyæøœɑɒɔəɛɜɪʊʌɯɤɨʉ])\1/g, '$1ː')}</span>}
                          </>
                        ) : <span className="text-sm text-muted-foreground">Not recorded</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {found.length > shown && <Button variant="outline" className="mt-4 h-11" onClick={() => setShown(shown + STEP)}>Show {Math.min(STEP, found.length - shown)} more</Button>}
          {first && (
            <section className="mt-10">
              <FamilySoundSequence
                languages={columns.flatMap(({ record }) => (record ? [{ id: record.id, name: languageName(record.id, record.name), familyId: record.familyId, parentLanguageId: record.parentLanguageId, chronologicalOrder: record.chronologicalOrder }] : []))}
                families={families}
                content={(language) => ({ ...formOf(first, language.id), lang: languages.find(({ id }) => id === language.id)?.iso639_1 ?? undefined })}
                conceptLabel={first.baseWord}
              />
            </section>
          )}
          <p className="mt-6 text-sm text-muted-foreground">The words are from the NorthEuraLex list of 1,016 basic meanings. How alike two are is measured on their sounds, and does not prove that they are related.</p>
        </>
      )}
    </div>
  );
}
