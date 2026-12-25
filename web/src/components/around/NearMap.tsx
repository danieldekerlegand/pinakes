import { geoAzimuthalEquidistant, geoPath } from "d3-geo";
import { useMemo } from "react";
import { useWorldOutline } from "@/hooks/use-world-outline";
import type { Site, Spot } from "@/lib/ar/around";

const SIZE = 480;
const REACH = SIZE / 2 - 18;
const EARTH_KM = 6371;

/** The land around a spot, which stays in the middle: every distance and direction from it is true. */
export function NearMap({ spot, reach, sites, chosen, onChoose }: { spot: Spot; reach: number; sites: Site[]; chosen: string | null; onChoose: (id: string) => void }) {
  const { data: world } = useWorldOutline();
  const { land, at } = useMemo(() => {
    const projection = geoAzimuthalEquidistant().rotate([-spot.lng, -spot.lat]).translate([SIZE / 2, SIZE / 2]).scale((REACH / reach) * EARTH_KM).clipAngle(Math.min(179, ((reach * 1.1) / EARTH_KM) * (180 / Math.PI)));
    return { land: world && geoPath(projection)(world), at: (site: Spot) => projection([site.lng, site.lat])! };
  }, [world, spot, reach]);
  const told = sites.find(({ id }) => id === chosen);
  const [x, y] = told ? at(told) : [0, 0];
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Map of ${sites.length} sites within ${reach.toLocaleString("en")} km. The list has the same.`} className="w-full" data-testid="near-map">
      <defs><clipPath id="near-disc"><circle cx={SIZE / 2} cy={SIZE / 2} r={REACH} /></clipPath></defs>
      <circle cx={SIZE / 2} cy={SIZE / 2} r={REACH} fill="var(--map-water)" />
      {land && <path d={land} clipPath="url(#near-disc)" fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={0.75} />}
      {[0.5, 1].map((part) => (
        <g key={part}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={REACH * part} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray={part < 1 ? "3 5" : undefined} />
          <text x={SIZE / 2} y={SIZE / 2 + REACH * part - 6} textAnchor="middle" fontSize={13} fill="var(--foreground)" stroke="var(--map-land)" strokeWidth={3} paintOrder="stroke">{(reach * part).toLocaleString("en")} km</text>
        </g>
      ))}
      <text x={SIZE / 2} y={13} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--foreground)">N</text>
      {told && <line x1={SIZE / 2} y1={SIZE / 2} x2={x} y2={y} stroke="var(--foreground)" strokeWidth={1.5} />}
      {sites.map((site) => (
        <circle key={site.id} cx={at(site)[0]} cy={at(site)[1]} r={site.id === chosen ? 8 : 6} fill={site.id === chosen ? "var(--highlight)" : "var(--primary)"} stroke="var(--card)" strokeWidth={2} className="cursor-pointer" onClick={() => onChoose(site.id)} onMouseEnter={() => onChoose(site.id)} />
      ))}
      <circle cx={SIZE / 2} cy={SIZE / 2} r={5} fill="var(--foreground)" stroke="var(--card)" strokeWidth={2} />
      {told && (
        <text x={x} y={y + (y < 40 ? 26 : -14)} textAnchor={x < 130 ? "start" : x > SIZE - 130 ? "end" : "middle"} fontSize={16} fontWeight={600} fill="var(--foreground)" stroke="var(--map-land)" strokeWidth={4} paintOrder="stroke">{told.name}</text>
      )}
    </svg>
  );
}
