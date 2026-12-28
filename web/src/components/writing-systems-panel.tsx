import { Found } from "@/components/shared/Found";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DescentChart, type ChartNode } from "@/components/visualizations/DescentChart";
import { formatYear } from "@/lib/data-explorer/format-year";
import { recordPath } from "@/lib/record";
import { cn } from "@/lib/utils";

interface WritingSystem {
  id: string;
  name: string;
  type: string;
  direction: string;
  parentSystemId: string;
  languageIds: string[];
  originDate: string;
  originRegion: string;
  sampleCharacters: string;
}

/** What to call a kind in the row of choices. */
const CALLED: Record<string, string> = { alphabet: "Alphabet", abjad: "Consonants only (abjad)", abugida: "Consonant with vowel (abugida)", syllabary: "Syllables", logographic: "Whole words", featural: "Shapes of sounds (featural)" };
/** In fixed order, so that a colour keeps its meaning whatever is filtered. */
const TYPES: Record<string, { color: string; meaning: string }> = {
  alphabet: { color: "var(--viz-1)", meaning: "a letter for each vowel and consonant" },
  abjad: { color: "var(--viz-2)", meaning: "letters for consonants, vowels left to the reader" },
  abugida: { color: "var(--viz-3)", meaning: "consonants that carry a vowel" },
  syllabary: { color: "var(--viz-4)", meaning: "a sign for each syllable" },
  logographic: { color: "var(--viz-5)", meaning: "a sign for each word or part of one" },
  featural: { color: "var(--viz-6)", meaning: "shapes that show how sounds are made" },
};
const colorOf = (type: string) => TYPES[type]?.color ?? "var(--viz-neutral)";
const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const yearOf = ({ originDate }: WritingSystem) => (originDate?.trim() ? Number(originDate) : null);
const letters = (system: WritingSystem, count: number) => system.sampleCharacters.split(" ").slice(0, count).join(" ");

export default function WritingSystemsPanel(_props: { isOpen?: boolean; onClose?: () => void; embedded?: boolean }) {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [type, setType] = useState<string | null>(null);
  const { data, error, refetch } = useQuery<{ systems: WritingSystem[] }>({ queryKey: ["/api/writing-systems"] });
  const systems = data?.systems;

  const { nodes, ties, alone } = useMemo(() => {
    const all = systems ?? [];
    const ids = new Set(all.map(({ id }) => id));
    const ties = all.filter(({ parentSystemId }) => ids.has(parentSystemId)).map(({ id, parentSystemId }) => ({ from: parentSystemId, to: id }));
    const related = new Set(ties.flatMap(({ from, to }) => [from, to]));
    const nodes = all.filter((system) => related.has(system.id) && yearOf(system) !== null).map((system): ChartNode => ({
      id: system.id,
      name: system.name,
      year: yearOf(system)!,
      color: colorOf(system.type),
      aside: system.sampleCharacters ? <span className="max-w-[76px] overflow-hidden text-lg leading-none" aria-hidden="true">{letters(system, 3)}</span> : undefined,
      lines: [[system.type, system.originRegion].filter(Boolean).join(" · "), formatYear(yearOf(system)!)],
    }));
    const charted = new Set(nodes.map(({ id }) => id));
    return {
      nodes, ties,
      alone: all.filter(({ id }) => !charted.has(id)).sort((a, b) => Number(!a.sampleCharacters) - Number(!b.sampleCharacters) || a.name.localeCompare(b.name)),
    };
  }, [systems]);

  const sought = plain(search.trim());
  const matches = (system: WritingSystem) => (!type || system.type === type) && (!sought || [system.name, system.originRegion].some((text) => plain(text ?? "").includes(sought)));
  const lit = sought || type ? new Set(systems?.filter(matches).map(({ id }) => id)) : null;
  const loose = alone.filter(matches);
  const types = Object.keys(TYPES).filter((each) => systems?.some((system) => system.type === each));
  const chartEmpty = lit !== null && !nodes.some(({ id }) => lit.has(id));

  if (error) {
    return <LoadFailed page what="The writing systems" retry={refetch} className="h-full" />;
  }
  return (
    <div className="h-full overflow-y-auto bg-background" tabIndex={0} role="region" aria-label="Writing systems">
      <div className="page">
        <h1 className="text-3xl sm:text-4xl">Writing systems</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Which script came from which. Most of the world’s alphabets go back to Egyptian hieroglyphs.</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Find a script" placeholder="Find a script or a place" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" />
          </div>
          <Found sought={sought || type} count={systems?.filter(matches).length ?? 0} one="script" many="scripts" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of script">
            {types.map((each) => (
              <button key={each} type="button" aria-pressed={type === each} onClick={() => setType(type === each ? null : each)} title={TYPES[each].meaning}
                className={cn("flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm hover:border-primary", type === each && "border-primary bg-accent font-medium")}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: TYPES[each].color }} aria-hidden="true" />{CALLED[each]}
              </button>
            ))}
          </div>
        </div>
        {type && <p className="mt-3 text-sm text-muted-foreground"><span className="capitalize">{type}</span>: {TYPES[type].meaning}.</p>}

        {!systems ? <div className="mt-6 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the writing systems" /> : (
          <>
            {!chartEmpty && nodes.length > 0 && <div className="mt-6"><DescentChart nodes={nodes} ties={ties} lit={lit} onChoose={(id) => navigate(recordPath("writing-system", id))} label="Scripts and what they came from" /></div>}
            {loose.length > 0 && (
              <section className="mt-8">
                <h2 className="text-xl">No parent on record</h2>
                <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {loose.map((system) => (
                    <li key={system.id}>
                      <Link href={recordPath("writing-system", system.id)} className="flex h-full items-center gap-3 rounded-lg border bg-card px-4 py-3 hover:border-primary">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(system.type) }} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{system.name}</span>
                          <span className="block text-sm text-muted-foreground">{[system.originRegion, yearOf(system) !== null && formatYear(yearOf(system)!)].filter(Boolean).join(", ") || "No date on record"}</span>
                        </span>
                        {system.sampleCharacters && <span className="shrink-0 text-lg" aria-hidden="true">{letters(system, 2)}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(systems.length === 0 || (chartEmpty && loose.length === 0)) && <p className="py-16 text-center text-muted-foreground">{systems.length === 0 ? "No writing system is on record yet." : "No script matches."}</p>}
          </>
        )}
      </div>
    </div>
  );
}
