import type {
  DatasetAdapter,
  DimensionProjections,
  ProjectionOptions,
} from "./types";

interface MythMotif {
  id: string;
  name: string;
  motifType: string;
  thompsonIndex: string;
  mythologyIds: string[];
  associatedDeityIds: string[];
  regions: string[];
  timeOrigin: number | null;
  timeEnd: number | null;
  description: string;
  sources: string[];
}

function matchesQuery(m: MythMotif, q: string): boolean {
  if (!q) return true;
  const ql = q.toLowerCase();
  return (
    m.name.toLowerCase().includes(ql) ||
    m.motifType?.toLowerCase().includes(ql) ||
    m.regions.some((region) => region.toLowerCase().includes(ql)) ||
    m.thompsonIndex?.toLowerCase().includes(ql)
  );
}

function project(rows: MythMotif[], opts: ProjectionOptions): DimensionProjections {
  const facets = opts.facetFilters ?? {};
  const filtered = rows.filter((m) => {
    if (facets.motifType && m.motifType !== facets.motifType) return false;
    if (!matchesQuery(m, opts.searchQuery ?? "")) return false;
    return true;
  });

  const temporal = filtered
    .filter((m) => m.timeOrigin !== null && Number.isFinite(m.timeOrigin))
    .map((m) => ({
      id: m.id,
      label: m.name,
      startYear: m.timeOrigin as number,
      endYear: m.timeEnd !== null && Number.isFinite(m.timeEnd) ? m.timeEnd : null,
      group: m.motifType ?? "Other",
      payload: m,
    }));

  const categorical = filtered.map((m) => ({
    id: m.id,
    label: m.name,
    facets: {
      motifType: m.motifType,
      thompsonIndex: m.thompsonIndex,
      regions: m.regions,
      mythologies: m.mythologyIds,
      associatedDeities: m.associatedDeityIds,
    },
    payload: m,
  }));

  return { temporal, categorical };
}

export const mythMotifsAdapter: DatasetAdapter<MythMotif> = {
  id: "myth-motifs",
  name: "Themes of myth",
  category: "Religion",
  endpoint: "/api/myth-motifs",
  unwrap: (resp) => (resp as { motifs?: MythMotif[] })?.motifs ?? [],
  dimensions: ["temporal", "categorical"],
  filterableFacets: [
    { key: "motifType", label: "Kind" },
  ],
  project,
};
