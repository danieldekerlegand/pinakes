import { NamesMissing } from "@/components/shared/NamesMissing";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { Input } from "@/components/ui/input";
import { WordJourney } from "@/components/WordJourney";
import { Etymologies, sourceColor, type Family, type Relation, type Word } from "@/lib/etymology";
import { languageName } from "@/lib/language-name";
import { recordPath } from "@/lib/record";
import { cn } from "@/lib/utils";
import type { Language } from "@contracts/types";

type Meaning = { meaning: string | null; families: { family: string | null; words: { language: string; name: string | null; form: string; ipa: string | null }[] }[] };

interface WordEtymologyProps {
  embedded?: boolean;
  initialWord?: string;
  initialLanguage?: string;
}

const EXAMPLES = ["sugar", "democracy", "alcohol", "night", "orange", "chocolate", "algebra", "volunteer"];
const RELATIONS: Record<string, string> = { borrowed_from: "borrowed", derived_from: "became", etymology: "became" };

export default function WordEtymology({ embedded, initialWord, initialLanguage }: WordEtymologyProps) {
  const [asked, setAsked] = useState<{ word: string; language?: string }>(() => {
    const address = new URLSearchParams(embedded ? "" : window.location.search);
    return { word: initialWord || address.get("word") || EXAMPLES[0], language: initialLanguage || address.get("language") || undefined };
  });
  const [typed, setTyped] = useState(asked.word);
  const { data, error, refetch } = useQuery<{ relations: Relation[] }>({ queryKey: ["/api/etymology-relations"], staleTime: Infinity });
  const { data: meanings, error: noMeanings, refetch: askMeanings } = useQuery<Meaning[]>({ queryKey: [`/api/translations?${new URLSearchParams({ word: asked.word })}`], staleTime: Infinity });
  const { data: languages } = useQuery<Language[]>({ queryKey: ["/api/languages"], staleTime: Infinity });
  const words = useMemo(() => data && new Etymologies(data.relations), [data]);
  const names = useMemo(() => new Map(languages?.map(({ id, name }) => [id, name])), [languages]);
  const places = useMemo(() => new Map(languages?.map(({ id, coordinates }) => [id, coordinates])), [languages]);
  const placeOf = useCallback((code: string) => places.get(code) ?? null, [places]);
  // The atlas has these under their linguists' names
  const nameOf = (code: string) => languageName(code, names.get(code));
  const family = useMemo(() => words?.trace(asked.word, asked.language), [words, asked]);

  const trace = (word: string, language?: string) => {
    setAsked({ word, language });
    setTyped(word);
    if (!embedded) window.history.replaceState(null, "", `?${new URLSearchParams({ word, ...(language && { language }) })}`);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed.trim()) trace(typed.trim());
  };
  const card = (word: Word, main = false) => <WordCard key={`${word.language}/${word.word}`} word={word} language={nameOf(word.language)} main={main} onChoose={trace} />;

  return (
    <div className={embedded ? "h-full overflow-y-auto" : undefined}>
      <div className="page">
        <h1 className="text-3xl sm:text-4xl">Where words come from</h1>
        <NamesMissing what="Some names of languages, and the map," />
        <form onSubmit={submit} className="mt-6 flex max-w-lg gap-2">
          <Input placeholder="Enter a word to trace..." aria-label="Word" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <Button type="submit" disabled={!typed.trim()}><Search className="mr-2 h-4 w-4" aria-hidden="true" />Trace</Button>
        </form>
        <p className="mt-3 flex flex-wrap items-baseline gap-2 text-sm text-muted-foreground">
          Try
          {EXAMPLES.map((example) => <button key={example} type="button" className="min-h-9 rounded-full border px-3 text-primary hover:bg-accent" onClick={() => trace(example)}>{example}</button>)}
        </p>

        {error || noMeanings ? (
          <LoadFailed what="The history of this word" retry={() => { if (error) void refetch(); if (noMeanings) void askMeanings(); }} className="mt-10" />
        ) : !words || !meanings ? (
          <div className="mt-10 h-64 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the word histories" />
        ) : !family && meanings.length > 0 ? null : !family ? (
          <div className="mt-10" data-testid="etymology-none">
            <h2 className="text-2xl">Nothing recorded for “{asked.word}”</h2>
            <p className="mt-2 text-muted-foreground">{data!.relations.length.toLocaleString("en")} links between words are on record, most of them for everyday words of European languages.</p>
          </div>
        ) : (
          <article className="mt-10 space-y-10" data-testid="etymology" aria-label={`The history of ${family.word.word}`}>
            <header>
              <h2 className="break-words text-4xl sm:text-5xl">{family.word.word}</h2>
              <p className="mt-1 text-lg text-muted-foreground">{summary(family, nameOf)}</p>
            </header>
            {languages && <WordJourney family={family} placeOf={placeOf} nameOf={nameOf} />}
            <section>
              <h3 className="text-2xl">{family.origins.length > 0 ? "Its origin" : "The word itself"}</h3>
              <div className="mt-4 space-y-4">
                {family.origins.length === 0 && card(family.word, true)}
                {family.origins.map((way, i) => (
                  <ol key={i} className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
                    {way.map((step, j) => (
                      <li key={j} className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
                        {step.relation && (
                          <span className="flex items-center gap-2 pl-4 text-sm text-muted-foreground sm:flex-col sm:gap-0 sm:px-2">
                            {RELATIONS[step.relation] ?? step.relation.replace(/_/g, " ")}<ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" aria-hidden="true" />
                          </span>
                        )}
                        {card(step, j === way.length - 1)}
                      </li>
                    ))}
                  </ol>
                ))}
              </div>
              {family.elsewhere.length > 0 && (
                <p className="mt-4 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                  Also a word in
                  {family.elsewhere.map(({ word, language }) => <button key={language + word} type="button" className="text-primary hover:underline" onClick={() => trace(word, language)}>{nameOf(language)}</button>)}
                </p>
              )}
            </section>
            {family.sisters.map(({ from, words: others }) => (
              <Words key={from.language + from.word} title={<>Also from {nameOf(from.language)} <i>{from.word}</i></>}>{others.map((word) => card(word))}</Words>
            ))}
            {family.descendants.length > 0 && <Words title="What came of it">{family.descendants.map((word) => card(word))}</Words>}
            {family.cognates.length > 0 && <Words title="Its cousins" note="Words that go back to one common ancestor with it.">{family.cognates.map((word) => card(word))}</Words>}
            {family.calques.length > 0 && <Words title="Made the same way" note="Put together from parts that mean the same. One may have been modelled on the other: the records do not say which, or whether.">{family.calques.map((word) => card(word))}</Words>}
            <p className="text-sm text-muted-foreground">The corpus records no source or license for these links, so check one before you rely on it.</p>
          </article>
        )}
        {words && meanings && meanings.length > 0 && (
          <section className="mt-12" aria-label="In other languages">
            <h2 className="text-2xl">“{asked.word}” in {new Set(meanings.flatMap(({ families }) => families.flatMap(({ words: said }) => said.map(({ language }) => language)))).size} languages</h2>
            {!family && <p className="mt-1 text-muted-foreground">No history of the English word is on record.</p>}
            {meanings.map(({ meaning, families }, i) => (
              <div key={i} className="mt-6">
                {meanings.length > 1 && meaning && <h3 className="mb-2 text-lg">As {/^[aeiou]/.test(meaning) ? "an" : "a"} {meaning}</h3>}
                <dl className="border-t">
                  {families.map(({ family: name, words: said }) => (
                    <div key={name} className="grid gap-x-6 gap-y-2 border-b py-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
                      <dt className="font-medium">{name ?? "Family not recorded"}</dt>
                      <dd><ul className="flex flex-wrap gap-x-6 gap-y-3">
                        {said.map(({ language, name, form }) => ({ language, form, called: languageName(language, name ?? undefined) })).sort((a, b) => a.called.localeCompare(b.called)).map(({ language, called, form }) => (
                          <li key={language}>
                            <span className="block font-serif text-lg leading-snug" lang={language}>{form}</span>
                            <Link href={recordPath("language", language)} className="text-sm text-muted-foreground hover:text-primary hover:underline">{called}</Link>
                          </li>
                        ))}
                      </ul></dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            <p className="mt-4 text-sm text-muted-foreground">Word lists from NorthEuraLex, which covers northern Eurasia; the rest of the world is not in it.</p>
          </section>
        )}
      </div>
    </div>
  );
}

/** "An English word that came by way of Spanish, Arabic and Persian from Sanskrit śarkarā." */
function summary({ word, origins }: Family, nameOf: (code: string) => string): string {
  const own = nameOf(word.language);
  const what = `${/^[AEIOU]/.test(own) ? "An" : "A"} ${own} word`;
  const way = [...origins].sort((a, b) => b.length - a.length)[0];
  if (!way) return `${what}. Nothing older is on record.`;
  const oldest = [...new Set(origins.map(([first]) => `${nameOf(first.language)} “${first.word}”`))];
  if (oldest.length > 1) return `${what}. The records trace it to ${oldest.slice(0, -1).join(", ")} and to ${oldest.at(-1)}.`;
  const between = [...new Set(way.slice(1, -1).reverse().map(({ language }) => nameOf(language)))].filter((name) => name !== own);
  const list = between.length > 1 ? `${between.slice(0, -1).join(", ")} and ${between.at(-1)}` : between[0];
  return `${what} that goes back to ${nameOf(way[0].language)} “${way[0].word}”${list ? `, by way of ${list}` : ""}.`;
}

function Words({ title, note, children }: { title: React.ReactNode; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-2xl">{title}</h3>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
      <div className="mt-4 flex flex-wrap gap-3">{children}</div>
    </section>
  );
}

function WordCard({ word: { word, language: code }, language, main, onChoose }: { word: Word; language: string; main: boolean; onChoose: (word: string, language: string) => void }) {
  const look = cn("block w-fit max-w-full rounded-lg border bg-card px-4 py-3 text-left", main && "border-2 border-primary");
  const inside = (
    <>
      <span className={cn("block break-words font-serif font-semibold", main ? "text-2xl" : "text-xl")}>{word}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: sourceColor(code) }} aria-hidden="true" />{language}</span>
    </>
  );
  return main ? <div className={look}>{inside}</div> : <button type="button" className={cn(look, "hover:border-primary")} onClick={() => onChoose(word, code)}>{inside}</button>;
}
