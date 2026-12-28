import { LoadFailed } from "@/components/shared/LoadFailed";
import { useId, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { geoIdentity, geoPath } from "d3-geo";
import { Search, Shuffle } from "lucide-react";
import { LandShape } from "@/components/stories/RouteThumbnail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CURATED_COLLECTIONS, filterProfilesBySearch, getCollectionProfiles, loadRecentlyViewed, pickCultureOfTheDay, pickRandomCulture, resolveProfilesByIds,
} from "@/lib/culture-discovery-utils";
import { formatYear } from "@/lib/data-explorer/format-year";
import { smoothFeature } from "@/lib/visualization/spline-interpolation";
import { cn } from "@/lib/utils";
import type { CultureProfile } from "@contracts/types";

type Territory = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, { civilizationId: string }>;

// Flat, as the outlines were drawn: on a sphere, one drawn the other way round is the rest of the world
const outline = geoPath(geoIdentity().reflectY(true).scale(1000 / 360).translate([500, 250]));
/** The years the strip under each picture runs over: before them nearly nothing is on record. */
const [FIRST, LAST] = [-5000, 2000];
const at = (year: number) => ((Math.max(FIRST, Math.min(LAST, year)) - FIRST) / (LAST - FIRST)) * 100;

/** The land a culture lay on, seen from far enough off to know it. */
function Lands({ areas, className }: { areas: Territory[] | string; className?: string }) {
  const land = useId();
  const drawn = (typeof areas === "string" ? [] : areas).flatMap(({ geometry }) => (geometry ? [smoothFeature({ type: "Feature", properties: {}, geometry }).geometry] : []));
  if (drawn.length === 0) return <div className={cn("flex items-center justify-center bg-muted text-sm text-muted-foreground", className)}>{typeof areas === "string" ? areas : "Not mapped yet"}</div>;
  const [[left, top], [right, bottom]] = outline.bounds({ type: "GeometryCollection", geometries: drawn });
  const width = Math.max(130, (right - left) * 1.8, (bottom - top) * 3.4);
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  return (
    <svg viewBox={`${x - width / 2} ${y - width / 4} ${width} ${width / 2}`} preserveAspectRatio="xMidYMid slice" className={className} style={{ background: "var(--map-water)" }} aria-hidden="true">
      {[-1000, 0, 1000].map((shift) => <use key={shift} href="#story-land" x={shift} fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={width / 600} />)}
      {/* The outlines are rough, and nobody lived on the sea that they run over */}
      <clipPath id={land}>{[-1000, 0, 1000].map((shift) => <use key={shift} href="#story-land" x={shift} />)}</clipPath>
      {drawn.map((geometry, i) => <path key={i} clipPath={`url(#${land})`} d={outline(geometry) ?? ""} fill="var(--highlight)" fillOpacity={0.35 / Math.sqrt(drawn.length)} stroke="var(--highlight)" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

const Years = ({ profile: { timePeriodStart: start, timePeriodEnd: end } }: { profile: CultureProfile }) => (
  <>
    <span className="block text-sm text-highlight">{formatYear(start)} to {formatYear(end)}</span>
    <span className="relative mt-2 block h-1 rounded-full bg-muted" aria-hidden="true">
      <span className="absolute inset-y-0 rounded-full bg-highlight" style={{ left: `${at(start)}%`, width: `max(${at(end) - at(start)}%, 0.25rem)` }} />
    </span>
  </>
);

function CultureCard({ profile, areas, onClick }: { profile: CultureProfile; areas: Territory[] | string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} data-testid={`culture-card-${profile.id}`}
      className="group flex w-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-shadow hover:shadow-lg">
      <Lands areas={areas} className="h-32 w-full" />
      <span className="flex flex-1 flex-col p-4">
        <span className="font-serif text-lg font-semibold leading-snug group-hover:text-primary">{profile.name}</span>
        <span className="mb-3 mt-1 flex-1 text-sm text-muted-foreground">{profile.region}</span>
        <Years profile={profile} />
      </span>
    </button>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;

/** Every culture with a profile: one for the day, some by theme, and all of them by name. */
export default function CultureDiscoveryFeed({ onSelectCulture, recentlyViewedIds }: { onSelectCulture: (cultureId: string) => void; recentlyViewedIds?: string[] }) {
  const [sought, setSought] = useState("");
  const [stored, setStored] = useState<string[]>([]);
  useEffect(() => setStored(loadRecentlyViewed()), []);
  const recents = recentlyViewedIds ?? stored;

  const { data, isError, refetch } = useQuery<{ profiles: CultureProfile[] }>({ queryKey: ["/api/culture-profiles"] });
  const { data: territories, isPending: mapping, isError: unmapped } = useQuery<{ features: Territory[] }>({ queryKey: ["/api/map/civilizations"], staleTime: Infinity });
  const profiles = useMemo(() => data?.profiles ?? [], [data]);
  const lands = useMemo(() => Map.groupBy(territories?.features ?? [], ({ properties }) => properties.civilizationId), [territories]);
  // One with a map, as the picture is most of what the day's card is
  const today = useMemo(() => {
    const mapped = profiles.filter(({ civilizationId }) => lands.has(civilizationId ?? ""));
    return mapping ? null : pickCultureOfTheDay(mapped.length > 0 ? mapped : profiles);
  }, [profiles, lands, mapping]);
  const groups = useMemo(() => CURATED_COLLECTIONS.map((theme) => ({ theme, found: getCollectionProfiles(profiles, theme, 8) })).filter(({ found }) => found.length > 0), [profiles]);
  const byName = useMemo(() => [...profiles].sort((a, b) => a.name.localeCompare(b.name)), [profiles]);
  const found = useMemo(() => filterProfilesBySearch(profiles, sought), [profiles, sought]);
  const recent = useMemo(() => resolveProfilesByIds(profiles, recents).slice(0, 4), [profiles, recents]);

  if (isError) {
    return <LoadFailed page what="The cultures" retry={refetch} />;
  }
  const areasOf = ({ civilizationId }: CultureProfile) => (mapping ? "Loading its map" : unmapped ? "Its map could not be loaded" : lands.get(civilizationId ?? "") ?? []);
  const cards = (some: CultureProfile[]) => (
    <Grid>{some.map((profile) => <CultureCard key={profile.id} profile={profile} areas={areasOf(profile)} onClick={() => onSelectCulture(profile.id)} />)}</Grid>
  );
  const surprise = () => {
    const pick = pickRandomCulture(profiles, today ? [today.id, ...recents] : recents);
    if (pick) onSelectCulture(pick.id);
  };

  return (
    <div className="h-full overflow-y-auto" data-testid="culture-discovery-feed">
      <LandShape />
      <div className="page space-y-10">
        <header>
          <h1 className="text-3xl sm:text-4xl">Cultures</h1>
          <p className="mt-2 max-w-2xl text-lg text-muted-foreground">Where each people lived and when, what they spoke, believed, built and ate.</p>
          <div className="mt-5 flex max-w-xl gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" aria-label="Find a culture" placeholder="Culture or region" value={sought} onChange={(event) => setSought(event.target.value)} className="bg-card pl-9" data-testid="input-culture-search" />
            </div>
            <Button variant="outline" onClick={surprise} disabled={profiles.length === 0} data-testid="button-random-culture"><Shuffle className="mr-2 h-4 w-4" aria-hidden="true" />Surprise me</Button>
          </div>
        </header>

        {!data ? (
          <div className="space-y-6" role="status" aria-label="Loading the cultures"><div className="h-72 animate-pulse rounded-lg bg-muted" /><div className="h-48 animate-pulse rounded-lg bg-muted" /></div>
        ) : profiles.length === 0 ? (
          <p className="text-lg text-muted-foreground">No culture is on record yet.</p>
        ) : sought.trim() ? (
          <section>
            <h2 className="text-2xl" aria-live="polite">{found.length === 0 ? `No culture answers to “${sought.trim()}”` : `${found.length} for “${sought.trim()}”`}</h2>
            {cards(found)}
          </section>
        ) : (
          <>
            {!today && mapping && <div className="mt-8 h-80 animate-pulse rounded-xl bg-muted" aria-hidden="true" />}
            {today && (
              <button type="button" onClick={() => onSelectCulture(today.id)} data-testid="culture-of-the-day"
                className="group flex w-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-shadow hover:shadow-lg md:flex-row">
                <Lands areas={areasOf(today)} className="h-52 w-full md:h-auto md:min-h-72 md:w-3/5" />
                <span className="flex flex-1 flex-col p-6">
                  <span className="text-sm text-muted-foreground">Today’s culture</span>
                  <span className="mt-1 font-serif text-3xl font-semibold group-hover:text-primary" data-testid="culture-of-day-name">{today.name}</span>
                  <span className="mb-6 mt-3 flex-1 leading-relaxed">{today.summaryDescription}</span>
                  <Years profile={today} />
                  <span className="mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden="true"><span>5000 BCE</span><span>Today</span></span>
                  <span className="mt-5 font-medium text-primary group-hover:underline">Read about it</span>
                </span>
              </button>
            )}
            {recent.length > 0 && <section data-testid="recently-viewed-section"><h2 className="text-2xl">You looked at</h2>{cards(recent)}</section>}
            {groups.map(({ theme, found: some }) => (
              <section key={theme.id} data-testid={`collection-${theme.id}`}>
                <h2 className="text-2xl">{theme.name}</h2>
                <p className="mt-1 text-muted-foreground">{theme.description}</p>
                {cards(some)}
              </section>
            ))}
            <section>
              <h2 className="text-2xl">All {profiles.length}, by name</h2>
              <ul className="mt-4 columns-2 gap-6 md:columns-3 lg:columns-4">
                {byName.map(({ id, name }) => <li key={id} className="break-inside-avoid"><button type="button" onClick={() => onSelectCulture(id)} className="py-1 text-left text-primary hover:underline">{name}</button></li>)}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
