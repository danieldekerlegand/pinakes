/** What `/api/record/:domain/:id` says about one record. */
export type Provenance = {
  sources: string[];
  sourceUrl: string | null;
  retrievedAt: string | null;
  /** 0 to 1 */
  confidence: number | null;
  license: string | null;
  licenseTier: string;
  wikidataQid: string | null;
};
export type RecordLink = { domain: string; id: string; name: string };
export type RecordArea = {
  label: string | null;
  start: number | null;
  end: number | null;
  geometry: GeoJSON.Geometry;
  provenance: Provenance;
};
/** One side of a descent or influence; `self` is the record being read. */
export type LineageEnd = { name: string; link: RecordLink | null; self: boolean };
export type CorpusRecord = {
  domain: string;
  kind: string;
  id: string;
  stableId: string | null;
  name: string;
  nativeName: string | null;
  summary: string | null;
  years: { start: number | null; end: number | null };
  place: { lat: number; lng: number } | null;
  areas: RecordArea[];
  facts: { label: string; values: string[] }[];
  links: { label: string; total: number; items: (RecordLink | { domain: null; id: null; name: string })[] }[];
  lineage: {
    subject: LineageEnd;
    verb: string;
    object: LineageEnd;
    start: number | null;
    end: number | null;
    description: string | null;
    provenance: Provenance;
  }[];
  provenance: Provenance;
};

export const recordPath = (domain: string, id: string) => `/entity/${domain}/${encodeURIComponent(id)}`;

const LAYERS: Record<string, string> = {
  language: 'language-range-polygons,language-points', civilization: 'civilizations', 'archaeological-culture': 'archaeological-cultures',
  'archaeological-site': 'archaeological-sites', settlement: 'settlements', deity: 'mythology', religion: 'religions', cuisine: 'cuisines',
  'cooking-technique': 'cooking-techniques', 'foodway-event': 'foodway-events', 'migration-route': 'routes', 'trade-route': 'routes',
  'music-tradition': 'music', 'dance-tradition': 'dance', 'architectural-style': 'architectural-styles', 'kinship-system': 'kinship-systems',
  battle: 'battles', 'urheimat-hypothesis': 'urheimat-hypotheses',
};

/** The atlas with this kind of record on it, in a year when this one was there. */
export function atlasPath(domain: string, start: number | null, end: number | null): string | null {
  const layers = LAYERS[domain];
  if (!layers) return null;
  const year = start !== null && end !== null ? Math.round((start + end) / 2) : (end ?? start);
  return `/?view=map&layers=${layers}${year === null ? '' : `&year=${year}`}`;
}

export const LICENCE_TIERS: Record<string, { name: string; means: string }> = {
  core: { name: 'Open', means: 'Free to use, with credit where the licence asks for it' },
  'share-alike': { name: 'Share-alike', means: 'Free to use if what you make carries the same licence' },
  'non-commercial': { name: 'Non-commercial', means: 'Not for commercial use' },
  unknown: { name: 'Licence unknown', means: 'Nobody has recorded what may be done with this, so ask before you reuse it' },
};
