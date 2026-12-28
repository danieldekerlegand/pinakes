import { Found } from "@/components/shared/Found";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatYear } from "@/lib/data-explorer/format-year";
import { branchColors, kin } from "@/lib/descent";
import { languageName } from "@/lib/language-name";
import type { Language } from "@contracts/types";
import { DescentChart, type ChartNode } from "./DescentChart";
import RelationshipBuilderPanel from "./RelationshipBuilderPanel";

interface CulturalLineage {
  id: string;
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  relationshipType: string;
  timeStart: number;
  timeEnd: number;
  confidence: number;
  description: string;
  sources: string[];
}

/** How the later one stands to the earlier; the loose ones are no line of descent. */
const RELATIONS: Record<string, { verb: string; loose?: boolean }> = {
  "split-from": { verb: "Split from" },
  "evolved-into": { verb: "Grew out of" },
  "gave-rise-to": { verb: "Arose from" },
  "descended-from": { verb: "Descended from" },
  influenced: { verb: "Influenced by", loose: true },
  "influenced-by": { verb: "Influenced by", loose: true },
  "associated-with": { verb: "Associated with", loose: true },
  "possibly-associated": { verb: "Possibly associated with", loose: true },
  "preceded-by": { verb: "Preceded by", loose: true },
};
const verbOf = (type: string) => RELATIONS[type]?.verb ?? type.replace(/-/g, " ");
const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const years = ({ timeStart, timeEnd }: CulturalLineage) => `${formatYear(timeStart)} to ${formatYear(timeEnd)}`;

export function CulturalLineageExplorer() {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const { data: lineages, error, refetch } = useQuery<CulturalLineage[]>({ queryKey: ["/api/cultural-lineages"], staleTime: 60_000 });

  // A language stands at the start its own record gives, as it does on the timeline and on its page
  const { data: languages } = useQuery<Language[]>({ queryKey: ["/api/languages"], staleTime: Infinity });
  const { nodes, ties } = useMemo(() => {
    const starts = new Map<string, number>();
    for (const { id, name, timeOrigin } of languages ?? []) if (timeOrigin && !Number.isNaN(Number(timeOrigin)) && !starts.has(plain(languageName(id, name)))) starts.set(plain(languageName(id, name)), Number(timeOrigin));
    const nodes = new Map<string, ChartNode>();
    for (const { sourceId, sourceName, timeStart } of lineages ?? []) {
      const known = nodes.get(sourceId);
      nodes.set(sourceId, { id: sourceId, name: sourceName, year: Math.min(known?.year ?? timeStart, timeStart), lines: ["The earliest on record here"] });
    }
    // One that has forebears stands where it had finished forming
    const formed = Map.groupBy(lineages ?? [], ({ targetId }) => targetId);
    formed.forEach((ways, id) => {
      const main = ways.find(({ relationshipType }) => !RELATIONS[relationshipType]?.loose) ?? ways[0];
      nodes.set(id, { id, name: main.targetName, year: main.timeEnd, formed: true, lines: ways.map((way) => `${verbOf(way.relationshipType)} ${way.sourceName}, ${years(way)}`) });
    });
    const ties = (lineages ?? []).map(({ sourceId, targetId, relationshipType }) => ({ from: sourceId, to: targetId, loose: RELATIONS[relationshipType]?.loose }));
    const placed = Array.from(nodes.values(), (node) => {
      const start = starts.get(plain(node.name));
      return start === undefined ? node : { ...node, year: start, formed: false };
    });
    const colors = branchColors(placed, ties);
    return { nodes: placed.map((node) => ({ ...node, color: colors.get(node.id) })), ties };
  }, [lineages, languages]);

  const sought = plain(search.trim());
  const lit = useMemo(() => {
    if (chosen) return kin(chosen, ties);
    if (!sought) return null;
    return new Set(nodes.filter(({ name }) => plain(name).includes(sought)).flatMap(({ id }) => Array.from(kin(id, ties))));
  }, [chosen, sought, nodes, ties]);
  // A search leaves out the families that have nothing to do with it
  const shown = useMemo(() => {
    if (!sought || !lit) return nodes;
    const around = new Set(lit);
    for (let size = 0; size !== around.size;) {
      size = around.size;
      for (const { from, to } of ties) if (around.has(from) || around.has(to)) around.add(from).add(to);
    }
    return nodes.filter(({ id }) => around.has(id));
  }, [nodes, ties, lit, sought]);

  if (error) {
    return <LoadFailed what="The lineages" retry={refetch} className="h-full" />;
  }
  const from = lineages?.filter(({ targetId }) => targetId === chosen) ?? [];
  const to = lineages?.filter(({ sourceId }) => sourceId === chosen) ?? [];

  return (
    <div className="relative flex h-full flex-col bg-background">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-3">
        <p className="w-full max-w-[75ch] text-muted-foreground">Which peoples and languages came out of which. A full dot marks a start; a ring marks when a change was complete, where no start is on record. Each branch has a color of its own.</p>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Find a culture or language" placeholder="Find a culture or language" value={search} onChange={(event) => { setSearch(event.target.value); setChosen(null); }} className="pl-10" />
        </div>
        <Found sought={sought} count={sought ? nodes.filter(({ name }) => plain(name).includes(sought)).length : 0} one="culture or language" many="cultures and languages" />
        {[["Descent", undefined], ["Influence or association", "3 4"]].map(([name, dash]) => (
          <span key={name} className="flex items-center gap-2 text-sm text-muted-foreground"><svg width="24" height="2" aria-hidden="true"><path d="M0,1H24" className="stroke-muted-foreground" strokeWidth="2" strokeDasharray={dash} /></svg>{name}</span>
        ))}
        <button type="button" onClick={() => setBuilding(!building)} aria-expanded={building} className="flex min-h-9 items-center gap-1.5 text-sm text-primary hover:underline sm:ml-auto" data-testid="relationship-builder-toggle">
          <Link2 className="h-4 w-4" aria-hidden="true" />{building ? "Close" : "Suggest a link"}
        </button>
      </div>
      {building && <div className="max-h-[60%] shrink-0 overflow-y-auto border-b bg-surface-variant"><RelationshipBuilderPanel entities={nodes} /></div>}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-24" tabIndex={0} role="region" aria-label="Lineages">
        {!lineages ? <div className="mt-6 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the lineages" />
          : shown.length === 0 ? <p className="py-16 text-center text-muted-foreground">{search ? `Nothing on record matches “${search}”.` : 'No lineages are on record yet.'}</p>
          : <DescentChart nodes={shown} ties={ties} lit={lit} chosen={chosen} onChoose={(id) => setChosen(chosen === id ? null : id)} label="Lineages through time" />}
      </div>

      {chosen && (
        <aside className="absolute inset-x-0 bottom-0 z-20 max-h-[55%] overflow-y-auto border-t bg-card p-4 shadow-lg sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-h-[calc(100%-6rem)] sm:w-96 sm:rounded-lg sm:border" aria-label="About it" data-testid="lineage-detail">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl">{nodes.find(({ id }) => id === chosen)?.name}</h3>
            <button type="button" onClick={() => setChosen(null)} aria-label="Close" className="-m-1 rounded p-2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
          {from.map((lineage) => <Way key={lineage.id} lineage={lineage} verb={verbOf(lineage.relationshipType)} name={lineage.sourceName} onChoose={() => setChosen(lineage.sourceId)} />)}
          {to.length > 0 && <h4 className="mt-4 font-sans text-sm font-semibold">What came after it</h4>}
          {to.length > 0 && (
            <ul className="mt-1 space-y-1">
              {to.map((lineage) => (
                <li key={lineage.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <button type="button" className="text-left text-primary hover:underline" onClick={() => setChosen(lineage.targetId)}>{lineage.targetName}</button>
                  <span className="shrink-0 text-muted-foreground">{years(lineage)}</span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}
    </div>
  );
}

function Way({ lineage, verb, name, onChoose }: { lineage: CulturalLineage; verb: string; name: string; onChoose: () => void }) {
  return (
    <div className="mt-3 text-sm">
      <p>{verb} <button type="button" className="font-medium text-primary hover:underline" onClick={onChoose}>{name}</button></p>
      <p className="text-muted-foreground">{years(lineage)}, {lineage.confidence}% confidence</p>
      {lineage.description && <p className="mt-1">{lineage.description}</p>}
      {lineage.sources.length > 0 && <p className="mt-1 text-muted-foreground">Source: {lineage.sources.join("; ")}</p>}
    </div>
  );
}

export default CulturalLineageExplorer;
