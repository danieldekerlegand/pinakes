import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useTip } from "@/components/data-explorer/chart";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Etymologies, sourceColor, type Relation, type Step } from "@/lib/etymology";
import { languageName } from "@/lib/language-name";
import type { Language } from "@contracts/types";

const EXAMPLES: { name: string; text: string }[] = [
  { name: "The kitchen", text: "Coffee with sugar, chocolate, an orange, tomato and avocado, and a little alcohol." },
  { name: "Hearth and home", text: "The night was cold and the water dark. My mother gave me bread and salt, and my father brought wood for the fire." },
  { name: "Politics", text: "A democracy needs liberty and justice. The senate spoke of virtue, unity and victory, and the volunteer went to war." },
];
/** Fewer words than this and a text in the language shows nothing. */
const ENOUGH = 100;

interface TextAnalyzerProps {
  embedded?: boolean;
  onNavigateToEtymology?: (word: string, language: string) => void;
}

/** A word, with the punctuation that must not be parted from it, or what stands between words. */
type Token = { text: string; way?: Step[] | null; after?: string };

export default function TextAnalyzer({ embedded, onNavigateToEtymology }: TextAnalyzerProps) {
  const [, navigate] = useLocation();
  const [text, setText] = useState(() => new URLSearchParams(window.location.search).get("text") || EXAMPLES[0].text);
  const [other, setOther] = useState<string | null>(null);
  const [language, setLanguage] = useState(() => new URLSearchParams(window.location.search).get("language") || "eng");
  const { data, error, refetch } = useQuery<{ relations: Relation[] }>({ queryKey: ["/api/etymology-relations"], staleTime: Infinity });
  const { data: records } = useQuery<Language[]>({ queryKey: ["/api/languages"], staleTime: Infinity });
  const words = useMemo(() => data && new Etymologies(data.relations), [data]);
  const names = useMemo(() => new Map(records?.map(({ id, name }) => [id, name])), [records]);
  const nameOf = (code: string) => languageName(code, names.get(code));
  const choices = words?.languages().filter((each) => each.words >= ENOUGH || each.language === language) ?? [];
  const open = (word: string) => (onNavigateToEtymology ? onNavigateToEtymology(word, language) : navigate(`/word-etymology?${new URLSearchParams({ word, language })}`));

  return (
    <div className={embedded ? "h-full overflow-y-auto" : undefined}>
      <div className="page">
        <h1 className="text-3xl sm:text-4xl">Where a text’s words come from</h1>
        <p className="mt-2 max-w-[65ch] text-muted-foreground">Paste or type any text. Each word it can trace is underlined in the color of the oldest language the atlas traces it to; choose one for its journey.</p>
        <div className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-2 text-sm">
          <label className="flex items-center gap-2">Written in
            <select value={language} onChange={(event) => setLanguage(event.target.value)} className="h-9 rounded-md border bg-card px-2">
              {choices.map((each) => <option key={each.language} value={each.language}>{nameOf(each.language)}</option>)}
            </select>
          </label>
          {language === "eng" && <span className="text-muted-foreground sm:ml-6">Or read one of these:</span>}
          {language === "eng" && EXAMPLES.map((example) => <button key={example.name} type="button" className="text-primary hover:underline" onClick={() => setText(example.text)}>{example.name}</button>)}
        </div>
        {error ? (
          <div className="mt-10 space-y-3" role="alert"><p>The word histories could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
        ) : (
          <div className={`mt-4 grid gap-10 ${other === null ? "max-w-3xl" : "lg:grid-cols-2"}`}>
            <Analysis label="Your text" text={text} onText={setText} words={words} language={language} nameOf={nameOf} onOpen={open} />
            {other !== null && <Analysis label="The other text" text={other} onText={setOther} words={words} language={language} nameOf={nameOf} onOpen={open} />}
          </div>
        )}
        <button type="button" className="mt-8 text-primary hover:underline" onClick={() => setOther(other === null ? EXAMPLES[1].text : null)}>{other === null ? "Compare it with another text" : "Close the other text"}</button>
      </div>
    </div>
  );
}

function Analysis({ label, text, onText, words, language, nameOf, onOpen }: {
  label: string;
  text: string;
  onText: (text: string) => void;
  words?: Etymologies;
  language: string;
  nameOf: (code: string) => string;
  onOpen: (word: string) => void;
}) {
  const { bind, node: tip } = useTip();
  const { tokens, traced, total, origins, unknown } = useMemo(() => {
    const tokens: Token[] = Array.from(text.matchAll(/([\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)([^\p{L}\p{M}\s]*)|[^\p{L}\p{M}]+/gu), ([part, word, after]) =>
      (word ? { text: word, after, way: words?.wayBack(word, language) ?? null } : { text: part }));
    const all = tokens.filter(({ way }) => way !== undefined);
    const traced = all.filter(({ way }) => way);
    const origins = Array.from(Map.groupBy(traced, ({ way }) => way![0].language), ([origin, of]) => ({ origin, count: of.length, words: Array.from(new Set(of.map((token) => token.text.toLocaleLowerCase()))) }))
      .sort((a, b) => b.count - a.count);
    return { tokens, traced: traced.length, total: all.length, origins, unknown: Array.from(new Set(all.filter(({ way }) => !way).map((token) => token.text.toLocaleLowerCase()))) };
  }, [text, words, language]);

  return (
    <section aria-label={label} className="min-w-0">
      <Textarea aria-label={label} placeholder="Paste your text here..." value={text} onChange={(event) => onText(event.target.value)} rows={2} className="min-h-0 resize-y bg-card text-base text-muted-foreground" />
      {!words ? <div className="mt-6 h-48 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the word histories" /> : traced === 0 ? (
        total > 0 && <p className="mt-6 text-muted-foreground">None of these {total} words has an origin on record. Everyday nouns do best.</p>
      ) : (
        <div data-testid="text-origins">
          <p className="mt-6 whitespace-pre-wrap rounded-lg border bg-card p-4 font-serif text-lg leading-loose">
            {tokens.map(({ text: part, way, after }, i) => (way ? (
              <span key={i} className="whitespace-nowrap"><button type="button" onClick={() => onOpen(way.at(-1)!.word)} className="rounded-sm border-b-[3px] hover:bg-accent" style={{ borderColor: sourceColor(way[0].language) }}
                {...bind({ title: way.map((step) => step.word).join(" → "), lines: [way.map((step) => nameOf(step.language)).join(" → ")] })}>{part}</button>{after}</span>
            ) : <span key={i} className={way === null ? "text-muted-foreground" : undefined}>{part}{after}</span>))}
          </p>
          <p className="mt-6 text-lg">
            {origins.length === 1 ? <>Every word traced here goes back to <strong>{nameOf(origins[0].origin)}</strong>.</> : <><strong>{nameOf(origins[0].origin)}</strong> gave {origins[0].count} of the {traced} words traced here.</>}
          </p>
          <div className="mt-4 flex h-4 gap-0.5 overflow-hidden rounded" aria-hidden="true">
            {origins.map(({ origin, count }) => <span key={origin} style={{ flexGrow: count, background: sourceColor(origin) }} />)}
          </div>
          <ul className="mt-4 divide-y">
            {origins.map(({ origin, count, words: from }) => (
              <li key={origin} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-baseline gap-3 py-2">
                <span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: sourceColor(origin) }} aria-hidden="true" />{nameOf(origin)}</span>
                <span className="text-muted-foreground">{from.join(", ")}</span>
                <span className="tabular-nums">{count}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            {traced} of {total} words have an origin on record.{unknown.length > 0 && <> Not traced: {unknown.join(", ")}.</>}
          </p>
        </div>
      )}
      {tip}
    </section>
  );
}
