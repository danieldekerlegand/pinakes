import { lazy, Suspense, useState, useMemo, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Database,
  ChevronRight,
  BarChart3,
  Map,
  GitBranch,
  Network,
  Clock,
  Table2,
  Layers,
  Search,
  Loader2,
  AlertCircle,
  ArrowLeftRight,
  Aperture,
  LayoutGrid,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LucideIcon } from "lucide-react";
import {
  DATASET_REGISTRY,
  getDatasetCategories,
  getCompatibleVisualizations,
  getSuggestedVisualization,
  filterDatasets,
  type DatasetDefinition,
  type VisualizationType,
  type VisualizationOption,
} from "@/lib/data-explorer/registry";
import { NAMES_FROM, recordsOf, rowsOf, type Row } from "@/lib/data-explorer/views";

const DatasetChart = lazy(() => import("@/components/data-explorer/DatasetChart"));

// ---------------------------------------------------------------------------
// Icon mapping (registry stores icon names as strings for testability)
// ---------------------------------------------------------------------------

const ICON_MAP: Record<string, LucideIcon> = {
  Table2, Clock, GitBranch, Network, Map, Layers, ArrowLeftRight, Aperture, LayoutGrid,
};

function getIcon(option: VisualizationOption): LucideIcon {
  return ICON_MAP[option.iconName] ?? BarChart3;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value) && value.every((v) => typeof v !== "object")) return value.join(", ");
  if (Array.isArray(value)) return value.map(cellText).join("; ");
  if (typeof value !== "object") return String(value);
  return Object.entries(value)
    .filter(([, v]) => v !== null && v !== "")
    .map(([key, v]) => `${key}: ${cellText(v)}`)
    .join(", ");
}

function TableRenderer({ data }: { data: Row[] }) {
  if (!data.length) return <p className="text-muted-foreground p-4">No records found.</p>;
  // A map feature keeps its fields one level down.
  const rows = data.map((row) => (row.type === "Feature" ? { id: row.id, ...row.properties } : row));
  const fields = Object.keys(rows[0]);
  const columns = fields.slice(0, 8);
  return (
    <div className="overflow-auto max-h-[600px]">
      <table className="w-full text-sm border-collapse">
        <thead className="sticky top-0 bg-muted z-10">
          <tr>
            {columns.map((col) => (
              <th key={col} className="px-3 py-2 text-left font-medium text-foreground border-b">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((row, i) => (
            <tr key={i} data-mark className="hover:bg-accent border-b border-border">
              {columns.map((col) => (
                <td key={col} className="px-3 py-1.5 text-muted-foreground max-w-[200px] truncate" title={cellText(row[col])}>
                  {cellText(row[col])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(rows.length > 200 || fields.length > columns.length) && (
        <p className="text-xs text-muted-foreground p-2">
          Showing the first {Math.min(200, rows.length)} of {rows.length.toLocaleString()} records and{" "}
          {columns.length} of {fields.length} fields
        </p>
      )}
    </div>
  );
}

function Loading({ what }: { what: string }) {
  return (
    <div className="flex items-center justify-center h-64 gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span>Loading {what}...</span>
    </div>
  );
}

async function fetchJson(endpoint: string) {
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`Failed to fetch: ${res.statusText}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// DataExplorer page component
// ---------------------------------------------------------------------------

export default function DataExplorer() {
  // The dataset and view are in the address, so a chart can be linked to
  const [asked] = useState(() => new URLSearchParams(window.location.search));
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(() => asked.get("ds"));
  const [selectedViz, setSelectedViz] = useState<VisualizationType | null>(() => {
    const dataset = DATASET_REGISTRY.find((d) => d.id === asked.get("ds"));
    return dataset && getCompatibleVisualizations(dataset).find((v) => v.type === asked.get("viz"))?.type || null;
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.innerWidth < 768);

  const categories = useMemo(() => getDatasetCategories(DATASET_REGISTRY), []);

  const filteredDatasets = useMemo(
    () => filterDatasets(DATASET_REGISTRY, searchQuery, categoryFilter),
    [searchQuery, categoryFilter]
  );

  const groupedDatasets = useMemo(() => {
    const groups: Record<string, DatasetDefinition[]> = {};
    for (const ds of filteredDatasets) {
      (groups[ds.category] ??= []).push(ds);
    }
    return groups;
  }, [filteredDatasets]);

  const selectedDataset = useMemo(
    () => DATASET_REGISTRY.find((d) => d.id === selectedDatasetId) ?? null,
    [selectedDatasetId]
  );

  const activeViz = selectedDataset
    ? selectedViz ?? selectedDataset.defaultVisualization
    : null;

  const compatibleVizOptions = useMemo(
    () => (selectedDataset ? getCompatibleVisualizations(selectedDataset) : []),
    [selectedDataset]
  );

  useEffect(() => {
    const query = selectedDataset ? `?${new URLSearchParams({ ds: selectedDataset.id, viz: activeViz! })}` : "";
    window.history.replaceState(null, "", window.location.pathname + query);
  }, [selectedDataset, activeViz]);

  const handleSelectDataset = useCallback((id: string) => {
    setSelectedDatasetId(id);
    setSelectedViz(null);
    // On a phone the list covers the page, so it gets out of the way.
    if (window.innerWidth < 768) setSidebarCollapsed(true);
  }, []);

  // Fetch data when a dataset is selected
  const {
    data: rawData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["data-explorer", selectedDataset?.endpoint],
    queryFn: () => fetchJson(selectedDataset!.endpoint),
    enabled: !!selectedDataset,
  });

  // A few datasets name another's records by id only.
  const namesFrom = selectedDataset && activeViz !== "table" ? NAMES_FROM[selectedDataset.id] : undefined;
  const { data: named, isPending: namesPending } = useQuery({
    queryKey: ["data-explorer", namesFrom],
    queryFn: () => fetchJson(namesFrom!),
    enabled: !!namesFrom,
  });
  const nameOf = useMemo(() => {
    const names = new globalThis.Map(rowsOf(namesFrom && named).map((r) => [r.id, r.name]));
    return (id: string): string => names.get(id) ?? id;
  }, [namesFrom, named]);

  const dataRows = useMemo(() => rowsOf(rawData), [rawData]);
  const records = useMemo(() => recordsOf(selectedDataset?.id ?? "", dataRows), [selectedDataset, dataRows]);

  return (
    <div className="h-screen flex flex-col bg-surface-variant">
      {/* Header */}
      <header className="bg-card border-b flex-shrink-0 z-50">
        <div className="flex items-center justify-between h-12 px-4">
          <div className="flex items-center gap-3">
            <Database className="h-5 w-5" />
            <h1 className="text-lg">Data Explorer</h1>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/"
              className="text-sm text-primary hover:underline transition-colors"
            >
              Back to Dashboard
            </a>
          </div>
        </div>
      </header>

      <div className="relative flex flex-1 overflow-hidden">
        {/* Left sidebar — dataset picker */}
        {!sidebarCollapsed && (
          <aside className="absolute inset-y-0 left-5 z-40 w-64 shadow-lg md:static md:shadow-none flex-shrink-0 border-r border-border bg-card flex flex-col overflow-hidden">
            <div className="p-3 border-b border-border space-y-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search datasets..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              <Select
                value={categoryFilter ?? "all"}
                onValueChange={(v) => setCategoryFilter(v === "all" ? null : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <ScrollArea className="flex-1">
              <div className="py-1">
                {Object.entries(groupedDatasets).map(([category, datasets]) => (
                  <DatasetGroup
                    key={category}
                    category={category}
                    datasets={datasets}
                    selectedId={selectedDatasetId}
                    onSelect={handleSelectDataset}
                  />
                ))}
                {filteredDatasets.length === 0 && (
                  <p className="text-sm text-muted-foreground p-4 text-center">No datasets match your search.</p>
                )}
              </div>
            </ScrollArea>
          </aside>
        )}

        {/* Toggle sidebar button */}
        <button
          onClick={() => setSidebarCollapsed((prev) => !prev)}
          className="flex-shrink-0 w-5 bg-muted hover:bg-accent border-r border-border flex items-center justify-center transition-colors"
          aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
        >
          <ChevronRight className={`h-3 w-3 text-muted-foreground transition-transform ${sidebarCollapsed ? "" : "rotate-180"}`} />
        </button>

        {/* Main content area */}
        <main className="flex-1 flex flex-col overflow-hidden">
          {selectedDataset ? (
            <>
              {/* Visualization picker toolbar */}
              <div className="flex-shrink-0 border-b border-border bg-card px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-semibold text-foreground truncate">
                    {selectedDataset.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedDataset.category} &middot; {selectedDataset.file}
                    {records.length > 0 && ` \u00B7 ${records.length.toLocaleString()} records`}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground mr-1">View as:</span>
                  <Tabs
                    value={activeViz ?? "table"}
                    onValueChange={(v) => setSelectedViz(v as VisualizationType)}
                  >
                    <TabsList className="h-8">
                      {compatibleVizOptions.map((opt) => {
                        const Icon = getIcon(opt);
                        const isSuggested = opt.type === selectedDataset.defaultVisualization;
                        return (
                          <TabsTrigger
                            key={opt.type}
                            value={opt.type}
                            className="text-xs px-2 py-1 gap-1"
                            title={`${opt.description}${isSuggested ? " (suggested)" : ""}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">{opt.label}</span>
                          </TabsTrigger>
                        );
                      })}
                    </TabsList>
                  </Tabs>
                </div>
              </div>

              {/* Visualization content */}
              <div className="flex-1 overflow-auto p-4">
                {(isLoading || (namesFrom && namesPending)) && <Loading what={selectedDataset.name} />}
                {error && (
                  <div className="flex items-center justify-center h-64 gap-2 text-red-600">
                    <AlertCircle className="h-5 w-5" />
                    <span>Failed to load data: {(error as Error).message}</span>
                  </div>
                )}
                {!error && rawData && !(namesFrom && namesPending) && (
                  <Card className="overflow-clip">
                    {dataRows.length === 0 ? (
                      <p className="p-8 text-center text-sm text-muted-foreground">{selectedDataset.file} has no records.</p>
                    ) : activeViz === "table" ? (
                      <TableRenderer data={records} />
                    ) : (
                      <Suspense fallback={<Loading what="chart" />}>
                        <DatasetChart
                          key={`${selectedDataset.id}/${activeViz}`}
                          datasetId={selectedDataset.id}
                          type={activeViz!}
                          rows={dataRows}
                          nameOf={nameOf}
                        />
                      </Suspense>
                    )}
                  </Card>
                )}
              </div>
            </>
          ) : (
            <EmptyState onSelectDataset={handleSelectDataset} />
          )}
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function DatasetGroup({
  category,
  datasets,
  selectedId,
  onSelect,
}: {
  category: string;
  datasets: DatasetDefinition[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="mb-1">
      <button
        className="w-full flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:bg-accent transition-colors"
        onClick={() => setCollapsed((prev) => !prev)}
        aria-expanded={!collapsed}
      >
        <ChevronRight className={`h-3 w-3 transition-transform duration-150 ${collapsed ? "" : "rotate-90"}`} />
        {category}
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-auto">{datasets.length}</Badge>
      </button>
      {!collapsed && (
        <div className="space-y-px">
          {datasets.map((ds) => {
            const active = ds.id === selectedId;
            const suggested = getSuggestedVisualization(ds);
            const SuggestedIcon = getIcon(suggested);
            return (
              <button
                key={ds.id}
                className={`w-full flex items-center gap-2 px-4 pl-7 py-1.5 text-sm text-left transition-colors ${
                  active
                    ? "bg-primary/10 text-primary font-medium border-r-2 border-primary"
                    : "text-foreground hover:bg-accent"
                }`}
                onClick={() => onSelect(ds.id)}
                aria-current={active ? "page" : undefined}
              >
                <SuggestedIcon className={`h-3.5 w-3.5 flex-shrink-0 ${active ? "text-blue-600" : "text-muted-foreground"}`} />
                <span className="truncate">{ds.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmptyState({ onSelectDataset }: { onSelectDataset: (id: string) => void }) {
  const suggestions = [
    { id: "languages", label: "Languages", desc: "Names, families, codes and locations" },
    { id: "civilizations", label: "Civilizations", desc: "When they rose and fell, and where" },
    { id: "deities", label: "Deities", desc: "Which gods of one pantheon match another's" },
    { id: "trade-routes", label: "Trade Routes", desc: "The paths, and the goods they carried" },
    { id: "language-families", label: "Language Families", desc: "How languages group into families" },
    { id: "battles", label: "Battles", desc: "Where and when they were fought" },
  ];

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-lg text-center space-y-6">
        <Database className="h-16 w-16 text-muted-foreground mx-auto" />
        <div>
          <h2 className="text-xl font-semibold text-foreground">Select a Dataset</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Pick one below or from the list. Each opens in the view that shows it best.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {suggestions.map((s) => {
            const ds = DATASET_REGISTRY.find((d) => d.id === s.id);
            if (!ds) return null;
            const suggested = getSuggestedVisualization(ds);
            const Icon = getIcon(suggested);
            return (
              <Button
                key={s.id}
                variant="outline"
                className="flex h-auto min-w-0 flex-col items-start justify-start gap-1 whitespace-normal px-4 py-3 text-left"
                onClick={() => onSelectDataset(s.id)}
              >
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" />
                  <span className="font-medium text-sm">{s.label}</span>
                </div>
                <span className="text-xs text-muted-foreground">{s.desc}</span>
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
