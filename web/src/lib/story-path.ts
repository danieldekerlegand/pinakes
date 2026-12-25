export type Stop = [lat: number, lng: number];

/**
 * How a story spreads over the map: each stop is reached from the nearest one before it, the short way
 * round the world. A place across the Pacific is given a longitude past 180, so that no line crosses the
 * whole map to reach it.
 */
export function storyPath(stops: Stop[]): { at: Stop[]; legs: [Stop, Stop][] } {
  const at: Stop[] = [];
  const legs: [Stop, Stop][] = [];
  for (const [lat, lng] of stops) {
    let from: Stop | undefined;
    let here: Stop = [lat, lng];
    let shortest = Infinity;
    for (const known of at) {
      const nearest: Stop = [lat, lng + 360 * Math.round((known[1] - lng) / 360)];
      const far = Math.hypot(known[0] - lat, (known[1] - nearest[1]) * Math.cos((((known[0] + lat) / 2) * Math.PI) / 180));
      if (far < shortest) [from, here, shortest] = [known, nearest, far];
    }
    at.push(here);
    if (from && shortest > 0) legs.push([from, here]);
  }
  return { at, legs };
}
