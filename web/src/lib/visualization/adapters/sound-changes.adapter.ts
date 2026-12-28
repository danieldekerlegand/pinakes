import type {
  DatasetAdapter,
  DimensionProjections,
  ProjectionOptions,
  RelationalLink,
} from "./types";
import { parseYearRange } from "./project-helpers";
import { valueInWords } from "@/lib/data-explorer/columns";

interface SoundChange {
  id: string;
  name: string;
  familyId: string;
  sourceLanguageId: string;
  targetLanguageId: string;
  changeRule: string;
  environment: string;
  dateRange: string;
  examples: Array<{ before: string; after: string; meaning: string }>;
  relatedChanges: string[];
}

function matchesQuery(c: SoundChange, q: string): boolean {
  if (!q) return true;
  const ql = q.toLowerCase();
  return (
    c.name.toLowerCase().includes(ql) ||
    c.changeRule?.toLowerCase().includes(ql) ||
    c.environment?.toLowerCase().includes(ql) ||
    c.sourceLanguageId?.toLowerCase().includes(ql) ||
    c.targetLanguageId?.toLowerCase().includes(ql) ||
    c.familyId?.toLowerCase().includes(ql)
  );
}

function project(
  rows: SoundChange[],
  opts: ProjectionOptions
): DimensionProjections {
  const facets = opts.facetFilters ?? {};
  const filtered = rows.filter((c) => {
    if (facets.familyId && c.familyId !== facets.familyId) return false;
    if (facets.sourceLanguageId && c.sourceLanguageId !== facets.sourceLanguageId) return false;
    if (!matchesQuery(c, opts.searchQuery ?? "")) return false;
    return true;
  });

  const filteredIds = new Set(filtered.map((c) => c.id));

  const temporal = filtered.flatMap((c) => {
    const range = parseYearRange(c.dateRange);
    if (!range) return [];
    return [{
      id: c.id,
      label: `${c.name} (${c.changeRule})`,
      startYear: range[0],
      endYear: range[1],
      group: valueInWords("familyId", c.familyId ?? "Other", opts.names),
      payload: c,
    }];
  });

  // Relational links from explicit relatedChanges (deduped, intra-filter only)
  const relationalLinks: RelationalLink[] = [];
  const seen = new Set<string>();
  for (const c of filtered) {
    for (const otherId of c.relatedChanges ?? []) {
      if (!filteredIds.has(otherId)) continue;
      const [a, b] = c.id < otherId ? [c.id, otherId] : [otherId, c.id];
      const key = `${a}|${b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      relationalLinks.push({ source: a, target: b, kind: "related-change" });
    }
  }

  const relational = {
    nodes: filtered.map((c) => ({
      id: c.id,
      label: c.changeRule || c.name,
      group: valueInWords("familyId", c.familyId ?? "Other", opts.names),
      magnitude: c.relatedChanges?.length ?? 0,
      payload: c,
    })),
    links: relationalLinks,
  };

  const categorical = filtered.map((c) => ({
    id: c.id,
    label: c.name,
    facets: {
      familyId: c.familyId,
      sourceLanguageId: c.sourceLanguageId,
      targetLanguage: c.targetLanguageId,
      rule: c.changeRule,
      environment: c.environment,
      dateRange: c.dateRange,
      exampleCount: c.examples?.length ?? 0,
    },
    payload: c,
  }));

  return { temporal, relational, categorical };
}

export const soundChangesAdapter: DatasetAdapter<SoundChange> = {
  id: "sound-changes",
  name: "Sound changes",
  category: "Languages",
  endpoint: "/api/sound-changes",
  names: ["/api/languages", "/api/language-families"],
  unwrap: (resp) => (resp as { changes?: SoundChange[] })?.changes ?? [],
  dimensions: ["temporal", "relational", "categorical"],
  filterableFacets: [
    { key: "familyId", label: "Family" },
    { key: "sourceLanguageId", label: "Compared with" },
  ],
  project,
};
