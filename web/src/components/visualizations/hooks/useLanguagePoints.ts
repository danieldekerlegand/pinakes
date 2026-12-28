import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Language, LanguageFamilyWithChildren } from '@contracts/types';
import { parseTimeString } from '../../../lib/visualization/data-transformers';
import { filterGeoJSONByTime } from '../../../lib/visualization/geospatial-transformers';
import type { LanguageRangeFeature, TimePeriod } from '../../../lib/visualization/geospatial-types';

/** A language with no dates is a present-day record: the published areas start here too. */
const PRESENT = 2000;

/** The languages with a place but no published area, as points. */
export function languagePoints(
  languages: Language[],
  families: Map<string, string>,
  areas: LanguageRangeFeature[],
): LanguageRangeFeature[] {
  const mapped = new Set(areas.map((area) => area.properties.languageId));
  return languages.flatMap((lang) => {
    const { lat, lng } = lang.coordinates ?? {};
    if (typeof lat !== 'number' || typeof lng !== 'number' || mapped.has(lang.id)) return [];
    return [{
      type: 'Feature' as const,
      id: `${lang.id}-place`,
      geometry: { type: 'Point' as const, coordinates: [lng, lat] },
      properties: {
        languageId: lang.id,
        languageName: lang.name,
        nativeName: lang.nativeName || undefined,
        familyId: lang.familyId ?? '',
        familyName: families.get(lang.familyId ?? '') ?? '',
        rangeType: 'place' as const,
        timePeriod: {
          start: lang.timeOrigin ? parseTimeString(lang.timeOrigin) : null,
          end: lang.timeEnd ? parseTimeString(lang.timeEnd) : null,
        } as TimePeriod,
        sources: [],
        totalSpeakers: lang.totalSpeakers || undefined,
        region: lang.region || undefined,
        status: lang.status || undefined,
        iso639_1: lang.iso639_1 || undefined,
        iso639_2: lang.iso639_2 || undefined,
      },
    }];
  });
}

export const pointsIn = (points: LanguageRangeFeature[], year: number) =>
  filterGeoJSONByTime(points, year).filter(({ properties: { timePeriod: { start, end } } }) => start !== null || end !== null || year >= PRESENT);

/** `areas` is undefined until the published areas are here, so no dot is drawn and then taken back. */
export function useLanguagePoints(enabled: boolean, areas: LanguageRangeFeature[] | undefined) {
  const languages = useQuery<Language[]>({ queryKey: ['/api/languages'], staleTime: 10 * 60 * 1000, enabled });
  const { data: tree } = useQuery<LanguageFamilyWithChildren[]>({ queryKey: ['/api/language-families/tree'], enabled, retryOnMount: false });
  const points = useMemo(() => {
    if (!enabled || !languages.data || !areas) return [];
    const names = new Map<string, string>();
    const walk = (families: LanguageFamilyWithChildren[]) => families.forEach((f) => { names.set(f.id, f.name); walk(f.children); });
    walk(tree ?? []);
    return languagePoints(languages.data, names, areas);
  }, [enabled, languages.data, tree, areas]);
  return { points, loading: languages.isLoading, failed: languages.isError, retry: languages.refetch };
}
