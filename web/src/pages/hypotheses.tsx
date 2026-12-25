import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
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
 * The service offers the second as signs of common ancestry, which having sculpture or a voice is not, so only the fact is given.
 */
export default function HypothesesPage() {
  const [route, setRoute] = useState<string | null>(null);
  const { data, error, refetch } = useQuery<Answer>({ queryKey: ['/api/hypotheses'] });
  const gaps = useMemo(() => joinAcrossDateLine(data?.sitePredictions ?? []), [data]);
  const bounds = useMemo(() => overlayBounds(gaps), [gaps]);
  const routes = [...Map.groupBy(gaps, ({ basedOn }) => basedOn.corridorId)].map(([id, these]) => ({ id, name: these[0].basedOn.corridorName, count: these.length, far: Math.max(...these.map(({ nearestKnownKm }) => nearestKnownKm)) }));

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6" data-testid="hypotheses-page">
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
              People crossed these {gaps.length} places on routes we know of, yet none of the {data.stats.knownSites.toLocaleString('en')} sites on record lies anywhere near. Either nobody has dug there, or the atlas has yet to hear of it.
            </p>
            <div className="mt-4 grid gap-6 lg:grid-cols-[2fr_1fr]">
              <div className="h-[420px] overflow-hidden rounded-lg border" data-testid="prediction-map">
                <MapContainer key={bounds.join()} bounds={bounds} scrollWheelZoom={false} className="record-map z-0 h-full w-full">
                  <LandBackdrop beyond={bounds[1][1] > 180} />
                  <TileLayer url={plain.url} attribution={plain.attribution} className="map-tiles" />
                  {gaps.map(({ id, center, uncertaintyRadiusKm, nearestKnownKm, basedOn }) => {
                    const dim = route !== null && route !== basedOn.corridorId;
                    const color = dim ? 'var(--muted-foreground)' : 'var(--highlight)';
                    return [
                      <Circle key={`${id}-${dim}`} center={center} radius={uncertaintyRadiusKm * 1000} pathOptions={{ color, weight: 1, dashArray: '4 4', fillColor: color, fillOpacity: dim ? 0.03 : 0.12 }}>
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
                      <span className="block font-medium">{name}</span>
                      <span className="block text-sm text-muted-foreground">{count === 1 ? 'One gap' : `${count} gaps`}, up to {km(far)} from a site</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">A dashed ring shows how loosely the place is known. Choose a route to pick out its gaps.</p>
          </section>

          <section className="mt-14">
            <h2 className="text-2xl">Far apart, and alike</h2>
            <p className="mt-1 max-w-[65ch] text-muted-foreground">Traditions a world away from each other that share something. People everywhere sing and carve, so most of these are answers found twice; a few may have travelled.</p>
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
    </main>
  );
}
