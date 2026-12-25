/** Gives each span the first lane in which nothing lies over it. Takes them in order of `from`, and orders them so itself. */
export function packLanes<T extends { from: number; to: number }>(spans: T[], gap = 6): { placed: (T & { lane: number })[]; lanes: number } {
  const ends: number[] = [];
  const placed = [...spans].sort((a, b) => a.from - b.from).map((span) => {
    let lane = ends.findIndex((end) => end + gap <= span.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = span.to;
    return { ...span, lane };
  });
  return { placed, lanes: ends.length };
}
