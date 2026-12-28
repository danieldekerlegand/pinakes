import { showIpa } from "@/lib/audio/show-ipa";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { Button } from "@/components/ui/button";
import { formatYear } from "@/lib/data-explorer/format-year";

type Word = { baseWord: string; conceptId: string; translation: string | null; ipa: string | null };
type Text = { id: string; title: string; text: string; transliteration: string; translationEn: string; source: string; dateComposed: string };

const FIRST = 24;

/** The code a browser knows a language by: "la" for lat, and none for one without a code. */
const tagOf = (id: string) => (/^[a-z]{2,3}$/.test(id) ? Intl.getCanonicalLocales(id)[0] : undefined);

/** A language's own words: something written in it, and its everyday vocabulary. */
export function LanguageExtras({ id, name }: { id: string; name: string }) {
  const words = useQuery<Word[]>({ queryKey: ["/api/languages", id, "word-list"] });
  const texts = useQuery<{ texts?: Text[]; items?: Text[] }>({ queryKey: ["/api/languages", id, "sample-texts"] });
  const [all, setAll] = useState(false);
  const known = (words.data ?? []).filter((word) => word.translation);
  const written = texts.data?.texts ?? texts.data?.items ?? [];

  return (
    <>
      {texts.error ? <LoadFailed what="The texts in this language" retry={texts.refetch} /> : written.length > 0 && (
        <section aria-labelledby="texts">
          <h2 id="texts" className="text-2xl">Written in it</h2>
          <div className="mt-4 space-y-8">
            {written.map((text) => (
              <figure key={text.id} className="border-l-2 border-highlight pl-5">
                <blockquote lang={tagOf(id)} dir="auto" className="whitespace-pre-wrap font-serif text-xl leading-relaxed">{text.text}</blockquote>
                {text.transliteration.trim() && <p className="mt-2 italic text-muted-foreground">{text.transliteration}</p>}
                {id !== "eng" && <p className="mt-3">{text.translationEn}</p>}
                <figcaption className="mt-2 text-sm text-muted-foreground">
                  {[text.source || text.title, /^-?\d+$/.test(text.dateComposed) ? formatYear(Number(text.dateComposed)) : text.dateComposed].filter(Boolean).join(", ")}
                  {" · "}<Link className="text-primary underline" href={`/text-analyzer?${new URLSearchParams({ text: text.text, language: id })}`}>Take it apart, word by word</Link>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {words.error ? <LoadFailed what="The words of this language" retry={words.refetch} /> : known.length > 0 && (
        <section aria-labelledby="words">
          <h2 id="words" className="text-2xl">Everyday words</h2>
          <p className="mt-1 text-sm text-muted-foreground">{known.length.toLocaleString("en")} on record, with how each is said</p>
          <dl className="mt-4 grid gap-x-10 sm:grid-cols-2">
            {(all ? known : known.slice(0, FIRST)).map((word) => (
              <div key={word.conceptId} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 border-b py-2">
                <dt className="break-words text-sm text-muted-foreground">{word.baseWord}</dt>
                <dd className="min-w-0 break-words"><span lang={tagOf(id)} className="font-medium">{word.translation}</span>{word.ipa && <span className="ml-2 text-sm text-muted-foreground">{showIpa(word.ipa)}</span>}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {known.length > FIRST && <Button variant="outline" size="sm" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${known.length.toLocaleString("en")}`}</Button>}
            <Button asChild variant="outline" size="sm"><Link href="/?panel=comparison">Compare {name} with others</Link></Button>
          </div>
        </section>
      )}
    </>
  );
}
