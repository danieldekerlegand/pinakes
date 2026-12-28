import { useMemo } from "react";
import { LaneTimeline, NOT_RECORDED, groupSpans } from "@/components/visualizations/LaneTimeline";
import type { VisualizationProps } from "@/lib/visualization/adapters/types";

export default function GenericTimeline({ projections, onSelect }: VisualizationProps) {
  const items = projections.temporal;
  const groups = useMemo(
    () => groupSpans((items ?? []).map(({ id, label, startYear, endYear, lasts, group }) => ({ id, name: label, start: startYear, end: endYear ?? null, lasts, group: group || NOT_RECORDED }))),
    [items],
  );
  if (!items?.length) {
    return <div className="flex h-full items-center justify-center p-6 text-center text-muted-foreground">Nothing here has a date on record.</div>;
  }
  return (
    <div className="h-full overflow-y-auto bg-background px-4 pb-10" tabIndex={0} role="region" aria-label="Timeline">
      <LaneTimeline groups={groups} onChoose={(id) => onSelect?.(id, items.find((item) => item.id === id)?.payload)} />
    </div>
  );
}
