import { useMemo } from "react";
import { useWidth } from "@/components/data-explorer/chart";
import { LandShape } from "@/components/stories/RouteThumbnail";
import { placeLabels } from "@/lib/place-labels";
import type { Family, Word } from "@/lib/etymology";

export type Place = { lat: number; lng: number };
type Stop = { word: Word; at: readonly [number, number]; main: boolean; order?: number };
type Leg = { from: string; to: string; main: boolean; step: number };

const key = ({ word, language }: Word) => `${language}/${word}`;
/** On the land shape, which is a thousand units round. */
const project = ({ lat, lng }: Place) => [500 + (lng * 1000) / 360, 250 - (lat * 1000) / 360] as const;

/** Where a word was said before it came here, and where else its forebears went. */
export function WordJourney({ family, placeOf, nameOf }: { family: Family; placeOf: (language: string) => Place | null; nameOf: (language: string) => string }) {
  const { stops, legs } = useMemo(() => {
    const stops = new Map<string, Stop>();
    const legs: Leg[] = [];
    const stop = (word: Word, main: boolean) => {
      const place = placeOf(word.language);
      if (place && !stops.has(key(word))) stops.set(key(word), { word, at: project(place), main });
      return place ? key(word) : null;
    };
    const leg = (from: string | null, to: string | null, main: boolean, step: number) => {
      if (from && to && !legs.some((each) => each.from === from && each.to === to)) legs.push({ from, to, main, step });
    };
    let last = 0;
    family.origins.forEach((way) => way.forEach((word, i) => {
      const here = stop(word, true);
      if (i > 0) leg(stop(way[i - 1], true), here, true, i);
      last = Math.max(last, i);
    }));
    family.sisters.forEach(({ from, words }) => words.forEach((word) => leg(stop(from, true), stop(word, false), false, last + 1)));
    // The longest way on record is numbered, so that the eye can follow it
    const longest = [...family.origins].sort((a, b) => b.length - a.length)[0] ?? [];
    longest.filter((word) => stops.has(key(word))).forEach((word, i) => { stops.get(key(word))!.order = i + 1; });
    const start = stop(family.word, true);
    family.descendants.forEach((word) => leg(start, stop(word, false), false, last + 1));
    return { stops, legs };
  }, [family, placeOf]);

  // One place, or words all said in it, make no journey
  return new Set(Array.from(stops.values(), ({ at }) => String(at))).size < 2 ? null : <JourneyMap stops={stops} legs={legs} nameOf={nameOf} />;
}

function JourneyMap({ stops, legs, nameOf }: { stops: Map<string, Stop>; legs: Leg[]; nameOf: (language: string) => string }) {
  const [ref, width] = useWidth();
  const height = width < 640 ? 280 : 380;
  const points = Array.from(stops.values(), ({ at }) => at);
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const across = Math.max(110, (right - left) * 1.45, ((bottom - top) * 1.6 * width) / height);
  const scale = width / across;
  const corner = [(left + right - across) / 2, (top + bottom - height / scale) / 2];
  const put = ([x, y]: readonly [number, number]) => ({ x: (x - corner[0]) * scale, y: (y - corner[1]) * scale });
  const drawn = Array.from(stops, ([id, { word, at, main, order }]) => ({ id, word, main, order, ...put(at) })).sort((a, b) => Number(b.main) - Number(a.main));
  const bend = (from: string, to: string) => {
    const [a, b] = [put(stops.get(from)!.at), put(stops.get(to)!.at)];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    // Bent to the north, as a way over the globe is
    const side = dx >= 0 ? 1 : -1;
    return { a, b, by: { x: (a.x + b.x) / 2 + dy * 0.18 * side, y: (a.y + b.y) / 2 - dx * 0.18 * side } };
  };
  const along = legs.filter(({ main }) => main).flatMap(({ from, to }) => {
    const { a, b, by } = bend(from, to);
    return Array.from({ length: 41 }, (_, i) => i / 40).map((t) => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * by.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * by.y + t * t * b.y }));
  });
  const labels = placeLabels(drawn.map(({ word, main, x, y }) => ({ x, y, width: Math.max(word.word.length * (main ? 10 : 8), nameOf(word.language).length * 6.2) + 8, height: main ? 40 : 34 })), width, height, 8, along);
  const curve = (from: string, to: string) => {
    const { a, b, by } = bend(from, to);
    return `M${a.x},${a.y}Q${by.x},${by.y} ${b.x},${b.y}`;
  };

  return (
    <figure data-testid="word-journey">
      <LandShape />
      <div ref={ref} className="relative overflow-hidden rounded-lg border" style={{ height, background: "var(--map-water)" }}>
        {width > 0 && (
          <>
            <svg width={width} height={height} className="absolute inset-0" aria-hidden="true">
              <use href="#story-land" transform={`scale(${scale}) translate(${-corner[0]} ${-corner[1]})`} fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={1 / scale} />
              {[...legs].sort((a, b) => Number(a.main) - Number(b.main)).map(({ from, to, main, step }) => (
                <path key={`${from} ${to}`} d={curve(from, to)} pathLength={1} fill="none" className="journey-leg" stroke={main ? "var(--highlight)" : "var(--primary)"} strokeWidth={main ? 3 : 1.25} opacity={main ? 1 : 0.55} style={{ animationDelay: `${(step - 1) * 0.6}s` }} />
              ))}
              {drawn.map(({ id, main, order, x, y }) => <circle key={id} cx={x} cy={y} r={order ? 10 : main ? 6 : 4} fill={main ? "var(--highlight)" : "var(--primary)"} stroke="var(--card)" strokeWidth={2} />)}
              {drawn.map(({ id, order, x, y }) => order && <text key={id} x={x} y={y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--card)">{order}</text>)}
            </svg>
            <ul>
              {drawn.map(({ id, word, main }, i) => labels[i] && (
                <li key={id} className="absolute whitespace-nowrap px-1 leading-tight [text-shadow:0_0_3px_var(--map-land),0_0_3px_var(--map-land),0_0_6px_var(--map-land)]" style={{ left: labels[i].x, top: labels[i].y }}>
                  <span className={`block font-serif ${main ? "text-lg font-semibold leading-5" : "text-sm leading-4"}`}>{word.word}</span>
                  <span className="block text-xs text-foreground">{nameOf(word.language)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <figcaption className="mt-2 text-sm text-muted-foreground">The numbers follow the longest way on record, and the thin lines lead to its relatives. Each word stands where the atlas places its language, so a line joins two languages and is not the road that was taken.</figcaption>
    </figure>
  );
}
