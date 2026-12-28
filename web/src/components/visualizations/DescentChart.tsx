import { useMemo, type ReactNode } from "react";
import { scaleLinear } from "d3";
import { useTip, useWidth } from "@/components/data-explorer/chart";
import { formatYear } from "@/lib/data-explorer/format-year";
import { descentRows, type DescentNode, type DescentTie } from "@/lib/descent";
import { cn } from "@/lib/utils";

export type ChartNode = DescentNode & { name: string; color?: string; aside?: ReactNode; /** Its year is when it had finished forming, not when it began */ formed?: boolean; lines?: (string | undefined)[] };

const ROW = 26;
const roomFor = ({ name, aside }: ChartNode) => 24 + name.length * 7 + (aside ? 80 : 0);

/** Who came from whom, on a scale of years that stays in view. A row to each, so a name is never covered. */
export function DescentChart({ nodes: given, ties, lit, chosen, onChoose, label }: {
  nodes: ChartNode[];
  ties: DescentTie[];
  /** What stands out, when anything does */
  lit?: Set<string> | null;
  chosen?: string | null;
  onChoose: (id: string) => void;
  label: string;
}) {
  const [ref, width] = useWidth();
  const { bind, node: tip } = useTip();
  // A phone has no room for a scale fine enough to read a year from, so each name brings its own
  const nodes = useMemo(() => (width > 0 && width < 640 ? given.map((node) => ({ ...node, aside: node.aside ?? <span className="text-xs text-muted-foreground">{formatYear(node.year)}</span> })) : given), [given, width]);
  const families = useMemo(() => descentRows(nodes, ties), [nodes, ties]);
  // How far each stands from the first of its line: on a phone the names step in by this, and bring their years
  const depths = useMemo(() => {
    const depth = new Map<string, number>();
    for (const { rows } of families) for (const { node, parent } of rows) depth.set(node.id, parent ? (depth.get(parent) ?? 0) + 1 : 0);
    return depth;
  }, [families]);
  const stepped = width > 0 && width < 640;
  const { x, squeezed } = useMemo(() => {
    const years = nodes.map(({ year }) => year).sort((a, b) => a - b);
    const [first, last] = [years[0] ?? 0, Math.max(years.at(-1) ?? 0, (years[0] ?? 0) + 1)];
    // A handful far older than the rest would leave them half the width, so the years before the rest are squeezed
    const rest = Math.floor((years[Math.ceil(years.length * 0.05)] ?? first) / 1000) * 1000;
    if (width >= 600 && rest - first > (last - first) * 0.3) {
      const strip = width * 0.14;
      const right = Math.min(...nodes.filter(({ year }) => year > rest).map((node) => strip + (width - roomFor(node) - strip) / Math.max(0.05, (node.year - rest) / (last - rest))));
      return { x: scaleLinear().domain([first, rest, last]).range([10, strip, Math.max(width / 2, Math.min(width - 24, right))]), squeezed: rest };
    }
    // As wide as leaves room for the name after each dot; a phone keeps a third of its width for the scale
    const right = Math.min(...nodes.map((node) => 10 + (width - roomFor(node) - 10) / Math.max(0.05, (node.year - first) / (last - first))));
    return { x: scaleLinear().domain([first, last]).range([10, Math.max(width / 3, Math.min(width - 24, right))]), squeezed: null };
  }, [nodes, width]);
  const steps = Math.max(2, Math.floor(width / 110));
  const across = (node: ChartNode) => (stepped ? 10 + (depths.get(node.id) ?? 0) * 18 : x(node.year));
  const ticks = stepped ? [] : (squeezed === null ? x.ticks(steps) : [Math.ceil(x.domain()[0] / 1000) * 1000, ...scaleLinear().domain([squeezed, x.domain()[2]]).ticks(steps - 2)]).filter((year) => x(year) >= 0 && x(year) < width - 36)
    // From the latest back, so that where years lie close the crowded early ones go without
    .reduceRight<number[]>((kept, year) => (kept.length === 0 || x(kept[0]) - x(year) >= 64 ? [year, ...kept] : kept), []);
  const looseTies = useMemo(() => new Set(ties.filter(({ loose }) => loose).map(({ from, to }) => `${from}>${to}`)), [ties]);

  return (
    <div ref={ref} className="text-[13px]" data-testid="descent-chart">
      {width > 0 && nodes.length > 0 && (
        <>
          {squeezed !== null && <p className="py-2 text-sm text-muted-foreground">The shaded years, before {formatYear(squeezed)}, are drawn closer together than the rest.</p>}
          {!stepped && <div className="sticky top-0 z-10 h-7 border-b bg-background text-xs" aria-hidden="true">
            {ticks.map((year, i) => (
              <span key={year} className={cn("absolute top-1.5 whitespace-nowrap text-muted-foreground", !(i === 0 && x(year) < 36) && "-translate-x-1/2")} style={{ left: i === 0 && x(year) < 36 ? 0 : x(year) }}>
                {year === 0 ? "1 CE" : formatYear(year)}
              </span>
            ))}
          </div>}
          <div className="relative" role="group" aria-label={label}>
            {squeezed !== null && <div className="absolute inset-y-0 left-0 bg-muted/70" style={{ width: x(squeezed) }} aria-hidden="true" />}
            <div aria-hidden="true">{ticks.map((year) => <span key={year} className="absolute inset-y-0 w-px bg-border/60" style={{ left: x(year) }} />)}</div>
            {families.map(({ rows, extra }) => {
              const at = new Map(rows.map(({ node, row }) => [node.id, { left: across(node), y: row * ROW + ROW / 2 }]));
              const line = (from: string, to: string, extraTie = false) => {
                const [a, b] = [at.get(from)!, at.get(to)!];
                const faint = lit && !(lit.has(from) && lit.has(to));
                return (
                  <path key={`${from}>${to}`} d={`M${a.left},${a.y}V${b.y}H${b.left}`} fill="none" strokeWidth={lit && !faint ? 2 : 1.5}
                    strokeDasharray={extraTie || looseTies.has(`${from}>${to}`) ? "3 4" : undefined}
                    className={lit && !faint ? "stroke-primary" : "stroke-muted-foreground"} opacity={faint ? 0.2 : lit ? 1 : 0.55} />
                );
              };
              return (
                <ul key={rows[0].node.id} className="relative my-3 border-b pb-3">
                  <svg className="absolute left-0 top-0 overflow-visible" width={width} height={rows.length * ROW} aria-hidden="true">
                    {rows.map(({ node, parent }) => parent && line(parent, node.id))}
                    {extra.map(({ from, to }) => line(from, to, true))}
                  </svg>
                  {rows.map(({ node }) => {
                    const { left } = at.get(node.id)!;
                    const before = !stepped && left + roomFor(node) > width + 1;
                    const { onPointerDown: _tap, ...hover } = bind({ title: node.name, lines: node.lines });
                    return (
                      <li key={node.id} className="relative" style={{ height: ROW }}>
                        <button type="button" data-mark onClick={() => onChoose(node.id)} aria-pressed={chosen === undefined ? undefined : chosen === node.id}
                          className={cn("group absolute top-0 flex h-full items-center gap-1.5 whitespace-nowrap rounded outline-none focus-visible:ring-2 focus-visible:ring-ring", before && "flex-row-reverse", lit && !lit.has(node.id) && "opacity-30")}
                          style={before ? { right: width - left - 6 } : { left: left - 6 }} {...hover}>
                          <span className={cn("h-3 w-3 shrink-0 rounded-full ring-2 ring-background", chosen === node.id && "ring-primary")} style={node.formed ? { border: `2.5px solid ${node.color ?? "var(--primary)"}`, background: "var(--background)" } : { background: node.color ?? "var(--primary)" }} />
                          <span className={cn("bg-background px-0.5 group-hover:underline", chosen === node.id && "font-semibold")}>{node.name}</span>
                          {node.aside}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              );
            })}
          </div>
        </>
      )}
      {tip}
    </div>
  );
}
