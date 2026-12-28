import { geoEquirectangular, geoInterpolate, geoPath } from "d3-geo";
import { useMemo } from "react";
import { useWorldOutline } from "@/hooks/use-world-outline";

export type Spot = { lat: number; lng: number };

const [WIDTH, HEIGHT] = [720, 276];
// The world without Antarctica, where nobody is asked to look
const projection = geoEquirectangular().scale(WIDTH / (2 * Math.PI)).translate([WIDTH / 2, 164]);
const draw = geoPath(projection);
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] };
const LIMITS = { north: 80, south: -55 };

// Not made anew at each drawing, which would slide the map back after every tap
const middle = (box: HTMLDivElement | null) => box?.scrollTo?.({ left: (box.scrollWidth - box.clientWidth) / 2 });

/** A world to point at: click, tap or use the arrow keys. Once `right` is given, it shows how far off the guess was. */
export function PlacePicker({ guess, onGuess, right }: { guess: Spot | null; onGuess: (spot: Spot) => void; right: Spot | null }) {
  const { data } = useWorldOutline();
  const land = useMemo(() => data && draw(data), [data]);
  const at = ({ lng, lat }: Spot) => projection([lng, lat])!;
  const line = guess && right && draw({
    type: "LineString",
    coordinates: Array.from({ length: 41 }, (_, i) => geoInterpolate([guess.lng, guess.lat], [right.lng, right.lat])(i / 40)),
  });

  const point = (event: React.MouseEvent<SVGSVGElement>) => {
    if (right) return;
    const box = event.currentTarget.getBoundingClientRect();
    const [lng, lat] = projection.invert!([((event.clientX - box.left) / box.width) * WIDTH, ((event.clientY - box.top) / box.height) * HEIGHT])!;
    onGuess({ lat, lng });
  };
  const step = (event: React.KeyboardEvent) => {
    const by = STEPS[event.key];
    if (!by || right) return;
    event.preventDefault();
    const from = guess ?? { lat: 0, lng: 0 };
    const [east, north] = by.map((degrees) => (event.shiftKey ? degrees / 5 : degrees));
    onGuess({ lng: Math.max(-180, Math.min(180, from.lng + east)), lat: Math.max(LIMITS.south, Math.min(LIMITS.north, from.lat + north)) });
  };

  return (
    <div>
      {/* A phone slides along a map that is large enough to point at */}
      <div className="overflow-x-auto" ref={middle}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="application"
        aria-label="World map. Move the marker with the arrow keys, holding Shift for smaller steps."
        tabIndex={right ? -1 : 0}
        onClick={point}
        onKeyDown={step}
        className={`w-full rounded-lg max-sm:w-[640px] max-sm:max-w-none border bg-[var(--map-water)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${right ? "" : "cursor-crosshair"}`}
        data-testid="quiz-map"
      >
        {land && <path d={land} fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={0.5} />}
        {line && <path d={line} fill="none" stroke="var(--foreground)" strokeWidth={1.5} strokeDasharray="4 4" />}
        {guess && <circle cx={at(guess)[0]} cy={at(guess)[1]} r={7} fill="var(--highlight)" stroke="var(--card)" strokeWidth={2} data-testid="quiz-guess" />}
        {right && <circle cx={at(right)[0]} cy={at(right)[1]} r={8} fill="var(--success)" stroke="var(--card)" strokeWidth={2} />}
      </svg>
      </div>
      <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
        {right
          ? <span className="flex flex-wrap gap-x-5"><Dot color="var(--highlight)">Your guess</Dot><Dot color="var(--success)">The answer</Dot></span>
          : guess
            ? `Marked at ${Math.abs(Math.round(guess.lat))}° ${guess.lat < 0 ? "south" : "north"}, ${Math.abs(Math.round(guess.lng))}° ${guess.lng < 0 ? "west" : "east"}`
            : <>Choose a place on the map.<span className="sm:hidden"> Slide it sideways to see the rest.</span></>}
      </p>
    </div>
  );
}

function Dot({ color, children }: { color: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{children}</span>;
}
