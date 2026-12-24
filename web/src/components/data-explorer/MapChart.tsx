import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { geoArea, geoEqualEarth, geoGraticule10, geoPath, select, zoom, zoomIdentity, type ZoomBehavior } from 'd3';
import type { Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { Button } from '@/components/ui/button';
import type { MapModel, View } from '@/lib/data-explorer/models';
import { useTip, useWidth, type Tip } from './chart';

const projectionFor = (width: number) => geoEqualEarth().fitWidth(width, { type: 'Sphere' });

/** d3 fills whichever side of a ring its winding names, so point every ring at the smaller. */
function rewind(rings: [number, number][][]): Polygon {
  const polygon: Polygon = { type: 'Polygon', coordinates: rings };
  return geoArea(polygon) > 2 * Math.PI
    ? { type: 'Polygon', coordinates: rings.map((r) => [...r].reverse()) }
    : polygon;
}

type Hit = Tip & { x: number; y: number };

export function MapChart({ view }: { view: View<MapModel> }) {
  const { points, lines, areas } = view.model;
  const [ref, width] = useWidth();
  const { bind, show, hide, node: tip } = useTip();
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [transform, setTransform] = useState(zoomIdentity);
  const [hit, setHit] = useState<Hit | null>(null);

  const { data: world, isError } = useQuery({
    queryKey: ['world-outline'],
    queryFn: async () => {
      const topology = (await import('world-atlas/land-110m.json')).default as unknown as Topology;
      return feature(topology, topology.objects.land as GeometryCollection);
    },
    staleTime: Infinity,
    networkMode: 'always',
  });

  const drawn = useMemo(() => {
    if (width === 0) return null;
    const projection = projectionFor(width);
    const path = geoPath(projection);
    const placed: Hit[] = points.map((p) => {
      const [x, y] = projection([p.lng, p.lat])!;
      return { x, y, title: p.label, lines: [p.detail] };
    });
    return {
      height: Math.ceil(path.bounds({ type: 'Sphere' })[1][1]),
      sphere: path({ type: 'Sphere' })!,
      graticule: path(geoGraticule10())!,
      land: world && path(world)!,
      placed,
      // Zero-length strokes with round caps: eight thousand dots in one path, which
      // keep their size as the map zooms.
      dots: placed.map(({ x, y }) => `M${x.toFixed(1)},${y.toFixed(1)}h0`).join(''),
      lines: lines.map((l) => path({ type: 'LineString', coordinates: l.coordinates })!),
      areas: areas.map((a) => path(rewind(a.rings))!),
    };
  }, [width, points, lines, areas, world]);

  const height = drawn?.height ?? 0;
  useEffect(() => {
    if (!svgRef.current || !height) return;
    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 24])
      .translateExtent([[0, 0], [width, height]])
      // A plain wheel scrolls the page; ctrl or ⌘ zooms, as does pinching.
      .filter((e) => (e.type === 'wheel' ? e.ctrlKey || e.metaKey : !e.button) && !(e.type === 'touchstart' && e.touches.length < 2))
      .on('zoom', (e) => setTransform(e.transform));
    const svg = select(svgRef.current).call(behavior);
    behavior.transform(svg, zoomIdentity);
    zoomRef.current = behavior;
    return () => void svg.on('.zoom', null);
  }, [width, height]);

  const zoomBy = (factor: number) => {
    if (svgRef.current) zoomRef.current?.scaleBy(select(svgRef.current), factor);
  };

  // The nearest dot within reach, so small dots are still easy to point at.
  const find = (e: React.PointerEvent) => {
    if (!drawn) return;
    const box = svgRef.current!.getBoundingClientRect();
    const [x, y] = transform.invert([e.clientX - box.left, e.clientY - box.top]);
    let best: Hit | null = null;
    let reach = (14 / transform.k) ** 2;
    for (const p of drawn.placed) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < reach) [best, reach] = [p, d];
    }
    setHit(best);
    if (best) show(best, e.clientX, e.clientY);
    else if (points.length) hide();
  };

  const many = points.length > 1500;
  const dot = many ? 3 : 8;

  return (
    <div>
      <div className="relative" ref={ref}>
        {drawn && (
          <svg
            ref={svgRef}
            width={width}
            height={height}
            role="img"
            aria-label={`Map: ${view.caption}`}
            className="block cursor-grab active:cursor-grabbing"
            onPointerMove={points.length ? find : undefined}
            onPointerLeave={() => { setHit(null); hide(); }}
          >
            <g transform={transform.toString()} strokeLinejoin="round" strokeLinecap="round">
              <path d={drawn.sphere} fill="var(--viz-sea)" />
              <path d={drawn.graticule} fill="none" stroke="var(--viz-grid)" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
              {drawn.land && <path data-land d={drawn.land} fill="var(--viz-land)" stroke="var(--viz-coast)" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />}
              {drawn.areas.map((d, i) => (
                <path key={i} data-mark d={d} fill="var(--viz-1)" fillOpacity={0.12} stroke="var(--viz-1)" strokeOpacity={0.7} vectorEffect="non-scaling-stroke"
                  className="hover:[fill-opacity:0.5]"
                  {...bind({ title: areas[i].label, lines: [areas[i].detail] })} />
              ))}
              {drawn.lines.map((d, i) => (
                <g key={i} className="group" {...bind({ title: lines[i].label, lines: [lines[i].detail] })}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" />
                  <path data-mark d={d} fill="none" stroke="var(--viz-2)" strokeOpacity={0.6} strokeWidth={1.5} vectorEffect="non-scaling-stroke"
                    className="group-hover:[stroke-opacity:1] group-hover:[stroke-width:3.5]" />
                </g>
              ))}
              {points.length > 0 && (
                <g className="pointer-events-none" fill="none" data-count={points.length}>
                  {!many && <path d={drawn.dots} stroke="var(--viz-surface)" strokeWidth={dot + 2} vectorEffect="non-scaling-stroke" />}
                  <path data-mark d={drawn.dots} stroke="var(--viz-1)" strokeWidth={dot} strokeOpacity={many ? 0.75 : 0.9} vectorEffect="non-scaling-stroke" />
                  {hit && <path d={`M${hit.x},${hit.y}h0`} stroke="var(--viz-ink)" strokeWidth={dot + 4} vectorEffect="non-scaling-stroke" />}
                </g>
              )}
            </g>
          </svg>
        )}
        <div className="absolute right-2 top-2 flex flex-col gap-1">
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom in" onClick={() => zoomBy(2)}>+</Button>
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Zoom out" onClick={() => zoomBy(0.5)}>−</Button>
        </div>
      </div>
      <p className="pt-2 text-xs text-[var(--viz-ink-2)]">
        {isError ? 'The coastline could not be loaded, so only the records are drawn.' : 'Coastline: Natural Earth. Equal Earth projection.'}
      </p>
      {tip}
    </div>
  );
}
