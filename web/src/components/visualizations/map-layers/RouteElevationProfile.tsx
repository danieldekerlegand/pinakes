import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Position } from 'geojson';
import { ELEVATION_SOURCE, sampleElevations } from '../../../lib/geo/elevation-tiles';
import type { IsLand } from '../../../lib/geo/land-mask';
import {
  buildElevationProfile, COAST_MARGIN_KM,
  type ElevationProfile,
} from '../../../lib/visualization/terrain-route-utils';

interface RouteElevationProfileProps {
  routeId: string;
  coordinates: Position[];
  isLand: IsLand;
  color: string;
}

/** Real elevation under a route's drawn line. Tiles are fetched when it first mounts. */
export function RouteElevationProfile({
  routeId,
  coordinates,
  isLand,
  color,
}: RouteElevationProfileProps) {
  const { data: profile, isPending, isError } = useQuery({
    queryKey: ['route-elevation', routeId, coordinates],
    queryFn: () => buildElevationProfile(coordinates, isLand, sampleElevations),
    staleTime: Infinity,
    retry: 1,
    // Offline, fail and say so instead of waiting for a connection.
    networkMode: 'always',
  });

  return (
    <figure className="m-0">
      <figcaption className="text-xs font-medium text-muted-foreground">Elevation along the drawn line</figcaption>
      {isPending ? (
        <div className="mt-1 h-[50px] animate-pulse rounded bg-muted" role="status">
          <span className="sr-only">Loading elevation</span>
        </div>
      ) : isError ? (
        <p className="!my-1 text-xs text-muted-foreground">Elevation data could not be loaded.</p>
      ) : (
        profile ? (
          <>
            <ProfileChart profile={profile} color={color} />
            <p className="!my-1 text-[10px] leading-snug text-muted-foreground">
              Sampled every {Math.max(1, Math.round(profile.sampleSpacing))} km over{' '}
              {Math.round(profile.totalDistance).toLocaleString('en')} km. Elevation: {ELEVATION_SOURCE}. The sea is drawn at 0 m,
              and so is anything below sea level within {COAST_MARGIN_KM} km of it.
            </p>
          </>
        ) : (
          <p className="!my-1 text-xs text-muted-foreground">The line touches too little land to sample.</p>
        )
      )}
    </figure>
  );
}

const WIDTH = 220;
const HEIGHT = 50;

const metres = (m: number) => `${Math.round(m).toLocaleString('en')} m`;

export function ProfileChart({ profile, color }: { profile: ElevationProfile; color: string }) {
  const gradientId = useId();
  const { points, minElevation, maxElevation, totalDistance } = profile;

  // Sea level is always in frame, so a plateau reads as high rather than as flat.
  const floor = Math.min(0, minElevation);
  const range = Math.max(maxElevation, 0) - floor || 1;
  const x = (km: number) => (km / totalDistance) * WIDTH;
  const y = (m: number) => 1 + (1 - (m - floor) / range) * (HEIGHT - 2);
  const line = points.map((p) => `${x(p.distance).toFixed(1)},${y(p.elevation).toFixed(1)}`).join(' L');

  return (
    <>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-1 block w-full"
        role="img"
        aria-label={`From ${metres(minElevation)} to ${metres(maxElevation)} over ${Math.round(totalDistance).toLocaleString('en')} km`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.4} />
            <stop offset="100%" stopColor={color} stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <path d={`M${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`} fill={`url(#${gradientId})`} />
        <path d={`M${line}`} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      </svg>
      <div className="mt-0.5 flex justify-between text-[11px] text-muted-foreground">
        <span>Lowest {metres(minElevation)}</span>
        <span>Highest {metres(maxElevation)}</span>
      </div>
    </>
  );
}
