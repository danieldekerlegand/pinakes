import { useQuery } from "@tanstack/react-query";
import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { CameraView, askForCompass } from "@/components/around/CameraView";
import { NearMap } from "@/components/around/NearMap";
import { Choice } from "@/components/quiz/Choice";
import { Button } from "@/components/ui/button";
import { landsAt, sitesAround, toward, type AtlasFeature, type Land, type Spot } from "@/lib/ar/around";
import { formatYear } from "@/lib/data-explorer/format-year";
import { recordPath } from "@/lib/record";

const PLACES: ({ name: string } & Spot)[] = [
  { name: "Rome", lat: 41.9, lng: 12.5 },
  { name: "Cairo", lat: 30.04, lng: 31.24 },
  { name: "Baghdad", lat: 33.31, lng: 44.37 },
  { name: "Delhi", lat: 28.61, lng: 77.21 },
  { name: "Xi'an", lat: 34.34, lng: 108.94 },
  { name: "Mexico City", lat: 19.43, lng: -99.13 },
  { name: "Cusco", lat: -13.53, lng: -71.97 },
];
const HERE = "here";
const ANY = "any";
const YEARS = [{ value: ANY, label: "Any time" }, ...[-5000, -2000, -500, 100, 1000, 1500].map((year) => ({ value: String(year), label: formatYear(year) }))];

const when = ({ start, end }: Pick<Land, "start" | "end">) =>
  start === null ? "Date not known" : `${formatYear(start)} to ${end === null ? "today" : formatYear(end)}`;

/** What stood around a place: the sites nearest to it and whose land it was. */
export default function AroundPage() {
  const [place, setPlace] = useState("Rome");
  const [here, setHere] = useState<Spot | null>(null);
  const [locating, setLocating] = useState<"" | "asking" | "failed">("");
  const [era, setEra] = useState(ANY);
  const [chosen, setChosen] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const sites = useQuery<{ features: AtlasFeature[] }>({ queryKey: ["/api/map/archaeological-sites"] });
  const lands = useQuery<{ features: AtlasFeature[] }>({ queryKey: ["/api/map/civilizations"] });

  const spot = place === HERE && here ? here : PLACES.find(({ name }) => name === place) ?? PLACES[0];
  const year = era === ANY ? null : Number(era);
  const { sites: near, reach } = sitesAround(spot, sites.data?.features ?? [], year);
  const owners = landsAt(spot, lands.data?.features ?? [], year);
  const told = near.some(({ id }) => id === chosen) ? chosen : near[0]?.id ?? null;
  const called = place === HERE ? "you" : place;
  const canLook = place === HERE && typeof navigator.mediaDevices?.getUserMedia === "function";

  const locate = () => {
    setLocating("asking");
    if (!navigator.geolocation) return setLocating("failed");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setHere({ lat: coords.latitude, lng: coords.longitude }); setPlace(HERE); setLocating(""); },
      () => setLocating("failed"),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return (
    <div className="page">
      <h1 className="text-4xl">What once stood here</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">Choose a place, or stand in it, and see the ancient sites around it and whose land it was.</p>

      <div className="mt-6 flex flex-wrap items-end gap-x-10 gap-y-3 sm:mt-8 sm:gap-y-6">
        <Choice oneRow title="Around" options={[...PLACES.map(({ name }) => ({ value: name, label: name })), ...(here ? [{ value: HERE, label: "Where I am" }] : [])]} value={place} onChange={(next) => { setPlace(next); setCamera(false); }} />
        {!here && <Button variant="outline" className="h-auto rounded-full px-4 py-2 text-base" onClick={locate} disabled={locating === "asking"}><LocateFixed />{locating === "asking" ? "Finding you" : "Where I am"}</Button>}
        <Choice oneRow title="In the year" options={YEARS} value={era} onChange={setEra} />
      </div>
      {locating === "failed" && <p role="alert" className="mt-3 text-destructive">Your place could not be read. Allow it for this page, or choose a city.</p>}
      {place === HERE && <p className="mt-3 text-sm text-muted-foreground">Your place stays in this browser. It is not sent anywhere.</p>}

      {sites.isError || lands.isError ? (
        <div className="mt-10 space-y-3"><p className="text-lg">The records could not be loaded.</p><Button variant="outline" onClick={() => { void sites.refetch(); void lands.refetch(); }}>Try again</Button></div>
      ) : sites.isPending || lands.isPending ? (
        <div className="mt-10 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the records" />
      ) : (
        <div className="mt-6 grid gap-10 sm:mt-10 lg:grid-cols-[minmax(0,28rem)_1fr]">
          <div>
            {camera ? <CameraView sites={near} /> : near.length > 0 && <NearMap spot={spot} reach={reach} sites={near} chosen={told} onChoose={setChosen} />}
            {canLook && <Button className="mt-4" variant="outline" onClick={async () => { if (!camera) await askForCompass(); setCamera(!camera); }}>{camera ? "Back to the map" : "Look through the camera"}</Button>}
          </div>
          <div className="space-y-10">
            <section>
              <h2 className="text-2xl">Whose land this was</h2>
              {owners.length === 0 ? <p className="mt-2 text-muted-foreground">The atlas draws no civilization over {called}{year !== null && ` in ${formatYear(year)}`}.</p> : (
                <ul className="mt-3 border-t">
                  {owners.map((land) => (
                    <li key={land.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b py-2.5">
                      <Link href={recordPath("civilization", land.id)} className="text-lg font-medium text-primary hover:underline">{land.name}</Link>
                      <span className="text-muted-foreground">{when(land)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {owners.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{owners.length === 1 && year === null ? "The only one the atlas records here so far. " : ""}Borders are drawn roughly.</p>}
            </section>
            <section>
              <h2 className="text-2xl">Ancient sites around</h2>
              {near.length === 0 ? <p className="mt-2 text-muted-foreground">{year === null ? "No site is on record." : `No site on record stood in ${formatYear(year)}. Try another time.`}</p> : (
                <ol className="mt-3 border-t">
                  {near.map((site, i) => (
                    <li key={site.id} onMouseEnter={() => setChosen(site.id)} onFocus={() => setChosen(site.id)} className={`border-b px-3 py-3 ${site.id === told ? "bg-accent" : ""}`}>
                      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span className="flex items-baseline gap-2"><span className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden="true">{i + 1}</span><Link href={recordPath("archaeological-site", site.id)} className="text-lg font-medium text-primary hover:underline">{site.name}</Link></span>
                        <span className="text-muted-foreground">{site.km < 1 ? "Less than 1 km" : `${Math.round(site.km).toLocaleString("en")} km ${toward(site.bearing)}`}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">{when(site)}</p>
                      {site.description && !/^Archaeological site in /.test(site.description) && <p className="mt-1 line-clamp-2">{site.description}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
