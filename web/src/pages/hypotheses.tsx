import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { Link } from 'wouter';
import 'leaflet/dist/leaflet.css';
import { Button } from '@/components/ui/button';
import { LandBackdrop } from '@/components/visualizations/map-layers/LandBackdrop';
import { joinAcrossDateLine, overlayBounds, type SitePrediction } from '@/lib/hypotheses/site-overlay';
import { recordPath } from '@/lib/record';
import { BASE_MAP_TILES, DEFAULT_BASE_MAP_ID } from '@/lib/visualization/geospatial-types';

const plain = BASE_MAP_TILES.find((tile) => tile.id === DEFAULT_BASE_MAP_ID)!;
const FEW = 5;

type Shared = { id: string; members: { id: string; name: string; domain: string }[]; sharedTraits: { key: string; label: string }[]; spreadKm: number | null };
type Answer = { ancestorHypotheses: Shared[]; sitePredictions: SitePrediction[]; stats: { corridorsScanned: number; knownSites: number } };

const km = (distance: number) => `${(Math.round(distance / 100) * 100).toLocaleString('en')} km`;
/** The service writes "music:blues"; a record is found by what follows. */
const path = ({ id, domain }: { id: string; domain: string }) => recordPath(domain, id.slice(id.indexOf(':') + 1));

/**
 * What the records leave open: stretches of known routes with no site near them, and what far-apart traditions share.
 * Having a voice or a scale in common says nothing of descent, so only the fact is given.
 */
export default function HypothesesPage() {
  const [picked, setRoute] = useState<string | null | undefined>(undefined);
  const { data, error, refetch } = useQuery<Answer>({ queryKey: ['/api/hypotheses'] });
  const gaps = useMemo(() => joinAcrossDateLine(data?.sitePredictions ?? []), [data]);
  const bounds = useMemo(() => overlayBounds(gaps), [gaps]);
  // The routes themselves, on the side of the date line that their gaps were brought to
  const { data: known } = useQuery<{ features: { geometry: GeoJSON.LineString; properties: { routeId: string } }[] }>({ queryKey: ['/api/map/routes'], staleTime: Infinity });
  const tracks = useMemo(() => {
    const asked = new Set(gaps.map(({ basedOn }) => basedOn.corridorId));
    const middle = (bounds[0][1] + bounds[1][1]) / 2;
    return (known?.features ?? []).filter(({ properties }) => asked.has(properties.routeId)).map(({ geometry, properties }) => {
      let last = middle;
      const line = geometry.coordinates.map(([lng, lat]): [number, number] => {
        last = lng + 360 * Math.round((last - lng) / 360);
        return [lat, last];
      });
      return { id: properties.routeId, legs: line };
    });
  }, [known, gaps, bounds]);
  const routes = [...Map.groupBy(gaps, ({ basedOn }) => basedOn.corridorId)].map(([id, these]) => ({ id, name: these[0].basedOn.corridorName, count: these.length, far: Math.max(...these.map(({ nearestKnownKm }) => nearestKnownKm)) }));

  // The one with the most gaps is picked out until the reader chooses, to show what choosing does
  const route = picked === undefined ? routes.toSorted((a, b) => b.count - a.count)[0]?.id ?? null : picked;

  return (
    <div className="page" data-testid="hypotheses-page">
      <h1 className="text-3xl sm:text-4xl">Open questions</h1>
      <p className="mt-2 max-w-[65ch] text-muted-foreground">Gaps and echoes that a computer found in the atlas’s own records. They are places to start looking, not findings.</p>

      {error ? (
        <div className="mt-8 space-y-4" role="alert">
          <p>The questions could not be loaded.</p>
          <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
        </div>
      ) : !data ? (
        <div className="mt-8 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the questions" />
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-2xl">Who stopped here?</h2>
            <p className="mt-1 max-w-[65ch] text-muted-foreground">
              {gaps.length === 0 ? "Nothing is on record here yet." : <>People crossed these {gaps.length} places on routes we know of, yet none of the {data.stats.knownSites.toLocaleString('en')} sites on record lies anywhere near. Archaeologists may well know of some: the atlas does not yet.</>}
            </p>
            <div className="mt-4 grid gap-6 lg:grid-cols-[2fr_1fr]">
              <div className="relative h-[420px] overflow-hidden rounded-lg border" data-testid="prediction-map">
                {route !== null && <p className="pointer-events-none absolute right-2 top-2 z-10 max-w-[70%] rounded border bg-card px-2 py-1 font-serif text-highlight sm:hidden">{routes.find(({ id }) => id === route)?.name}</p>}
                <MapContainer key={bounds.join()} bounds={bounds} zoomSnap={0.25} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
                  <LandBackdrop beyond={bounds[1][1] > 180} />
                  <TileLayer url={plain.url} attribution={plain.attribution} className="map-tiles" />
                  {tracks.map(({ id, legs }) => <Polyline key={`${id}-${route}`} positions={legs} interactive={false} pathOptions={{ color: route === id ? 'var(--highlight)' : 'var(--muted-foreground)', weight: route === id ? 3 : 1.5, opacity: route === null || route === id ? 0.8 : 0.3 }} >{route === id && window.innerWidth >= 640 && <Tooltip key={id} permanent direction="top" className="story-territory story-spoken">{routes.find((each) => each.id === id)?.name}</Tooltip>}</Polyline>)}
                  {gaps.map(({ id, center, uncertaintyRadiusKm, nearestKnownKm, basedOn }) => {
                    const dim = route !== null && route !== basedOn.corridorId;
                    const color = dim ? 'var(--muted-foreground)' : 'var(--highlight)';
                    return [
                      route === basedOn.corridorId && <Circle key={`${id}-${dim}`} center={center} radius={uncertaintyRadiusKm * 1000} pathOptions={{ color, weight: 1, dashArray: '4 4', fillColor: color, fillOpacity: 0.12 }}>
                        <Tooltip><strong>{basedOn.corridorName}</strong><br />{km(nearestKnownKm)} to the nearest site on record</Tooltip>
                      </Circle>,
                      <CircleMarker key={`${id}-dot-${dim}`} center={center} radius={4} pathOptions={{ color: 'var(--card)', weight: 1, fillColor: color, fillOpacity: 1 }}>
                        <Tooltip><strong>{basedOn.corridorName}</strong><br />{km(nearestKnownKm)} to the nearest site on record</Tooltip>
                      </CircleMarker>,
                    ];
                  })}
                </MapContainer>
              </div>
              <ul className="border-t">
                {routes.map(({ id, name, count, far }) => (
                  <li key={id} className="border-b">
                    <button type="button" aria-pressed={route === id} onClick={() => setRoute(route === id ? null : id)} className={`w-full px-2 py-3 text-left hover:bg-accent ${route === id ? 'bg-accent' : ''}`}>
                      <span className="block font-medium text-primary">{name}</span>
                      <span className="block text-sm text-muted-foreground">{count === 1 ? `One gap, ${km(far)} from the nearest site in the atlas` : `${count} gaps, up to ${km(far)} from the nearest site`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">Choose a route to pick out its gaps. The lines run straight between the few points on record, and are no track that anyone took. A dashed ring then shows how loosely each place is known.</p>
          </section>

          <section className="mt-14">
            <h2 className="text-2xl">Apart, and alike</h2>
            <p className="mt-1 max-w-[65ch] text-muted-foreground">Traditions from different places that share something no other record here lists. Each may have found it alone, or learned it from a neighbor: the records do not say.</p>
            <ul className="mt-4 grid gap-x-10 md:grid-cols-2">
              {data.ancestorHypotheses.map(({ id, members, sharedTraits, spreadKm }) => (
                <li key={id} className="border-t py-5" data-testid="shared-trait">
                  <h3 className="text-xl first-letter:uppercase">{sharedTraits.map(({ label }) => label).join(', ')}</h3>
                  {spreadKm !== null && <p className="text-sm text-muted-foreground">Up to {km(spreadKm)} apart</p>}
                  <p className="mt-2 leading-7">
                    {members.slice(0, FEW).map((member, i) => <span key={member.id}>{i > 0 && ', '}<Link href={path(member)} className="text-primary underline-offset-4 hover:underline">{member.name}</Link></span>)}
                    {members.length > FEW && <span className="text-muted-foreground"> and {members.length - FEW} more</span>}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
