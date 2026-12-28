import { RecordPeek, type Drawn } from '@/components/record/RecordPeek';
import { DetailDrawer, DetailDrawerContent, DetailDrawerHeader } from '@/components/ui/detail-drawer';
import { formatYear } from '@/lib/data-explorer/format-year';
import type { Provenance } from '@/lib/record';
import type { IngredientOriginFeature } from './IngredientOriginsLayer';

/** What each kind of thing on the map is called among the records. */
const DOMAINS = {
  'language-range': 'language', language: 'language', 'archaeological-site': 'archaeological-site', 'archaeological-culture': 'archaeological-culture',
  civilization: 'civilization', route: 'migration-route', cuisine: 'cuisine', music: 'music-tradition', dance: 'dance-tradition',
  religion: 'religion', battle: 'battle', settlement: 'settlement', deity: 'deity', haplogroup: 'haplogroup', 'foodway-event': 'foodway-event',
  'kinship-system': 'kinship-system', 'architectural-style': 'architectural-style', 'ingredient-origin': null,
  'cooking-technique': 'cooking-technique', 'urheimat-hypothesis': 'urheimat-hypothesis',
} as const;

/** Where a feature drawn as an area keeps the id of its record; the others are records themselves. */
const OWN_ID: Partial<Record<keyof typeof DOMAINS, string>> = {
  'language-range': 'languageId', 'archaeological-site': 'siteId', 'archaeological-culture': 'cultureId', civilization: 'civilizationId', route: 'routeId',
};

// Each layer has a shape of its own for what it draws, and this reads only what they share
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MapFeatureData = { featureType: keyof typeof DOMAINS; feature: any };

/** Who says that a language was spoken where it is drawn. */
export function drawnOf({ featureType, feature }: MapFeatureData): Drawn | undefined {
  if (featureType !== 'language-range') return undefined;
  const p = feature.properties;
  const provenance: Provenance = {
    sources: p.sources ?? [], sourceUrl: p.sourceUrl ?? null, retrievedAt: null, confidence: p.confidence === undefined ? null : p.confidence / 100,
    license: p.license ?? null, licenseTier: 'unknown', wikidataQid: null,
  };
  return { label: p.timePeriod?.label, hand: !p.sourceUrl, place: p.rangeType === 'place', provenance };
}

/** The thing chosen on the map. */
export function MapFeaturePeek({ data, onClose }: { data: MapFeatureData | null; onClose: () => void }) {
  if (!data) return null;
  const { featureType, feature } = data;
  const p = feature.properties ?? feature;
  if (featureType === 'ingredient-origin') return <Ingredient ingredient={p} onClose={onClose} />;
  const domain = DOMAINS[featureType]!;
  // A settlement has a `cultureId` too, which is not its own
  const own = OWN_ID[featureType];
  const id = (own && p[own]) || feature.id;
  return <RecordPeek domain={domain} id={id} name={p.languageName ?? p.name ?? p.hypothesisName ?? ''} drawn={drawnOf(data)} onClose={onClose} />;
}

/** Ingredients have no record of their own, so this is all there is on one. */
function Ingredient({ ingredient, onClose }: { ingredient: IngredientOriginFeature; onClose: () => void }) {
  const { name, nativeName, originRegion, timeOrigin, description } = ingredient;
  return (
    <DetailDrawer isOpen onClose={onClose} label={name}>
      <DetailDrawerHeader title={name} subtitle={['Ingredient', nativeName].filter(Boolean).join(' · ')} onClose={onClose} />
      <DetailDrawerContent className="space-y-3">
        <p className="text-highlight">{[originRegion && `From ${originRegion}`, timeOrigin !== null && `since about ${formatYear(timeOrigin)}`].filter(Boolean).join(', ')}</p>
        {description && <p className="font-serif text-lg leading-relaxed">{description}</p>}
      </DetailDrawerContent>
    </DetailDrawer>
  );
}
