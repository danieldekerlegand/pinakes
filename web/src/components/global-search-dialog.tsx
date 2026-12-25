import { useEffect, useState } from "react";
import { Clock, Search } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useSearch, type Hit } from "@/hooks/use-search";
import { describeHit, kindName, toggleFacetValue } from "@/lib/search-facets";
import { trustTierMeta } from "@contracts/trust-tier";

const RECENT = "pinakes-recent-searches";
const EXAMPLES = ["Sumerian", "Civilizations in Egypt in 3000 BCE", "Battles near Rome", "Silk"];

function recentSearches(): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(kept) ? kept.filter((each) => typeof each === "string") : [];
  } catch {
    return [];
  }
}

/** Search over every kind of record, by name or by a question with a place and a year in it. */
export default function GlobalSearchDialog({ open, onOpenChange, onNavigate }: {
  open: boolean; onOpenChange: (open: boolean) => void; onNavigate: (entityType: string, id: string, name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[8%] max-w-2xl translate-y-0 gap-0 overflow-hidden p-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Every language, culture, place and thing on record</DialogDescription>
        <Searching onOpen={(hit, text) => {
          try {
            localStorage.setItem(RECENT, JSON.stringify([text, ...recentSearches().filter((each) => each !== text)].slice(0, 5)));
          } catch {
            // Private browsing: the search still works, it is just not remembered
          }
          onNavigate(hit.entityType, hit.id, hit.displayName);
          onOpenChange(false);
        }} />
      </DialogContent>
    </Dialog>
  );
}

function Searching({ onOpen }: { onOpen: (hit: Hit, text: string) => void }) {
  const [text, setText] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [recent] = useState(recentSearches);
  const { hits, facets, waiting, failed, refetch } = useSearch(text, types);
  useEffect(() => setTypes([]), [text]);
  const wanted = text.trim();
  // A word is found once for each language it is a translation in, and all lead to one page
  const once = new Map(hits.map((hit) => [hit.entityType === "word" ? `word ${hit.displayName}` : `${hit.entityType} ${hit.id}`, hit]));
  const groups = Array.from(Map.groupBy(Array.from(once.values()), ({ entityType }) => entityType));

  return (
    <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:text-sm [&_[cmdk-input-wrapper]]:pr-12">
      <CommandInput value={text} onValueChange={setText} placeholder="Search or ask a question" className="h-14 text-lg focus-visible:shadow-none focus-visible:!outline-none" />
      {facets.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-b px-4 py-3" role="group" aria-label="Kinds of record to show">
          {facets.map(({ value, count }) => (
            <button key={value} type="button" aria-pressed={types.includes(value)} onClick={() => setTypes(toggleFacetValue(types, value))}
              className="shrink-0 rounded-full border border-input px-3 py-1 text-sm hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
              {kindName(value)} <span className="tabular-nums opacity-80">{count}</span>
            </button>
          ))}
        </div>
      )}
      <CommandList className={`max-h-[min(60vh,32rem)] p-2 ${waiting && hits.length > 0 ? "opacity-60" : ""}`}>
        {!wanted && (
          <CommandGroup heading={recent.length > 0 ? "You looked for" : "For example"}>
            {(recent.length > 0 ? recent : EXAMPLES).map((each) => (
              <CommandItem key={each} value={each} onSelect={() => setText(each)} className="gap-3 py-2.5 text-base">
                {recent.length > 0 ? <Clock className="h-4 w-4 text-muted-foreground" /> : <Search className="h-4 w-4 text-muted-foreground" />}{each}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {wanted && failed ? (
          <p className="px-3 py-8 text-center">The search did not answer. <button type="button" className="text-primary hover:underline" onClick={() => void refetch()}>Try again</button></p>
        ) : wanted && hits.length === 0 && (
          <p className="px-3 py-8 text-center text-muted-foreground" role="status">
            {waiting ? "Searching" : <>Nothing on record answers to “{wanted}”. Try another spelling, or a place with a year.</>}
          </p>
        )}
        {groups.map(([type, found]) => (
          <CommandGroup key={type} heading={kindName(type)}>
            {found.map((hit) => {
              const about = [describeHit(hit), hit.timePeriod, hit.distanceKm != null && `${Math.round(hit.distanceKm).toLocaleString("en")} km away`].filter(Boolean).join(", ");
              return (
                <CommandItem key={hit.id} value={`${type} ${hit.id}`} onSelect={() => onOpen(hit, wanted)} className="items-baseline gap-3 py-2.5 text-base">
                  <span className="shrink-0 font-medium">{hit.displayName}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{about}</span>
                  {hit.tier && hit.tier !== "curated" && <span className="shrink-0 text-sm text-highlight" title={trustTierMeta(hit.tier).description}>{trustTierMeta(hit.tier).label}</span>}
                  {hit.source === "graph" && (
                    <span className="flex shrink-0 gap-2 text-sm text-muted-foreground" title="From the shared graph, outside this atlas's own records">
                      {hit.provenance?.source && <span>{hit.provenance.source}</span>}<span>Graph</span>
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}
