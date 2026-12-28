import { useEffect, useMemo, useRef, useState } from 'react';
import { cluster, hierarchy, linkRadial, pointer, select, zoom, zoomIdentity, zoomTransform, type HierarchyPointLink, type HierarchyPointNode, type ZoomBehavior } from 'd3';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { Button } from '@/components/ui/button';
import { useVisualization } from '@/contexts/VisualizationContext';
import { type Branch, CLEARER, NOT_FAMILIES, outline } from '@/lib/visualization/family-outline';
import type { TreeNode } from '@/lib/visualization/types';
import { useVisualizationResize } from './hooks/useVisualizationResize';

interface LanguageNetworkViewProps {
  treeData: TreeNode[];
  onNodeClick?: (id: string, type: 'family' | 'language') => void;
}

type Datum = { id: string; name: string; branch?: Branch };
type Point = HierarchyPointNode<Datum>;
const COLORS = Array.from({ length: 7 }, (_, i) => `var(--viz-${i + 1})`);
const OTHER = 'var(--muted-foreground)';
/** Room on the rim for one name, and beyond it for the length of one */
const ROOM = 13;
const BEYOND = 130;
/** Named from far off, where there is no room for every language */
const KNOWN = new Set('eng deu nld swe fra spa por ita ron rus pol ukr ell hin ben urd pan mar fas pes sqi hye lit gle cmn yue mya bod arb arz heb amh hau som ind msa tgl mri haw mlg swh swa zul yor ibo lin tur uzb kaz fin hun est tam tel kan mal vie khm tha lao kat jpn kor nav que nah'.split(' '));

const called = (branch: Branch) => CLEARER[branch.node.name] ?? branch.node.name;
const place = ({ x, y }: { x: number; y: number }): [number, number] => [y * Math.sin(x), -y * Math.cos(x)];

/** The branches that tell a family apart, the largest first. One that holds nearly the whole family says little, so its own branches stand in for it. */
export function mainBranches(root: Branch): Branch[] {
  const [largest, ...rest] = root.branches;
  return largest && largest.branches.length > 0 && largest.languages > root.languages * 0.8 ? [...mainBranches(largest), ...rest].sort((a, b) => b.languages - a.languages) : root.branches;
}

/** The way from a top family down to a branch, both included. */
function wayTo(branches: Branch[], id: string): Branch[] | undefined {
  for (const branch of branches) {
    if (branch.node.id === id) return [branch];
    const below = wayTo(branch.branches, id);
    if (below) return [branch, ...below];
  }
}

/** One family as a tree grown outwards from its root, its languages around the rim, each branch in a color of its own. */
export function LanguageNetworkView({ treeData, onNodeClick }: LanguageNetworkViewProps) {
  const { isLanguageSelected } = useVisualization();
  const families = useMemo(() => treeData.map(outline).filter(({ node, languages }) => languages > 1 && !NOT_FAMILIES.has(node.name)).sort((a, b) => b.languages - a.languages), [treeData]);
  // The one most readers speak a language of, while the filters leave it there
  const [chosen, setChosen] = useState('indo_european');
  const way = useMemo(() => wayTo(families, chosen) ?? families.slice(0, 1), [families, chosen]);
  const root = way.at(-1);
  const main = useMemo(() => (root ? mainBranches(root).filter(({ languages }) => languages > 0) : []), [root]);

  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const { width, height } = useVisualizationResize(boxRef);
  const [near, setNear] = useState<{ point: Point; x: number; y: number } | null>(null);

  // From the middle to the nearest edge
  const room = Math.min(width, height) / 2 - 12;

  const drawn = useMemo(() => {
    if (!root) return null;
    // Small families keep within what the screen has room for, names and all
    const radius = Math.max((root.languages * ROOM) / (2 * Math.PI), Math.min(170, Math.max(40, room - BEYOND)));
    const datum = (branch: Branch): Datum => ({ id: branch.node.id, name: called(branch), branch });
    const tree = cluster<Datum>().size([2 * Math.PI, radius]).separation(() => 1)(
      hierarchy<Datum>(datum(root), ({ branch }) => branch && [...branch.branches.filter(({ languages }) => languages > 0).map(datum), ...branch.leaves.map(({ id, name }) => ({ id, name }))]),
    );
    const colors = new Map(main.map(({ node }, i) => [node.id, COLORS[i] ?? OTHER]));
    const color = new Map<Point, string>();
    tree.each((point) => color.set(point, colors.get(point.data.id) ?? (point.parent ? color.get(point.parent)! : OTHER)));
    const points = tree.descendants();
    const branches = points.filter(({ data, parent }) => data.branch && parent).sort((a, b) => b.data.branch!.languages - a.data.branch!.languages);
    return { radius, points, color, links: tree.links(), names: [
      points[0],
      ...branches.filter(({ data }) => colors.has(data.id)), ...points.filter(({ data }) => !data.branch && KNOWN.has(data.id)), ...branches.filter(({ data }) => !colors.has(data.id)),
    ] };
  }, [root, main, room]);

  // The names of branches keep one size on the screen. The larger branch keeps its own where two would meet, and none reaches the names on the rim
  useEffect(() => {
    if (!drawn || !svgRef.current || !groupRef.current || width === 0 || height === 0) return;
    const svg = select(svgRef.current);
    const group = groupRef.current;
    const labels = Array.from(group.querySelectorAll<SVGTextElement>('[data-branch]'), (el) => ({ el, at: place(drawn.names[Number(el.dataset.branch)]), half: 0 }));
    for (const label of labels) label.half = (label.el.textContent!.length * Number(label.el.getAttribute('font-size')) * 0.57) / 2 + 4;
    const named = room / (drawn.radius + BEYOND);
    const fits = named * ROOM > 9;
    const start = Math.min(1.4, fits ? named : room / (drawn.radius + 6));
    const show = ({ k, x, y }: { k: number; x: number; y: number }) => {
      const languagesNamed = k * ROOM > 9 && (fits || k > start * 1.2);
      group.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
      group.style.setProperty('--dot', String(Math.min(4, 2.5 / k)));
      group.toggleAttribute('data-named', languagesNamed);
      const kept: { x: number; y: number; half: number }[] = [];
      for (const { el, at: own, half } of labels) {
        // Where its own place is taken, a name moves out along its branch
        const from = Math.hypot(own[0], own[1]);
        for (const out of Number(el.getAttribute('font-size')) > 12 && from > 0 ? [from, 0.2, 0.3, 0.4, 0.5, 0.6].map((share, i) => (i ? share * drawn.radius : share)) : [from]) {
        const at = from > 0 ? [(own[0] / from) * out, (own[1] / from) * out] : own;
        const [sx, sy] = [at[0] * k + x, at[1] * k + y];
        const inside = sx > half && sx < width - half && sy > 14 && sy < height - 6;
        const reach = Math.hypot(Math.abs(at[0]) * k + half, Math.max(Math.abs(at[1] * k - 21), Math.abs(at[1] * k)));
        const free = inside && !(languagesNamed && reach > (drawn.radius + 6) * k) && kept.every((other) => Math.abs(other.x - sx) > other.half + half || Math.abs(other.y - sy) > 23);
        el.style.display = free ? '' : 'none';
        if (!free) continue;
        el.setAttribute('transform', `translate(${at[0]},${at[1]}) scale(${1 / k})`);
        kept.push({ x: sx, y: sy, half });
        break;
        }
      }
    };
    const home = zoomIdentity.translate(width / 2, height / 2).scale(start);
    const behavior = zoom<SVGSVGElement, unknown>().scaleExtent([start * 0.8, 4]).on('zoom', ({ transform }) => { show(transform); setNear(null); });
    zoomRef.current = behavior;
    svg.call(behavior).on('dblclick.zoom', null);
    svg.property('home', home);
    svg.call(behavior.transform, home);
    return () => { svg.on('.zoom', null); };
  }, [drawn, width, height, room]);

  if (!root || !drawn) return <p className="p-10 text-center text-muted-foreground">{treeData.length === 0 ? 'No language fits your choices.' : 'None of the languages that fit your choices has a relative among them, so there is no network to draw.'}</p>;

  const nearest = (event: React.PointerEvent | React.MouseEvent) => {
    const [px, py] = pointer(event, groupRef.current);
    const scale = groupRef.current!.getCTM()!.a;
    let best: Point | null = null;
    let least = 18 / scale;
    for (const point of drawn.points) {
      const [x, y] = place(point);
      const away = Math.hypot(x - px, y - py);
      if (away < least) [best, least] = [point, away];
    }
    return best;
  };
  const choose = (point: Point) => {
    setNear(null);
    if (point.data.branch) { if (point.parent) setChosen(point.data.id); } else onNodeClick?.(point.data.id, 'language');
  };
  const by = (factor: number) => {
    if (!svgRef.current || !zoomRef.current) return;
    const svg = select(svgRef.current);
    const { k, x, y } = zoomTransform(svgRef.current);
    // The middle of the ring is empty, so going closer from there goes to its right side, where names lie level
    if (factor > 1 && Math.hypot(width / 2 - x, height / 2 - y) < (drawn.radius * k) / 2) {
      zoomRef.current.transform(svg, zoomIdentity.translate(width / 2, height / 2).scale(Math.min(4, k * factor)).translate(-drawn.radius, 0));
    } else zoomRef.current.scaleBy(svg, factor);
  };
  const path = linkRadial<HierarchyPointLink<Datum>, Point>().angle(({ x }) => x).radius(({ y }) => y);

  return (
    <div className="flex h-full flex-col bg-background low:flex-row lg:flex-row" data-testid="family-network">
      <div className="shrink-0 border-b p-4 max-lg:max-h-[45%] low:!max-h-none low:w-60 low:overflow-y-auto lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <LanguagePicker label="Family" what="family" languages={families.map(({ node }) => ({ id: node.id, name: node.name }))} value={way[0].node.id} onChange={setChosen} />
        {way.length > 1 && (
          <nav aria-label="Where this branch lies" className="mt-2 flex flex-wrap items-center gap-x-1 text-sm">
            {way.slice(0, -1).map((branch) => <span key={branch.node.id}><button type="button" onClick={() => setChosen(branch.node.id)} className="min-h-8 text-primary underline underline-offset-4">{called(branch)}</button> ›</span>)}
            <span className="font-medium">{called(root)}</span>
          </nav>
        )}
        <p className="mt-3 text-sm text-muted-foreground"><span data-testid="network-count">{root.languages.toLocaleString('en')} languages</span> around the rim. Choose a branch to grow it on its own.</p>
        <ul className="mt-3 max-lg:flex low:flex-wrap max-lg:gap-2 max-lg:overflow-x-auto max-lg:pb-1">
          {main.map((branch, i) => (
            <li key={branch.node.id} className="max-lg:shrink-0">
              <button type="button" onClick={() => setChosen(branch.node.id)} className="flex min-h-10 w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-accent max-lg:border">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: COLORS[i] ?? OTHER }} aria-hidden="true" />
                <span className="flex-1">{called(branch)}</span>
                <span className="tabular-nums text-muted-foreground">{branch.languages.toLocaleString('en')}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div ref={boxRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <svg
          ref={svgRef} width={width} height={height} role="img" className="block cursor-grab touch-none active:cursor-grabbing"
          aria-label={`${called(root)} as a tree, from its root to its ${root.languages.toLocaleString('en')} languages. The Family tree lists the same as text.`}
          onPointerMove={(e) => { const point = e.buttons ? null : nearest(e); const box = boxRef.current!.getBoundingClientRect(); setNear(point && { point, x: e.clientX - box.left, y: e.clientY - box.top }); }}
          onPointerLeave={() => setNear(null)}
          onClick={(e) => { const point = nearest(e); if (point) choose(point); }}
        >
          <g ref={groupRef} className="group/net">
            {drawn.links.map((link) => <path key={`${link.source.data.id}>${link.target.data.id}`} d={path(link) ?? undefined} fill="none" stroke={drawn.color.get(link.target)} strokeOpacity={0.55} strokeWidth={link.target.data.branch ? 1.6 : 1} vectorEffect="non-scaling-stroke" />)}
            {drawn.points.map((point) => {
              const [x, y] = place(point);
              const picked = !point.data.branch && isLanguageSelected(point.data.id);
              return <circle key={point.data.id} cx={x} cy={y} fill={picked ? 'var(--highlight)' : drawn.color.get(point)} className={picked ? '[r:calc(var(--dot)*2px)]' : '[r:calc(var(--dot)*1px)]'} data-dot={point.data.branch ? 'branch' : 'language'} />;
            })}
            <g className="hidden group-data-[named]/net:inline" fontSize={11} fill="var(--foreground)">
              {drawn.points.filter(({ data }) => !data.branch).map((point) => {
                const left = point.x > Math.PI;
                return <text key={point.data.id} dy="0.32em" textAnchor={left ? 'end' : 'start'} transform={`rotate(${(point.x * 180) / Math.PI - 90}) translate(${point.y + 8},0)${left ? ' rotate(180)' : ''}`}>{point.data.name.length > 22 ? `${point.data.name.slice(0, 21)}…` : point.data.name}</text>;
              })}
            </g>
            {drawn.names.map(({ data }, i) => <text key={data.id} data-branch={i} textAnchor="middle" dy="-0.5em" fontSize={i === 0 ? 17 : main.some(({ node }) => node.id === data.id) ? 15 : 12} fontWeight={i === 0 || main.some(({ node }) => node.id === data.id) ? 700 : 400} fill={data.branch ? 'var(--muted-foreground)' : 'var(--foreground)'} className={main.some(({ node }) => node.id === data.id) ? '[fill:var(--foreground)]' : undefined} stroke="var(--background)" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">{data.name}</text>)}
          </g>
        </svg>
        {near && (
          <div className="pointer-events-none absolute z-10 max-w-64 rounded-md border bg-popover px-3 py-2 text-sm shadow-md" style={{ left: Math.min(near.x + 14, Math.max(0, width - 270)), top: Math.min(near.y + 14, Math.max(0, height - 80)) }}>
            <p className="font-medium">{near.point.data.name}</p>
            <p className="text-muted-foreground">{near.point.data.branch ? `${near.point.data.branch.languages.toLocaleString('en')} languages` : near.point.parent?.data.name}</p>
          </div>
        )}
        <div className="absolute right-3 top-3 flex gap-1 lg:bottom-3 lg:top-auto lg:flex-col">
          <Button variant="outline" size="icon" className="h-11 w-11 bg-card" aria-label="Closer" onClick={() => by(1.6)}><Plus className="h-4 w-4" aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" className="h-11 w-11 bg-card" aria-label="Further away" onClick={() => by(1 / 1.6)}><Minus className="h-4 w-4" aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" className="h-11 w-11 bg-card" aria-label="The whole family again" onClick={() => { const svg = select(svgRef.current!); if (zoomRef.current) svg.call(zoomRef.current.transform, svg.property('home')); }}><RotateCcw className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
      </div>
    </div>
  );
}
