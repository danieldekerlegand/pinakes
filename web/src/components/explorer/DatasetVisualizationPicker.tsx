import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  isCompatible,
  missingDimensions,
} from "@/lib/visualization/adapters/compatibility";
import type {
  DatasetAdapter,
  Dimension,
  VisualizationDescriptor,
} from "@/lib/visualization/adapters/types";

interface DatasetVisualizationPickerProps {
  adapters: DatasetAdapter[];
  visualizations: VisualizationDescriptor[];
  selectedAdapterId: string;
  selectedVisualizationId: string;
  onSelect: (adapterId: string, visualizationId: string) => void;
  /** The chosen dataset, drawn beside the list and under the choice of view. */
  children: ReactNode;
}

const DIM_LABEL: Record<Dimension, string> = {
  temporal: "Time",
  spatial: "Place",
  relational: "Network",
  hierarchical: "Hierarchy",
  categorical: "Facets",
};

export function DatasetVisualizationPicker({
  adapters,
  visualizations,
  selectedAdapterId,
  selectedVisualizationId,
  onSelect,
  children,
}: DatasetVisualizationPickerProps) {
  const adaptersByCategory = new Map<string, DatasetAdapter[]>();
  for (const a of adapters) {
    const list = adaptersByCategory.get(a.category);
    if (list) list.push(a);
    else adaptersByCategory.set(a.category, [a]);
  }

  const selectedAdapter =
    adapters.find((a) => a.id === selectedAdapterId) ?? adapters[0];

  return (
    <div className="flex h-full bg-card">
      {/* Dataset column */}
      <div className="hidden w-60 flex-shrink-0 overflow-y-auto border-r border-border bg-surface-variant/50 md:block">
        <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Dataset
        </div>
        <div className="px-2 pb-2 space-y-2">
          {Array.from(adaptersByCategory.entries()).map(([category, list]) => (
            <div key={category}>
              <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {category}
              </div>
              <div className="flex flex-col gap-0.5">
                {list.map((a) => {
                  const active = a.id === selectedAdapter.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onSelect(a.id, selectedVisualizationId)}
                      aria-pressed={active}
                      className={cn(
                        "px-2 py-1.5 rounded-md text-left text-xs transition-colors",
                        active
                          ? "bg-primary/10 text-primary font-medium"
                          : "text-foreground hover:bg-accent"
                      )}
                    >
                      <div>{a.name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {a.dimensions.map((d) => (
                          <span
                            key={d}
                            className="inline-flex items-center bg-muted text-muted-foreground text-[9px] px-1 py-0.5 rounded"
                          >
                            {DIM_LABEL[d]}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Visualization column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-shrink-0 items-center gap-2 overflow-x-auto border-b border-border px-3 py-2 [&>*]:flex-shrink-0">
          <select
            aria-label="Dataset"
            value={selectedAdapter.id}
            onChange={(e) => onSelect(e.target.value, selectedVisualizationId)}
            className="h-8 max-w-[45vw] rounded-md border border-border bg-card px-2 text-xs md:hidden"
          >
            {Array.from(adaptersByCategory.entries()).map(([category, list]) => (
              <optgroup key={category} label={category}>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <h2 className="mr-2 hidden text-base md:block">{selectedAdapter.name}</h2>
          {visualizations.map((viz) => {
            const compat = isCompatible(selectedAdapter, viz);
            const active = compat && viz.id === selectedVisualizationId;
            const missing = missingDimensions(selectedAdapter, viz);
            return (
              <button
                key={viz.id}
                type="button"
                disabled={!compat}
                onClick={() => onSelect(selectedAdapter.id, viz.id)}
                title={
                  compat
                    ? `Render ${selectedAdapter.name} as a ${viz.label.toLowerCase()}`
                    : `Needs: ${missing.map((d) => DIM_LABEL[d]).join(", ")}`
                }
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs border transition-colors",
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : compat
                    ? "bg-card text-foreground border-border hover:bg-accent"
                    : "bg-surface-variant text-muted-foreground/70 border-dashed border-border cursor-not-allowed"
                )}
              >
                {viz.label}
              </button>
            );
          })}
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
