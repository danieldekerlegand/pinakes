type Mark = { x: number; y: number; width: number; height: number };
type Box = { x: number; y: number; width: number; height: number };

const clash = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A corner for the name of each mark, beside, over or under it, covering no other name or mark; null where there is no room. The first marks choose first. */
export function placeLabels(marks: Mark[], width: number, height: number, gap = 8, lines: { x: number; y: number }[] = []): ({ x: number; y: number } | null)[] {
  const taken: Box[] = marks.map(({ x, y }) => ({ x: x - 4, y: y - 4, width: 8, height: 8 }));
  const crossed = (box: Box) => lines.filter((at) => clash(box, { x: at.x - 2, y: at.y - 2, width: 4, height: 4 })).length;
  return marks.map(({ x, y, width: w, height: h }) => {
    let best: { box: Box; over: number } | null = null;
    const corners = [[x + gap, y - h / 2], [x - gap - w, y - h / 2], [x - w / 2, y - gap - h], [x - w / 2, y + gap], [x + gap, y - gap - h], [x + gap, y + gap], [x - gap - w, y - gap - h], [x - gap - w, y + gap]];
    for (const [left, top] of corners) {
      const box = { x: left, y: top, width: w, height: h };
      if (left < 0 || top < 0 || left + w > width || top + h > height || taken.some((other) => clash(box, other))) continue;
      // The first corner that no line runs through, or else the one with the least
      const over = crossed(box);
      if (!best || over < best.over) best = { box, over };
      if (over === 0) break;
    }
    if (!best) return null;
    taken.push(best.box);
    return { x: best.box.x, y: best.box.y };
  });
}
