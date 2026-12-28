import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useGraphAvailability } from "@/hooks/use-graph-availability";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useVisualization } from "@/contexts/VisualizationContext";
import {
  ADAPTERS,
  VISUALIZATIONS,
  getAdapter,
  getVisualization,
} from "@/lib/visualization/adapters/registry";
import { compatibleVisualizations } from "@/lib/visualization/adapters/compatibility";
import { NO_GROUP, type DatasetAdapter, type Dimension, type DimensionProjections, type ProjectionOptions } from "@/lib/visualization/adapters/types";
import { groupColors } from "@/lib/visualization/color-theme";
import { ProvenanceList } from "@/components/graph/Provenance";
import { useNames } from "@/components/data-explorer/DataTable";
import { ABOUT } from "@/lib/data-explorer/about";
import { detailOf, inWords, valueInWords } from "@/lib/data-explorer/columns";
import type { Row } from "@/lib/data-explorer/views";
import { recordPath } from "@/lib/record";
import { DatasetVisualizationPicker } from "./DatasetVisualizationPicker";

// URL params owned by the explorer. Namespaced ("ds", "viz", "dsq", "f.<key>")
// so they don't collide with the dashboard-level shareable state.
const EXPLORER_URL_KEYS = ["ds", "viz", "dsq"] as const;
const DETAIL_NAMES = ["/api/languages", "/api/language-families", "/api/deities"];
const FACET_PREFIX = "f.";

/** An adapter's view of its rows, with each group called what a reader would call it. */
function project(adapter: DatasetAdapter, rows: unknown[], options: ProjectionOptions): DimensionProjections {
  const all = adapter.project(rows, options);
  const group = (value?: string) => (value ? inWords(value) : NO_GROUP);
  return {
    ...all,
    temporal: all.temporal?.map((item) => ({ ...item, group: group(item.group) })),
    spatial: all.spatial?.map((item) => ({ ...item, region: group(item.region) })),
    relational: all.relational && { ...all.relational, nodes: all.relational.nodes.map((node) => ({ ...node, group: group(node.group) })) },
  };
}

const holds = (all: DimensionProjections, dimension: Dimension) =>
  ((dimension === "relational" ? all.relational?.nodes : all[dimension]) ?? []).length > 0;

function readExplorerUrlState(): {
  adapterId?: string;
  vizId?: string;
  searchQuery?: string;
  facetFilters: Record<string, string>;
} {
  if (typeof window === "undefined") return { facetFilters: {} };
  const params = new URLSearchParams(window.location.search);
  const facetFilters: Record<string, string> = {};
  params.forEach((v, k) => {
    if (k.startsWith(FACET_PREFIX) && v) {
      facetFilters[k.slice(FACET_PREFIX.length)] = v;
    }
  });
  return {
    adapterId: params.get("ds") ?? undefined,
    vizId: params.get("viz") ?? undefined,
    searchQuery: params.get("dsq") ?? undefined,
    facetFilters,
  };
}

function writeExplorerUrlState(state: {
  adapterId: string;
  vizId: string;
  searchQuery: string;
  facetFilters: Record<string, string>;
}): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  // Clear our owned keys before writing the new values
  for (const k of EXPLORER_URL_KEYS) params.delete(k);
  for (const k of Array.from(params.keys())) {
    if (k.startsWith(FACET_PREFIX)) params.delete(k);
  }
  params.set("ds", state.adapterId);
  params.set("viz", state.vizId);
  if (state.searchQuery) params.set("dsq", state.searchQuery);
  for (const [k, v] of Object.entries(state.facetFilters)) {
    if (v) params.set(`${FACET_PREFIX}${k}`, v);
  }
  const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
  window.history.replaceState({}, "", next);
}

function clearExplorerUrlState(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  for (const k of EXPLORER_URL_KEYS) params.delete(k);
  for (const k of Array.from(params.keys())) {
    if (k.startsWith(FACET_PREFIX)) params.delete(k);
  }
  const search = params.toString();
  const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
  window.history.replaceState({}, "", next);
}

interface UnifiedExplorerProps {
  initialAdapterId?: string;
  initialVizId?: string;
  hidePicker?: boolean;
}

export default function UnifiedExplorer({
  initialAdapterId,
  initialVizId,
  hidePicker,
}: UnifiedExplorerProps = {}) {
  // Explicit prop wins, else URL state, else defaults. Read once on mount.
  const initialFromUrl = useRef(readExplorerUrlState()).current;
  const [adapterId, setAdapterId] = useState<string>(
    initialAdapterId ?? initialFromUrl.adapterId ?? ADAPTERS[0]?.id ?? ""
  );
  const [vizId, setVizId] = useState<string>(
    initialVizId ?? initialFromUrl.vizId ?? "timeline"
  );
  const [searchQuery, setSearchQuery] = useState(initialFromUrl.searchQuery ?? "");
  const [facetFilters, setFacetFilters] = useState<Record<string, string>>(
    initialFromUrl.facetFilters
  );
  const [selected, setSelected] = useState<Row | null>(null);

  // The shared graph is offered only while it runs, or when it was asked for by name
  const graph = useGraphAvailability();
  const offered = ADAPTERS.filter(({ id }) => id !== "pinakes-graph" || adapterId === id || graph.isEnabled("neo4j"));
  const adapter = getAdapter(adapterId) ?? ADAPTERS[0];
  const { data: rawData, isLoading, error, refetch } = useQuery({
    queryKey: [adapter.endpoint],
    queryFn: async () => {
      const res = await fetch(adapter.endpoint);
      if (!res.ok) throw new Error(`Failed to load ${adapter.endpoint}`);
      return res.json();
    },
  });
  const { data: also, isPending: partial, isError: alone } = useQuery<unknown>({ queryKey: [adapter.also], enabled: adapter.also !== undefined });
  const { names: known, pending: nameless } = useNames(adapter.names);
  const unnamed = nameless || (adapter.also !== undefined && partial && !alone);
  const everything = useMemo(
    () => (rawData && !unnamed ? project(adapter, adapter.unwrap(rawData, also), { names: known }) : null),
    [rawData, also, unnamed, adapter, known],
  );
  // A view that nothing on record can fill is not offered
  const compat = useMemo(
    () => compatibleVisualizations(adapter, VISUALIZATIONS).filter((view) => !everything || view.required.every((dimension) => holds(everything, dimension))),
    [adapter, everything]
  );
  const activeVizId =
    compat.find((v) => v.id === vizId)?.id ?? compat[0]?.id ?? vizId;
  const viz = getVisualization(activeVizId);

  // When the parent passes initialAdapterId/initialVizId as controlled inputs
  // (e.g. dashboard top-level use), sync local state to follow them. We only
  // do this when hidePicker is true — otherwise the picker drives state and
  // re-syncing would fight user clicks.
  useEffect(() => {
    if (hidePicker && initialAdapterId && initialAdapterId !== adapterId) {
      setAdapterId(initialAdapterId);
      setFacetFilters({});
      setSelected(null);
    }
  }, [hidePicker, initialAdapterId]);

  useEffect(() => {
    if (hidePicker && initialVizId && initialVizId !== vizId) {
      setVizId(initialVizId);
    }
  }, [hidePicker, initialVizId]);

  // Sync state → URL (debounced for searchQuery). Only when standalone — when
  // the dashboard owns adapter/viz state at top level, it manages URL itself.
  useEffect(() => {
    if (hidePicker) return;
    const handle = setTimeout(() => {
      writeExplorerUrlState({
        adapterId: adapter.id,
        vizId: activeVizId,
        searchQuery,
        facetFilters,
      });
    }, 200);
    return () => clearTimeout(handle);
  }, [hidePicker, adapter.id, activeVizId, searchQuery, facetFilters]);

  // On unmount (user leaves the explorer section), strip our params so the
  // URL doesn't carry stale dataset state into other dashboard sections.
  useEffect(() => {
    if (hidePicker) return;
    return () => clearExplorerUrlState();
  }, [hidePicker]);

  // Unfiltered projection — drives facet dropdown options so users can always
  // re-expand a narrowed filter.
  const unfilteredProjection = useMemo(() => {
    if (!rawData || unnamed) return null;
    const rows = adapter.unwrap(rawData, also);
    return project(adapter, rows, { searchQuery, names: known });
  }, [rawData, also, unnamed, known, adapter, searchQuery]);

  const projections = useMemo(() => {
    if (!rawData || unnamed) return null;
    const rows = adapter.unwrap(rawData, also);
    return project(adapter, rows, { searchQuery, facetFilters, names: known });
  }, [rawData, also, unnamed, known, adapter, searchQuery, facetFilters]);

  const facetOptions = useMemo(() => {
    if (!unfilteredProjection?.categorical || !adapter.filterableFacets) return {};
    const out: Record<string, string[]> = {};
    for (const facet of adapter.filterableFacets) {
      const values = new Set<string>();
      for (const row of unfilteredProjection.categorical) {
        const v = row.facets[facet.key];
        if (typeof v === "string" && v) values.add(v);
      }
      out[facet.key] = Array.from(values).sort();
    }
    return out;
  }, [unfilteredProjection, adapter.filterableFacets]);

  const { state } = useVisualization();

  const handleSelect = (_id: string, payload: unknown) => setSelected(payload as Row);
  // A node of the shared graph has fields of its own
  const ofGraph = adapter.id === "pinakes-graph";
  const { names } = useNames(selected && !ofGraph ? DETAIL_NAMES : undefined);
  const told = selected && (ofGraph ? { ...adapter.detail!(selected), page: null } : detailOf(adapter.id, selected, names));

  const handlePickerSelect = (newAdapterId: string, newVizId: string) => {
    setAdapterId(newAdapterId);
    setVizId(newVizId);
    setFacetFilters({});
    setSelected(null);
  };

  const handleFacetChange = (key: string, value: string) => {
    setFacetFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const Component = viz?.Component;
  const dimension = viz?.required[0];
  const colorOf = useMemo(() => {
    const all = everything ?? {};
    const groups =
      dimension === "temporal" ? all.temporal?.map((item) => item.group)
      : dimension === "spatial" ? all.spatial?.map((item) => item.region)
      : all.relational?.nodes.map((node) => node.group);
    const color = groupColors((groups ?? []).map((group) => group ?? NO_GROUP));
    return (group = NO_GROUP) => color(group);
  }, [everything, dimension]);

  const shown = (
    <div className="h-full flex flex-col bg-background">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-border bg-card">
        <input
          type="text"
          placeholder={`Search ${adapter.name.toLowerCase()}…`}
          aria-label={`Search ${adapter.name.toLowerCase()}`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 min-w-[160px] max-w-sm px-3 py-1.5 text-sm border bg-card border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
        />
        {(adapter.filterableFacets ?? []).map((facet) => {
          const options = facetOptions[facet.key] ?? [];
          if (options.length === 0) return null;
          return (
            <select
              key={facet.key}
              value={facetFilters[facet.key] ?? ""}
              onChange={(e) => handleFacetChange(facet.key, e.target.value)}
              aria-label={facet.label}
              className="max-w-full px-2 py-1.5 text-sm border border-border rounded-md bg-card focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">{facet.label}: any</option>
              {options.map((opt) => (
                <option key={opt} value={opt}>
                  {valueInWords(facet.key, opt, known)}
                </option>
              ))}
            </select>
          );
        })}
        {Object.keys(facetFilters).length > 0 && (
          <button
            type="button"
            onClick={() => setFacetFilters({})}
            className="text-sm text-primary hover:underline"
          >
            Clear filters
          </button>
        )}
        {projections && (
          <span className="ml-auto text-sm text-muted-foreground">
            {(projections.categorical?.length ?? 0).toLocaleString("en")} {projections.categorical?.length === 1 ? "record" : "records"}
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0">
          {(isLoading || (rawData && unnamed)) && (
            <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground" role="status">
              Loading {adapter.name}…
            </div>
          )}
          {error && (
            <LoadFailed what="This dataset" retry={refetch} className="h-full min-h-[240px]" />
          )}
          {!isLoading && !error && projections && Component && (
            <Suspense
              fallback={
                <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground" role="status">
                  Loading visualization…
                </div>
              }
            >
              <Component
                projections={projections}
                state={state}
                dataset={adapter.id}
                searchQuery={searchQuery}
                colorOf={colorOf}
                onSelect={handleSelect}
              />
            </Suspense>
          )}
        </div>

        {told && (
          <aside className="absolute inset-0 z-20 overflow-auto bg-card sm:static sm:w-80 sm:flex-shrink-0 sm:border-l sm:border-border">
            <div className="p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-xl">{told.title}</h2>
                <button onClick={() => setSelected(null)} className="-m-2 p-3 text-muted-foreground hover:text-foreground" aria-label="Close">✕</button>
              </div>
              <dl className="mt-4 space-y-3 text-sm">
                {told.fields.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5">{Array.isArray(value) ? value.join(", ") : value || "Not recorded"}</dd>
                  </div>
                ))}
              </dl>
              {told.page && <Link href={recordPath(...told.page)} className="mt-4 inline-block text-sm text-primary hover:underline">Open the full record</Link>}
              {"provenance" in told && told.provenance && <ProvenanceList provenance={told.provenance} className="mt-4" />}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
  if (hidePicker) return shown;
  return (
    <DatasetVisualizationPicker
      about={ABOUT[adapter.id]}
      adapters={offered}
      visualizations={compat}
      selectedAdapterId={adapter.id}
      selectedVisualizationId={activeVizId}
      onSelect={handlePickerSelect}
    >
      <h1 className="sr-only">{adapter.name}</h1>
      {shown}
    </DatasetVisualizationPicker>
  );
}
