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
/** What the question search could not use, or had to stretch */
export type Reading = { unknownPlace?: string; unknownPeriod?: string; ignored?: string; elsewhere?: boolean; widenedYears?: number; readAs?: string };
type Found = { results: Hit[]; totalCount?: number; facets?: SearchFacets; query?: string | Reading };

/** "Battles near Rome", "Egypt in 3000 BCE": asked of the search that knows places and years. */
const isQuestion = (text: string) =>
  /^(what|which|where|when|who|how|show|find|list)\b/i.test(text) ||
  /\b(near|around|in|of|from|through|during|before|after|since|until|between)\s+\w/i.test(text) ||
  // "battles", "Greek gods", "battles 1066"
  /\b(battles|wars|empires|kingdoms|civilizations|cultures|gods|goddesses|deities|religions|languages|cities|dishes|instruments|scripts|alphabets|dances|myths|haplogroups|inventions|migrations|cuisines|epics|trade routes|writing systems)\b/i.test(text) ||
  /\d\s*(bce|bc|ce|ad)\b|\d(st|nd|rd|th) (century|millennium)|years ago/i.test(text);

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
    total: query.data?.totalCount ?? 0,
    reading: typeof query.data?.query === "object" ? query.data.query : {},
    failed: query.isError,
    /** The hits are those of an earlier text */
    waiting: wanted !== "" && (wanted !== settled || query.isPending || query.isPlaceholderData),
    refetch: query.refetch,
  };
}
