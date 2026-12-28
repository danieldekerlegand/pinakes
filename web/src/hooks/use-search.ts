import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { buildSearchUrl, type SearchFacets } from "@/lib/search-facets";

export type Hit = {
  entityType: string;
  id: string;
  displayName: string;
  description?: string | null;
  distanceKm?: number | null;
  timePeriod?: string | null;
};
type Found = { results: Hit[]; facets?: SearchFacets; query?: string | { unknownPlace?: string } };

/** "Battles near Rome", "Egypt in 3000 BCE": asked of the search that knows places and years. */
const isQuestion = (text: string) =>
  /^(what|which|where|who|how|show|find|list)\b/i.test(text) ||
  /\b(near|around)\s+\w/i.test(text) ||
  /\b(in|during)\b.*\b(bce|bc|ce|ad|\d{3,4})\b/i.test(text) ||
  /\b\d{1,5}\s*(bce|bc|ce|ad)\b/i.test(text);

function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Everything on record that answers to the text, once the typing pauses. */
export function useSearch(text: string, types: string[] = []) {
  const wanted = text.trim();
  const settled = useSettled(wanted, 200);
  const url = isQuestion(settled) ? `/api/search/natural?q=${encodeURIComponent(settled)}` : buildSearchUrl(settled, { entityTypes: types });
  const query = useQuery<Found>({ queryKey: [url], enabled: settled !== "", placeholderData: keepPreviousData });
  return {
    hits: wanted ? query.data?.results ?? [] : [],
    facets: wanted ? query.data?.facets?.entityType ?? [] : [],
    /** The place a question names that is not on record */
    unknownPlace: typeof query.data?.query === "object" ? query.data.query.unknownPlace : undefined,
    failed: query.isError,
    /** The hits are those of an earlier text */
    waiting: wanted !== "" && (wanted !== settled || query.isPending || query.isPlaceholderData),
    refetch: query.refetch,
  };
}
