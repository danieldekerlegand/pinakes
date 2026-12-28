import { Check, Plus, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSearch } from "@/hooks/use-search";
import { isEntityInCollection, type Collection, type CollectionEntityRef, type CollectionItem } from "@/lib/collections";
import { formatYear } from "@/lib/data-explorer/format-year";
import { describeRecord } from "@/lib/describe-record";
import { recordPath, type CorpusRecord } from "@/lib/record";
import { describeHit, kindName } from "@/lib/search-facets";

const hrefOf = ({ type, id, name }: CollectionEntityRef) =>
  type === "word" ? `/word-etymology?word=${encodeURIComponent(name ?? id)}` : recordPath(type, id);

/** What a collection holds, by kind, each a way to its own page. With the handlers it can be changed. */
export function CollectionItems({ items, onRemove, onNote }: {
  items: CollectionItem[]; onRemove?: (item: CollectionItem) => void; onNote?: (item: CollectionItem, note: string) => void;
}) {
  return (
    <div className="space-y-8">
      {Array.from(Map.groupBy(items, ({ ref }) => ref.type), ([type, group]) => (
        <section key={type} aria-label={kindName(type)}>
          <h2 className="text-xl">{kindName(type)}</h2>
          <ul className="mt-2 border-t">
            {group.map((item) => {
              const name = item.ref.name ?? item.ref.id;
              return (
                <li key={item.stableId} className="flex items-start gap-3 border-b py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={hrefOf(item.ref)} className="text-lg font-medium text-primary hover:underline">{name}</Link>
                    <About entity={item.ref} />
                    {onNote ? <Note item={item} name={name} onSave={(note) => onNote(item, note)} /> : item.note && <p className="mt-0.5">{item.note}</p>}
                  </div>
                  {onRemove && <Button variant="ghost" size="icon" aria-label={`Take ${name} out`} onClick={() => onRemove(item)}><X /></Button>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** What the atlas says of a record, in two lines: enough to know it by without leaving the collection. */
function About({ entity: { type, id } }: { entity: CollectionEntityRef }) {
  const { data } = useQuery<CorpusRecord>({ queryKey: ["/api/record", type, id], enabled: type !== "word", retry: false, staleTime: Infinity });
  if (!data) return null;
  const { start, end } = data.years;
  const signs = data.facts.find(({ label }) => label === "A few of its signs")?.values.join(" ");
  const about = data.summary ?? describeRecord(data);
  return (
    <>
      {signs && <p className="my-1 text-3xl leading-snug" lang="und">{signs}</p>}
      <p className="text-muted-foreground">{[start !== null && (end === null ? `From about ${formatYear(start)}` : `${formatYear(start)} to ${formatYear(end)}`), about].filter(Boolean).join(". ")}</p>
    </>
  );
}

function Note({ item, name, onSave }: { item: CollectionItem; name: string; onSave: (note: string) => void }) {
  const [text, setText] = useState(item.note ?? "");
  return (
    <input
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => text.trim() !== (item.note ?? "") && onSave(text.trim())}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      placeholder="Say why it belongs here"
      aria-label={`Note on ${name}`}
      className="mt-0.5 w-full rounded border border-transparent border-b-input bg-transparent py-0.5 placeholder:text-muted-foreground hover:border-input focus-visible:border-input focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    />
  );
}

/** Search the atlas and put what is found straight into the collection. */
export function AddRecords({ collection, onAdd }: { collection: Collection; onAdd: (ref: CollectionEntityRef) => void }) {
  const [text, setText] = useState("");
  const { hits, waiting, failed } = useSearch(text);
  return (
    <div>
      <Input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Find something to add: a language, a city, a dish" aria-label="Find something to add" className="h-12 md:text-base" />
      {text.trim() && (
        <ul className="mt-2 max-h-80 divide-y overflow-y-auto rounded-lg border bg-card" aria-label="Found on record">
          {hits.map((hit) => {
            const ref = { type: hit.entityType, id: hit.id, name: hit.displayName };
            const held = isEntityInCollection(collection, ref);
            return (
              <li key={`${hit.entityType} ${hit.id}`}>
                <button type="button" disabled={held} onClick={() => onAdd(ref)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left enabled:hover:bg-accent">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{hit.displayName}</span>
                    <span className="block truncate text-sm text-muted-foreground">{[kindName(hit.entityType), describeHit(hit)].filter(Boolean).join(", ")}</span>
                  </span>
                  {held ? <span className="flex items-center gap-1 text-sm text-success"><Check className="h-4 w-4" />Added</span> : <Plus className="h-5 w-5 text-primary" aria-label="Add" />}
                </button>
              </li>
            );
          })}
          {hits.length === 0 && <li className="px-4 py-3 text-muted-foreground" role="status">{failed ? "The search did not answer. Try again." : waiting ? "Searching" : "Nothing on record has that name."}</li>}
        </ul>
      )}
    </div>
  );
}
