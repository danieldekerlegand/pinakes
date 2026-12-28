import { useMemo } from "react";
import { DataTable } from "@/components/data-explorer/DataTable";
import { TABLES } from "@/lib/data-explorer/columns";
import type { Row } from "@/lib/data-explorer/views";
import type { VisualizationProps } from "@/lib/visualization/adapters/types";

/** The families' rows are the languages in them. */
const ROWS_OF: Record<string, string> = { "language-families": "languages" };

/** The records themselves, in words. */
export default function GenericExplorer({ dataset, projections, searchQuery }: VisualizationProps) {
  const table = ROWS_OF[dataset] ?? dataset;
  // The graph's nodes are of every kind, and say their few facets themselves
  const rows = useMemo(
    () => (projections.categorical ?? []).map(({ id, label, facets, payload }) => (TABLES[table].facets ? { id, name: label, ...facets } : payload) as Row),
    [projections, table],
  );
  return <DataTable dataset={table} rows={rows} query={searchQuery} className="h-full" />;
}
