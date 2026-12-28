import { Found } from "@/components/shared/Found";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { recordPath } from "@/lib/record";
import { cn } from "@/lib/utils";
import { LanguageNames } from "../language-names";

type Entity = {
  id: string;
  name: string;
  nativeName?: string;
  entityType: string;
  region?: string;
  timeOrigin: number | null;
  timeEnd: number | null;
  associatedLanguageIds: string[];
  description?: string;
};
type Relationship = { target: Entity; strength: number; sharedAttributes: string[] };

const KINDS: Record<string, [one: string, many: string]> = {
  religion: ["Religion", "Religions"],
  civilization: ["Civilization", "Civilizations"],
  cuisine: ["Cuisine", "Cuisines"],
  "music-tradition": ["Music tradition", "Music"],
  "archaeological-site": ["Archaeological site", "Archaeological sites"],
  haplogroup: ["Genetic lineage", "Genetic lineages"],
};
const order = ({ entityType }: Entity) => Object.keys(KINDS).indexOf(entityType);
const kindOf = ({ entityType }: Entity) => KINDS[entityType]?.[0] ?? entityType;
const same = (a: Entity | null, b: Entity) => a?.id === b.id && a.entityType === b.entityType;
/** `religion/buddhism`, as the page's own address names a record. */
const address = ({ entityType, id }: Entity) => `${entityType}/${id}`;
const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();

const year = (value: number) => (value < 0 ? `${Math.abs(value).toLocaleString("en", { useGrouping: value <= -10000 })} BCE` : `${value} CE`);
const years = ({ timeOrigin, timeEnd }: Entity) =>
  timeOrigin === null ? null : timeEnd === null ? `from ${year(timeOrigin)}` : `${year(timeOrigin)} to ${year(timeEnd)}`;
const about = (entity: Entity) => [kindOf(entity), entity.region, years(entity)].filter(Boolean).join(" · ");
// "temporal overlap: 2526 years" and its like, as a reader would say them
const shared = (attribute: string) =>
  attribute
    .replace(/^shared languages?: /, "")
    .replace(/^shared region: /, "")
    .replace(/^temporal overlap: (\d+) years$/, (_, n) => `${Number(n) < 100 ? n : `about ${(Math.round(Number(n) / 100) * 100).toLocaleString("en")}`} years side by side`);

/** Every culture record, and what else shares its languages, its region and its years. */
export function CrossDomainExplorer() {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [asked] = useState(() => new URLSearchParams(window.location.search).get("record"));
  const [chosen, setChosen] = useState<Entity | null>(null);
  // Below lg one side shows at a time
  const [reading, setReading] = useState(asked !== null);
  const { data, error, refetch } = useQuery<{ entities: Entity[] }>({ queryKey: ["/api/cross-domain/entities"], staleTime: Infinity });
  const entities = data?.entities;

  useEffect(() => {
    if (entities) setChosen((now) => now ?? entities.find((entity) => address(entity) === asked) ?? entities.find((entity) => entity.id === "buddhism") ?? entities[0]);
  }, [entities, asked]);

  const sought = useDeferredValue(plain(search.trim()));
  const kinds = useMemo(() => Object.keys(KINDS).filter((each) => entities?.some((entity) => entity.entityType === each)), [entities]);
  const found = useMemo(
    () =>
      (entities ?? [])
        .filter((entity) => (!kind || entity.entityType === kind)
          && (!sought || [entity.name, entity.nativeName, entity.region, entity.description].some((text) => text && plain(text).includes(sought))))
        .sort((a, b) => Number(plain(b.name).startsWith(sought)) - Number(plain(a.name).startsWith(sought)) || order(a) - order(b) || a.name.localeCompare(b.name)),
    [entities, kind, sought],
  );
  const choose = (entity: Entity) => {
    setChosen(entity);
    setReading(true);
    const search = new URLSearchParams(window.location.search);
    search.set("record", address(entity));
    window.history.replaceState(null, "", `?${search}`);
  };

  if (error) {
    return <LoadFailed what="The records" retry={refetch} className="h-full" />;
  }
  return (
    <div className="flex h-full min-h-0 w-full bg-background">
      <div className={cn("w-full min-w-0 flex-col border-r lg:flex lg:w-80 lg:shrink-0 xl:w-96", reading ? "hidden" : "flex")}>
        <div className="space-y-3 border-b p-4">
          <p className="text-sm text-muted-foreground">Choose a faith, a cuisine, a music or a people and see what else shares its languages, its region and its years.</p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Find a record" placeholder="Find a religion, cuisine, site…" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of record">
            {[null, ...kinds].map((each) => (
              <button key={each ?? "all"} type="button" aria-pressed={kind === each} onClick={() => setKind(each)}
                className={cn("rounded-full border px-3 py-1 text-sm", kind === each ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary")}>
                {each ? KINDS[each]?.[1] ?? each : "All"}
              </button>
            ))}
          </div>
        </div>
        <Found sought={(search || kind) && entities} count={found.length} one="record" many="records" />
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto" aria-label="Records" tabIndex={0}>
          {!entities && <li role="status" className="sr-only">Loading the records</li>}
          {!entities && Array.from({ length: 10 }, (_, i) => <li key={i} className="m-4 h-10 animate-pulse rounded bg-muted" />)}
          {found.map((entity) => (
            <li key={`${entity.entityType}/${entity.id}`}>
              <button type="button" onClick={() => choose(entity)} aria-current={same(chosen, entity) || undefined}
                className={cn("flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-accent", same(chosen, entity) && "lg:bg-accent")}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{entity.name}</span><span className="block truncate text-sm text-muted-foreground">{about(entity)}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
          {entities && found.length === 0 && <li className="p-6 text-muted-foreground">{search ? `No record matches “${search}”.` : "Nothing is on record here yet."}</li>}
        </ul>
      </div>
      <div className={cn("min-w-0 flex-1 overflow-y-auto lg:block", !reading && "hidden")} data-testid="connections" tabIndex={0} role="region" aria-label="Connections">
        {chosen && <Connections entity={chosen} onChoose={choose} onBack={() => setReading(false)} />}
      </div>
    </div>
  );
}

function Connections({ entity, onChoose, onBack }: { entity: Entity; onChoose: (entity: Entity) => void; onBack: () => void }) {
  const { data, error, refetch } = useQuery<{ relationships: Relationship[] }>({
    queryKey: [`/api/cross-domain/connections/${entity.entityType}/${encodeURIComponent(entity.id)}`],
    staleTime: Infinity,
  });
  const groups = useMemo(() => {
    const by = new Map<string, Relationship[]>();
    for (const relationship of data?.relationships ?? []) {
      const kind = relationship.target.entityType;
      by.set(kind, [...(by.get(kind) ?? []), relationship]);
    }
    return Array.from(by);
  }, [data]);

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <button type="button" onClick={onBack} className="mb-4 flex items-center gap-1 text-primary hover:underline lg:hidden"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All records</button>
      <p className="text-sm text-muted-foreground">{about(entity)}</p>
      <h2 className="mt-1 text-3xl">{entity.name}</h2>
      {entity.nativeName && entity.nativeName !== entity.name && <p className="mt-1 text-lg text-muted-foreground">{entity.nativeName}</p>}
      {entity.description && <p className="mt-3 max-w-prose">{entity.description}</p>}
      {entity.associatedLanguageIds.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Languages: <LanguageNames refs={entity.associatedLanguageIds} /></p>}
      <Link href={recordPath(entity.entityType, entity.id)} className="mt-3 inline-block text-primary hover:underline">Read the full record</Link>

      <h3 className="mt-8 text-xl">What it has most in common with</h3>
      {error ? (
        <div className="mt-4 space-y-3" role="alert"><p>Its connections could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      ) : !data ? (
        <div className="mt-4 h-40 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading its connections" />
      ) : groups.length === 0 ? (
        <p className="mt-2 text-muted-foreground">Nothing else on record shares its languages, region or years.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">Worked out from shared languages, region and years: the longer the bar, the more in common. It does not show that one influenced the other.</p>
          {groups.map(([kind, relationships]) => (
            <section key={kind} className="mt-6">
              <h4 className="font-sans text-sm font-semibold">{KINDS[kind]?.[1] ?? kind}</h4>
              <ul className="mt-2 divide-y rounded-lg border bg-card">
                {relationships.map(({ target, strength, sharedAttributes }) => (
                  <li key={target.id}>
                    <button type="button" onClick={() => onChoose(target)} className="grid w-full grid-cols-[minmax(0,1fr)_7rem] sm:grid-cols-[minmax(0,1fr)_12rem] items-center gap-x-4 px-4 py-3 text-left hover:bg-accent">
                      <span className="font-medium">{target.name}</span>
                      <span className="flex items-center gap-2 text-sm text-muted-foreground"><span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(strength * 100)}%` }} /></span><span className="sr-only">{strength >= 0.6 ? "Much" : strength >= 0.3 ? "Some" : "A little"}</span></span>
                      <span className="col-span-2 text-sm text-muted-foreground">{sharedAttributes.map(shared).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

export default CrossDomainExplorer;
