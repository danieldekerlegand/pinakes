import { formatYear } from './data-explorer/format-year';
import { languageName } from './language-name';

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

/** "753 BCE to 476 CE", "From 1500 BCE", or nothing where no year is known */
export function yearsOf({ start, end }: { start: number | null; end: number | null }): string | null {
  if (start !== null && end !== null && start !== end) {
    const from = Math.sign(start) === Math.sign(end) ? Math.abs(start).toString() : formatYear(start);
    return `${from} to ${formatYear(end)}`;
  }
  if (start !== null) return end === start ? formatYear(start) : `From ${formatYear(start)}`;
  return end === null ? null : `Until ${formatYear(end)}`;
}

export const recordPath = (domain: string, id: string) => `/entity/${domain}/${encodeURIComponent(id)}`;

const LAYERS: Record<string, string> = {
  language: 'language-range-polygons,language-points', civilization: 'civilizations', 'archaeological-culture': 'archaeological-cultures',
  'archaeological-site': 'archaeological-sites', settlement: 'settlements', deity: 'mythology', religion: 'religions', cuisine: 'cuisines',
  'cooking-technique': 'cooking-techniques', 'foodway-event': 'foodway-events', 'migration-route': 'routes', 'trade-route': 'routes',
  'music-tradition': 'music', 'dance-tradition': 'dance', 'architectural-style': 'architectural-styles', 'kinship-system': 'kinship-systems',
  battle: 'battles', 'urheimat-hypothesis': 'urheimat-hypotheses',
};

const corners = (coordinates: unknown): number[][] =>
  Array.isArray(coordinates) ? (typeof coordinates[0] === 'number' ? [coordinates as number[]] : coordinates.flatMap(corners)) : [];

/** The middle of a shape and the zoom that shows it whole, or of a place and what is near it. */
function view(place: { lat: number; lng: number } | null, geometry?: GeoJSON.Geometry) {
  const points = geometry && 'coordinates' in geometry ? corners(geometry.coordinates) : [];
  if (points.length === 0) return place && { ...place, zoom: 6 };
  const [lngs, lats] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const [west, east, south, north] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
  const wide = Math.max(east - west, (north - south) * 2, 1);
  return { lat: (south + north) / 2, lng: (west + east) / 2, zoom: Math.min(7, Math.max(2, Math.floor(Math.log2(1000 / wide)))) };
}

/** The atlas turned to one record: its kind of layer, a year when it was there, and a ring round it if it is a point among many. */
export function atlasPath({ domain, name, place }: Pick<CorpusRecord, 'domain' | 'name' | 'place'>, start: number | null, end: number | null, geometry?: GeoJSON.Geometry): string | null {
  const layers = LAYERS[domain];
  if (!layers) return null;
  const year = start !== null && end !== null ? Math.round((start + end) / 2) : (end ?? start);
  const at = view(place, geometry);
  const where = at ? `&lat=${at.lat.toFixed(4)}&lng=${at.lng.toFixed(4)}&zoom=${at.zoom}${geometry ? '' : `&mark=${encodeURIComponent(name)}`}` : '';
  return `/?view=map&layers=${layers}${year === null ? '' : `&year=${year}`}${where}`;
}

export const LICENCE_TIERS: Record<string, { name: string; means: string }> = {
  core: { name: 'Open', means: 'Free to use, with credit where the license asks for it' },
  'share-alike': { name: 'Share-alike', means: 'Free to use if what you make carries the same license' },
  'non-commercial': { name: 'Non-commercial', means: 'Not for commercial use' },
  unknown: { name: 'License not recorded', means: 'Nobody has recorded what may be done with this, so ask before you reuse it' },
};

/** The records it is joined to, without the codes that no list has a name for. */
export const namedLinks = (links: CorpusRecord['links']): CorpusRecord['links'] =>
  links.flatMap((group) => {
    const items = group.items.filter((item) => item.domain !== null || !/^([a-z]{2,3}|None)$/.test(languageName(item.name)));
    return items.length > 0 ? [{ ...group, items, total: group.total - (group.items.length - items.length) }] : [];
  });
