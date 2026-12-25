import { useMemo, useState } from "react";
import { NO_GROUP, type VisualizationProps } from "@/lib/visualization/adapters/types";

const MARGIN = { top: 24, right: 24, bottom: 32, left: 140 };
const ROW_HEIGHT = 18;
const MIN_BAR_WIDTH = 4;

function formatYear(year: number): string {
  if (year < 0) return `${Math.abs(year)} BCE`;
  return `${year} CE`;
}

export default function GenericTimeline({ projections, colorOf, onSelect }: VisualizationProps) {
  const items = projections.temporal ?? [];
  const [hoverId, setHoverId] = useState<string | null>(null);

  const { rows, minYear, maxYear, groupOrder } = useMemo(() => {
    if (items.length === 0) {
      return {
        rows: [],
        minYear: 0,
        maxYear: 0,
        groupOrder: [] as string[],
      };
    }
    const ys = items.flatMap((i) => [i.startYear, i.endYear ?? i.startYear]);
    const min = Math.min(...ys);
    const max = Math.max(...ys);
    const groups = new Map<string, typeof items>();
    for (const item of items) {
      const key = item.group ?? NO_GROUP;
      const list = groups.get(key);
      if (list) list.push(item);
      else groups.set(key, [item]);
    }
    const order = Array.from(groups.keys()).sort();
    const rowList: Array<{ group: string; rowIndex: number; item: (typeof items)[number] }> = [];
    let rowIndex = 0;
    for (const group of order) {
      for (const item of groups.get(group) ?? []) {
        rowList.push({ group, rowIndex, item });
        rowIndex += 1;
      }
    }
    return {
      rows: rowList,
      minYear: min,
      maxYear: max,
      groupOrder: order,
    };
  }, [items]);

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        This dataset has no temporal data to render.
      </div>
    );
  }

  const width = 1000;
  const height = MARGIN.top + MARGIN.bottom + rows.length * ROW_HEIGHT;
  const span = maxYear - minYear || 1;
  const yearToX = (year: number) =>
    MARGIN.left + ((year - minYear) / span) * (width - MARGIN.left - MARGIN.right);

  const tickCount = 8;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
    Math.round(minYear + (i / tickCount) * span)
  );

  return (
    <div className="relative h-full w-full overflow-auto bg-card">
      {groupOrder.length > 1 && (
        <div className="sticky top-0 z-10 flex flex-wrap gap-2 px-3 py-1.5 bg-card/95 backdrop-blur border-b border-border text-[10px]">
          {groupOrder.map((g) => (
            <span key={g} className="inline-flex items-center gap-1 text-foreground">
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ backgroundColor: colorOf(g) }}
                aria-hidden="true"
              />
              {g}
            </span>
          ))}
        </div>
      )}
      <svg width={width} height={height} className="block">
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={yearToX(tick)}
              x2={yearToX(tick)}
              y1={MARGIN.top - 4}
              y2={height - MARGIN.bottom + 4}
              stroke="var(--border)"
              strokeWidth={1}
            />
            <text
              x={yearToX(tick)}
              y={height - MARGIN.bottom + 18}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {formatYear(tick)}
            </text>
          </g>
        ))}

        {rows.map(({ item, rowIndex, group }) => {
          const x1 = yearToX(item.startYear);
          const end = item.endYear ?? item.startYear;
          const x2 = Math.max(x1 + MIN_BAR_WIDTH, yearToX(end));
          const y = MARGIN.top + rowIndex * ROW_HEIGHT;
          const active = hoverId === item.id;
          const fill = colorOf(group);
          return (
            <g
              key={item.id}
              onMouseEnter={() => setHoverId(item.id)}
              onMouseLeave={() => setHoverId(null)}
              onClick={() => onSelect?.(item.id, item.payload)}
              className="cursor-pointer"
            >
              <rect
                x={x1}
                y={y + 2}
                width={x2 - x1}
                height={ROW_HEIGHT - 4}
                rx={3}
                fill={fill}
                fillOpacity={active ? 1 : 0.75}
              />
              <text
                x={x1 - 6}
                y={y + ROW_HEIGHT / 2 + 3}
                textAnchor="end"
                className="fill-foreground text-[10px]"
              >
                {item.label.length > 22 ? `${item.label.slice(0, 21)}…` : item.label}
              </text>
            </g>
          );
        })}

        {/* Group dividers */}
        {(() => {
          let cursor = 0;
          return groupOrder.map((g) => {
            const count = rows.filter((r) => r.group === g).length;
            const y = MARGIN.top + cursor * ROW_HEIGHT;
            cursor += count;
            return (
              <text
                key={g}
                x={6}
                y={y + 12}
                className="fill-muted-foreground text-[9px] uppercase tracking-wider"
              >
                {g}
              </text>
            );
          });
        })()}
      </svg>
    </div>
  );
}
