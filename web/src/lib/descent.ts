export type DescentNode = { id: string; year: number };
/** `loose` ties are influence and the like: drawn, but no line of descent. */
export type DescentTie = { from: string; to: string; loose?: boolean };
export type DescentRow<T> = { node: T; row: number; parent: string | null };

/**
 * Sorts linked nodes into families, the largest first, and gives each node a row of its own below its parent,
 * its children from the latest up, so that no line crosses a name.
 */
export function descentRows<T extends DescentNode>(nodes: T[], ties: DescentTie[]): { rows: DescentRow<T>[]; extra: DescentTie[] }[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const known = ties.filter(({ from, to }) => from !== to && byId.has(from) && byId.has(to));
  const parent = new Map<string, DescentTie>();
  const top = (id: string): string => { const tie = parent.get(id); return tie ? top(tie.from) : id; };
  for (const tie of [...known].sort((a, b) => Number(a.loose ?? false) - Number(b.loose ?? false))) {
    if (!parent.has(tie.to) && top(tie.from) !== tie.to) parent.set(tie.to, tie);
  }
  const children = Map.groupBy(nodes.filter(({ id }) => parent.has(id)), ({ id }) => parent.get(id)!.from);

  // Two trees that share a node through a second tie are one family
  const home = new Map<string, string>();
  const find = (id: string): string => (home.has(id) ? find(home.get(id)!) : id);
  for (const { from, to } of known) {
    const [a, b] = [find(top(from)), find(top(to))];
    if (a !== b) home.set(b, a);
  }
  const roots = nodes.filter(({ id }) => !parent.has(id));
  return Array.from(Map.groupBy(roots, ({ id }) => find(id)).values(), (family) => {
    const rows: DescentRow<T>[] = [];
    const place = (node: T) => {
      rows.push({ node, row: rows.length, parent: parent.get(node.id)?.from ?? null });
      for (const child of (children.get(node.id) ?? []).sort((a, b) => b.year - a.year)) place(child);
    };
    family.sort((a, b) => a.year - b.year).forEach(place);
    const here = new Set(rows.map(({ node }) => node.id));
    return { rows, extra: known.filter((tie) => here.has(tie.to) && parent.get(tie.to) !== tie) };
  }).sort((a, b) => b.rows.length - a.rows.length || a.rows[0].node.year - b.rows[0].node.year);
}

/** A node, everything it goes back to and everything that came of it. */
export function kin(id: string, ties: DescentTie[]): Set<string> {
  const all = new Set([id]);
  for (const [here, there] of [["to", "from"], ["from", "to"]] as const) {
    const queue = [id];
    const seen = new Set(queue);
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      for (const tie of ties) if (tie[here] === at && !seen.has(tie[there])) { seen.add(tie[there]); all.add(tie[there]); queue.push(tie[there]); }
    }
  }
  return all;
}

/** A color for each of the largest branches of a tree, a branch being what came of one child of its first ancestor; the rest share a quiet one. */
export function branchColors(nodes: Pick<DescentNode, "id">[], ties: DescentTie[], colors = 7): Map<string, string> {
  const parents = new Map<string, string>();
  for (const { from, to, loose } of ties) if (!loose && !parents.has(to)) parents.set(to, from);
  const roots = new Map<string, string>();
  const branch = new Map(nodes.map(({ id }) => {
    const way = [id];
    for (let up = parents.get(id); up !== undefined && !way.includes(up); up = parents.get(up)) way.unshift(up);
    roots.set(way[1] ?? way[0], way[0]);
    return [id, way[1] ?? way[0]];
  }));
  const sizes = Map.groupBy(branch.values(), (id) => id);
  const largest = Array.from(sizes, ([id, { length }]) => ({ id, length })).filter(({ length }) => length > 1).sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));
  const color = new Map(Array.from(Map.groupBy(largest, ({ id }) => roots.get(id)).values()).flatMap((tree) => tree.slice(0, colors).map(({ id }, i) => [id, `var(--viz-${i + 1})`] as const)));
  return new Map(Array.from(branch, ([id, of]) => [id, color.get(of) ?? "var(--viz-neutral)"]));
}
