import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { INTERACTION_COLORS } from "@/lib/visualization/color-theme";
import { NO_GROUP, type VisualizationProps } from "@/lib/visualization/adapters/types";
import type {
  RelationalLink,
  RelationalNode,
} from "@/lib/visualization/adapters/types";

interface SimNode extends RelationalNode {
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

interface SimLink extends Omit<RelationalLink, "source" | "target"> {
  source: SimNode | string;
  target: SimNode | string;
}


export default function GenericNetwork({ projections, colorOf, onSelect }: VisualizationProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ width: rect.width || 800, height: rect.height || 600 });
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // The groups with a colour of their own; the rest share one
  const legendGroups = useMemo(() => {
    const groups = Array.from(new Set((projections.relational?.nodes ?? []).map((node) => node.group ?? NO_GROUP))).filter((group) => group !== NO_GROUP);
    const named = groups.filter((group) => colorOf(group) !== INTERACTION_COLORS.defaultFallback);
    return [...named, ...(named.length < groups.length ? [NO_GROUP] : [])];
  }, [projections.relational, colorOf]);

  useEffect(() => {
    const graph = projections.relational;
    const svgEl = svgRef.current;
    if (!svgEl || !graph || graph.nodes.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();

    const nodes: SimNode[] = graph.nodes.map((n) => ({ ...n }));
    const links: SimLink[] = graph.links.map((l) => ({ ...l }));

    const sim = d3
      .forceSimulation<SimNode>(nodes)
      .force(
        "link",
        d3.forceLink<SimNode, SimLink>(links).id((d) => d.id).distance(60).strength(0.4)
      )
      .force("charge", d3.forceManyBody().strength(-120))
      .force("center", d3.forceCenter(size.width / 2, size.height / 2))
      .force("collide", d3.forceCollide().radius(12));

    const link = svg
      .append("g")
      .attr("stroke", "var(--border)")
      .attr("stroke-opacity", 0.7)
      .selectAll<SVGLineElement, SimLink>("line")
      .data(links)
      .enter()
      .append("line")
      .attr("stroke-width", (d) => Math.min(4, 1 + Math.log((d.weight ?? 1) + 1)));

    const maxMag = Math.max(1, ...nodes.map((n) => n.magnitude ?? 1));

    const node = svg
      .append("g")
      .selectAll<SVGCircleElement, SimNode>("circle")
      .data(nodes)
      .enter()
      .append("circle")
      .attr("r", (d) => 4 + ((d.magnitude ?? 1) / maxMag) * 8)
      .attr("fill", (d) => colorOf(d.group))
      .attr("stroke", "var(--card)")
      .attr("stroke-width", 1.5)
      .attr("cursor", "pointer")
      .on("click", (_, d) => onSelect?.(d.id, d.payload))
      .call(
        d3
          .drag<SVGCircleElement, SimNode>()
          .on("start", (event, d) => {
            if (!event.active) sim.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active) sim.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          })
      );

    node.append("title").text((d) => d.label);

    // The names of the most linked, less any that would lie over another
    const links_ = (d: SimNode) => graph.links.filter((l) => l.source === d.id || l.target === d.id).length;
    const named = [...nodes].sort((a, b) => links_(b) - links_(a)).slice(0, 40);
    const names = svg
      .append("g")
      .attr("pointer-events", "none")
      .selectAll<SVGTextElement, SimNode>("text")
      .data(named)
      .enter()
      .append("text")
      .attr("class", "fill-foreground text-xs")
      .attr("stroke", "var(--card)")
      .attr("stroke-width", 3)
      .attr("paint-order", "stroke")
      .text((d) => d.label);
    const settle = () => {
      const taken: { x: number; y: number; right: number; bottom: number }[] = [];
      names.attr("visibility", function (d) {
        const box = { x: d.x ?? 0, y: d.y ?? 0, right: (d.x ?? 0) + 12 + this.getComputedTextLength(), bottom: (d.y ?? 0) + 16 };
        if (taken.some((t) => box.x < t.right && t.x < box.right && box.y < t.bottom && t.y < box.bottom)) return "hidden";
        taken.push(box);
        return "visible";
      });
    };

    sim.on("tick", () => {
      link
        .attr("x1", (d) => (typeof d.source === "string" ? 0 : d.source.x ?? 0))
        .attr("y1", (d) => (typeof d.source === "string" ? 0 : d.source.y ?? 0))
        .attr("x2", (d) => (typeof d.target === "string" ? 0 : d.target.x ?? 0))
        .attr("y2", (d) => (typeof d.target === "string" ? 0 : d.target.y ?? 0));
      node.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);
      names.attr("x", (d) => (d.x ?? 0) + 10).attr("y", (d) => (d.y ?? 0) + 4);
      settle();
    });

    return () => {
      sim.stop();
    };
  }, [projections.relational, size, colorOf, onSelect]);

  if (!projections.relational || projections.relational.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Nothing here is linked to anything else.
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative h-full w-full bg-card">
      <svg ref={svgRef} width={size.width} height={size.height} />
      {legendGroups.length > 1 && (
        <div className="absolute top-2 right-2 max-w-[220px] max-h-[60%] overflow-auto px-2 py-1.5 bg-card/95 backdrop-blur border border-border rounded shadow-sm text-xs space-y-0.5">
          {legendGroups.map((g) => (
            <div key={g} className="flex items-center gap-1.5 text-foreground">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: colorOf(g) }}
                aria-hidden="true"
              />
              <span className="truncate">{g === NO_GROUP ? "Other" : g}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
