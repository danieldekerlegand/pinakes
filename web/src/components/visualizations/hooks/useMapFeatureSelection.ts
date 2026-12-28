import { useState, useCallback, useEffect } from 'react';
import type { MapFeatureData } from '../map-layers/MapFeaturePeek';
import type {
  LanguageRangeFeature,
  ArchaeologicalSiteFeature,
  ArchaeologicalCultureFeature,
  CivilizationFeature,
  HistoricalRouteFeature,
} from '../../../lib/visualization/geospatial-types';

/**
 * Encodes a selected feature into a URL search param string: `?feature=<type>:<id>`
 */
export function encodeFeatureParam(featureType: string, featureId: string): string {
  return `${featureType}:${encodeURIComponent(featureId)}`;
}

/**
 * Decodes a `feature` search param into { featureType, featureId } or null.
 */
export function decodeFeatureParam(param: string | null): { featureType: string; featureId: string } | null {
  if (!param) return null;
  const idx = param.indexOf(':');
  if (idx < 1) return null;
  return {
    featureType: param.slice(0, idx),
    featureId: decodeURIComponent(param.slice(idx + 1)),
  };
}

/**
 * Reads the initial `feature` param from the current URL's search string.
 */
function getInitialFeatureFromURL(): { featureType: string; featureId: string } | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return decodeFeatureParam(params.get('feature'));
}

/**
 * Updates the URL search params with the selected feature without triggering navigation.
 */
function updateURLFeature(featureType: string | null, featureId: string | null) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (featureType && featureId) {
    url.searchParams.set('feature', encodeFeatureParam(featureType, featureId));
  } else {
    url.searchParams.delete('feature');
  }
  window.history.replaceState({}, '', url.toString());
}

export interface FeatureLookupCollections {
  languageRanges?: LanguageRangeFeature[];
  languages?: { id: string; name: string }[];
  archaeologicalSites?: ArchaeologicalSiteFeature[];
  archaeologicalCultures?: ArchaeologicalCultureFeature[];
  civilizations?: CivilizationFeature[];
  routes?: HistoricalRouteFeature[];
  cuisines?: any[];
  music?: any[];
  dance?: any[];
  religions?: any[];
  battles?: any[];
  settlements?: any[];
  deities?: any[];
  haplogroups?: any[];
  foodwayEvents?: any[];
  kinshipSystems?: any[];
  architecturalStyles?: any[];
  ingredientOrigins?: any[];
  cookingTechniques?: any[];
  urheimatHypotheses?: any[];
}

export type FeatureType = MapFeatureData['featureType'];

/** Where each type's features live, and the property holding a GeoJSON feature's id. */
const COLLECTIONS: [type: FeatureType, collection: keyof FeatureLookupCollections, idProperty?: string][] = [
  ['language-range', 'languageRanges', 'languageId'],
  ['language', 'languages'],
  ['archaeological-site', 'archaeologicalSites', 'siteId'],
  ['archaeological-culture', 'archaeologicalCultures', 'cultureId'],
  ['civilization', 'civilizations', 'civilizationId'],
  ['route', 'routes', 'routeId'],
  ['cuisine', 'cuisines'],
  ['music', 'music'],
  ['dance', 'dance'],
  ['religion', 'religions'],
  ['battle', 'battles'],
  ['settlement', 'settlements'],
  ['deity', 'deities'],
  ['haplogroup', 'haplogroups'],
  ['foodway-event', 'foodwayEvents'],
  ['kinship-system', 'kinshipSystems'],
  ['architectural-style', 'architecturalStyles'],
  ['ingredient-origin', 'ingredientOrigins'],
  ['cooking-technique', 'cookingTechniques'],
  ['urheimat-hypothesis', 'urheimatHypotheses'],
];

/**
 * Finds a feature by id. Ids are unique within a type only ("french" is a language range
 * and a cuisine), so the wanted type is searched first when it is known.
 */
export function findFeature(
  featureId: string,
  collections: FeatureLookupCollections,
  featureType?: string,
): MapFeatureData | null {
  const order = [...COLLECTIONS].sort((a, b) => Number(b[0] === featureType) - Number(a[0] === featureType));
  for (const [type, collection, idProperty] of order) {
    const feature = (collections[collection] as any[] | undefined)?.find(
      (f) => ((idProperty && f.properties?.[idProperty]) || f.id) === featureId,
    );
    if (feature) return { featureType: type, feature } as MapFeatureData;
  }
  return null;
}

export interface UseMapFeatureSelectionReturn {
  selectedFeatureData: MapFeatureData | null;
  selectedFeatureId: string | null;
  selectFeature: (id: string, featureType?: FeatureType) => void;
  clearSelection: () => void;
}

/**
 * Hook that manages map feature selection state and URL deep-linking.
 *
 * When a feature is clicked, it:
 * 1. Looks up the feature data across all collections
 * 2. Updates state to show the info panel
 * 3. Updates the URL with a sharable `?feature=type:id` param
 *
 * On mount, it reads the URL for an initial selection (deep-link support).
 */
export function useMapFeatureSelection(
  collections: FeatureLookupCollections,
): UseMapFeatureSelectionReturn {
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(() => {
    const initial = getInitialFeatureFromURL();
    return initial?.featureId ?? null;
  });

  const [selectedFeatureData, setSelectedFeatureData] = useState<MapFeatureData | null>(null);

  // Resolve deep-linked feature once data is available
  useEffect(() => {
    if (!selectedFeatureId) {
      setSelectedFeatureData(null);
      return;
    }

    const urlInfo = getInitialFeatureFromURL();
    const type = urlInfo?.featureId === selectedFeatureId ? urlInfo.featureType : undefined;
    setSelectedFeatureData(findFeature(selectedFeatureId, collections, type));
  }, [selectedFeatureId, collections]);

  const selectFeature = useCallback(
    (id: string, featureType?: FeatureType) => {
      setSelectedFeatureId(id);
      const data = findFeature(id, collections, featureType);
      setSelectedFeatureData(data);
      if (data) {
        updateURLFeature(data.featureType, id);
      }
    },
    [collections],
  );

  const clearSelection = useCallback(() => {
    setSelectedFeatureId(null);
    setSelectedFeatureData(null);
    updateURLFeature(null, null);
  }, []);

  return {
    selectedFeatureData,
    selectedFeatureId,
    selectFeature,
    clearSelection,
  };
}
