/**
 * Client-side facet helpers for the global search dialog (US-005).
 *
 * These are the **pure** pieces of faceted search — toggling an active-filter
 * list and building the `/api/search` URL with facet params — so they can be
 * unit-tested (client tests run in a `node` env with no DOM; component `.tsx`
 * changes stay typecheck-only). The server computes the facet *counts* and
 * applies the filtering; see `services/api/src/pinakes/search/global_search.py`.
 */

/** One facet bucket returned by the server: a value and its unfiltered count. */
export interface FacetCount {
  value: string;
  count: number;
}

/** Facet breakdowns returned on a {@link SearchResponse}. */
export interface SearchFacets {
  entityType: FacetCount[];
  source: FacetCount[];
}

/** The facet filters a user has toggled on. */
export interface SearchFilters {
  entityTypes?: string[];
  sources?: string[];
}

/**
 * Toggle `value` in an active-filter list: add it if absent, remove it if
 * present. Returns a new array (never mutates), so it is safe as a React state
 * updater.
 */
export function toggleFacetValue(active: string[], value: string): string[] {
  return active.includes(value)
    ? active.filter((v) => v !== value)
    : [...active, value];
}

/**
 * Build the `/api/search` request URL for a query plus any active facet filters.
 * `types`/`sources` are comma-separated; the server parses them with
 * `parseSearchFilters`. Omits a dimension entirely when it is empty.
 */
export function buildSearchUrl(query: string, filters: SearchFilters = {}): string {
  const params = new URLSearchParams({ q: query });
  if (filters.entityTypes?.length) params.set("types", filters.entityTypes.join(","));
  if (filters.sources?.length) params.set("sources", filters.sources.join(","));
  return `/api/search?${params.toString()}`;
}

/** What each kind of record is called, many of them at a time. */
export const KIND_NAMES: Record<string, string> = {
  language: "Languages",
  "language-family": "Language families",
  word: "Words",
  "writing-system": "Writing systems",
  civilization: "Civilizations",
  "archaeological-site": "Archaeological sites",
  "archaeological-culture": "Archaeological cultures",
  settlement: "Settlements",
  battle: "Battles",
  "migration-route": "Migrations",
  "trade-route": "Trade routes",
  "trade-good": "Trade goods",
  religion: "Religions",
  deity: "Deities",
  cuisine: "Cuisines",
  "cuisine-item": "Dishes",
  "foodway-event": "Travels of a food",
  "music-tradition": "Music",
  "musical-instrument": "Instruments",
  "dance-tradition": "Dances",
  "art-tradition": "Art",
  "architectural-style": "Architecture",
  "kinship-system": "Kinship systems",
  "cooking-technique": "Ways of cooking",
  "literary-tradition": "Literatures",
  "literary-work": "Books and texts",
  "myth-motif": "Themes of myth",
  haplogroup: "Genetic lineages",
  innovation: "Inventions",
  "culture-profile": "Cultures",
  "urheimat-hypothesis": "Homeland theories",
};
export const kindName = (type: string) =>
  KIND_NAMES[type] ?? type.replace(/[-_]/g, " ").replace(/^./, (first) => first.toUpperCase());

const DIRECTIONS: Record<string, string> = { LTR: "written left to right", RTL: "written right to left", TTB: "written top to bottom" };

/** The service's note on a hit, without the ids and codes in it. */
export function describeHit({ id, description, entityType }: { id: string; description?: string | null; entityType: string }): string {
  return (description ?? "")
    .split(" — ")
    .map((part) => part.trim())
    .filter((part) => part && !/^unknown$/i.test(part) && part !== id && part.toLowerCase() !== entityType.replace(/-/g, " "))
    .map((part) => DIRECTIONS[part] ?? part.replace(/^-(\d+)$/, "$1 BCE"))
    .join(", ")
    .replace(/^./, (first) => first.toUpperCase());
}
