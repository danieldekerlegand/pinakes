import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QUIET, useFamilyColors } from '@/hooks/use-family-colors';
import {
  ARCHAEOLOGICAL_SITE_COLORS, ARCHITECTURE_REGION_COLORS, BATTLE_COLORS, COOKING_TECHNIQUE_COLORS, DANCE_TYPE_COLORS, FOODWAY_MECHANISM_COLORS,
  GENETIC_CORRELATION_COLORS, HAPLOGROUP_COLORS, INTERACTION_COLORS, KINSHIP_SYSTEM_COLORS, LANGUAGE_CONTACT_COLORS, MATERIAL_CULTURE_COLORS,
  MUSIC_REGION_COLORS, MYTHOLOGY_COLORS, REGION_COLORS, RELIGION_COLORS, ROUTE_TYPE_COLORS, WATER_TYPE_COLORS, kindIn,
} from '@/lib/visualization/color-theme';
import type { LayerConfig, LayerType } from '@/lib/visualization/geospatial-types';

type Row = { color: string; label: string; count?: number };

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1).replace(/-/g, ' ');

const NAMES: Record<string, string> = { unknown: 'Other', superstrate: 'From the language of those who ruled', substrate: 'From the language spoken there before', adstrate: 'From a neighbor', borrowing: 'Words taken over', 'Y-chromosome': 'Through fathers (Y DNA)', mtDNA: 'Through mothers (mitochondrial DNA)' };

/** A row for each color, with every kind that is drawn in it. */
export function rows(colors: Record<string, string>): Row[] {
  const byColor = Map.groupBy(Object.entries(colors), ([, color]) => color);
  return Array.from(byColor, ([color, kinds]) => ({ color, label: kinds.map(([kind]) => (NAMES[kind] ?? sentence(kind))).join(', ') }));
}

const LANGUAGES: LayerType[] = ['language-ranges', 'language-range-polygons', 'language-points'];
/** The layers drawn in the colors of a table, straight from that table, so that the key cannot differ from the map. */
const TABLES: Partial<Record<LayerType, Record<string, string>>> = {
  routes: ROUTE_TYPE_COLORS,
  'archaeological-sites': ARCHAEOLOGICAL_SITE_COLORS,
  battles: { 'where a battle was fought': BATTLE_COLORS.fill, 'fought this year': INTERACTION_COLORS.flashFill },
  'material-culture': MATERIAL_CULTURE_COLORS,
  cuisines: REGION_COLORS,
  'ingredient-origins': REGION_COLORS,
  music: MUSIC_REGION_COLORS,
  dance: DANCE_TYPE_COLORS,
  religions: RELIGION_COLORS,
  mythology: MYTHOLOGY_COLORS,
  haplogroups: HAPLOGROUP_COLORS,
  'language-contacts': LANGUAGE_CONTACT_COLORS,
  'foodway-events': FOODWAY_MECHANISM_COLORS,
  'kinship-systems': KINSHIP_SYSTEM_COLORS,
  'architectural-styles': ARCHITECTURE_REGION_COLORS,
  'cooking-techniques': COOKING_TECHNIQUE_COLORS,
  'rivers-and-waters': WATER_TYPE_COLORS,
  'genetic-linguistic-correlation': { 'genes and speech agree': GENETIC_CORRELATION_COLORS.strong, 'agree in part': GENETIC_CORRELATION_COLORS.moderate, 'agree a little': GENETIC_CORRELATION_COLORS.weak, 'go different ways': GENETIC_CORRELATION_COLORS.divergence },
};
/** Layers in which each thing has a color of its own. */
const EACH: Partial<Record<LayerType, string>> = {
  civilizations: 'Colors tell one civilization from the next. Choose one to read about it.',
  'empires-timeline': 'Colors tell one empire from the next. Choose one for its name.',
  'archaeological-cultures': 'Colors tell one culture from the next. Choose one to read about it.',
  settlements: 'Each settlement has the color of its civilization. Choose one for its name.',
  'urheimat-hypotheses': 'Where a family of languages may have begun. Choose one to read who thinks so.',
};

/** The kinds of a layer among the records drawn, with "unknown" for those that its table does not name. */
export const kindsDrawn = (type: LayerType, values: (string | null | undefined)[]) => new Set(values.map((value) => kindIn(TABLES[type]!, value) ?? 'unknown'));

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="mb-1 font-sans text-xs font-semibold text-muted-foreground">{title}</h3>{children}</section>;
}

function Rows({ rows, line }: { rows: Row[]; line?: boolean }) {
  return (
    <ul className="space-y-1">
      {rows.map(({ color, label, count }) => (
        <li key={label} className="flex items-baseline gap-2">
          <span className={`shrink-0 self-start ${line ? 'mt-2 h-0.5 w-4' : 'mt-1 h-2.5 w-2.5 rounded-full'}`} style={{ background: color }} aria-hidden="true" />
          <span className="min-w-0 flex-1">{label}</span>
          {count !== undefined && <span className="tabular-nums text-muted-foreground">{count.toLocaleString('en')}</span>}
        </li>
      ))}
    </ul>
  );
}

type Present = Partial<Record<LayerType, Set<string>>>;
const explainedLayers = (layerConfigs: Map<string, LayerConfig>, activeLayers: Set<string>, present: Present) => Array.from(layerConfigs.values()).filter(({ id, type }) => activeLayers.has(id) && present[type]?.size !== 0);

/** Whether anything on the map needs its colors explained. */
export const hasKey = (layerConfigs: Map<string, LayerConfig>, activeLayers: Set<string>, present: Present = {}) => explainedLayers(layerConfigs, activeLayers, present).length > 0;

/** What the colors of the layers in view stand for. */
export function MapLegend({ layerConfigs, activeLayers, present = {}, onClose }: { layerConfigs: Map<string, LayerConfig>; activeLayers: Set<string>; /** The kinds of a layer that are on the map now; a layer not named here shows all of its own */ present?: Present; onClose: () => void }) {
  const { key } = useFamilyColors(LANGUAGES.some((id) => activeLayers.has(id)));
  const layers = explainedLayers(layerConfigs, activeLayers, present);
  const kindsOf = (type: LayerType) => {
    const colors = present[type]?.has('unknown') ? { unknown: INTERACTION_COLORS.defaultFallback, ...TABLES[type]! } : TABLES[type]!;
    // "Other" stands last
    return Object.fromEntries(Object.entries(colors).filter(([kind]) => present[type]?.has(kind) ?? true).sort(([a], [b]) => Number(a === 'unknown') - Number(b === 'unknown')));
  };
  if (layers.length === 0) return null;
  return (
    <section aria-label="Key" id="map-key" className="pointer-events-auto flex max-h-[min(26rem,var(--map-work-height,45vh))] w-60 max-w-[calc(100vw-2rem)] flex-col rounded-lg border bg-card text-sm text-card-foreground shadow-lg">
      <div className="flex items-center justify-between py-1 pl-3 pr-1">
        <h2 className="text-base">Key</h2>
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Close Key" onClick={onClose}><X className="h-4 w-4" aria-hidden="true" /></Button>
      </div>
      <div className="min-h-0 space-y-3 overflow-y-auto px-3 pb-3" tabIndex={0} role="group" aria-label="Colors">
        {layers.some(({ type }) => LANGUAGES.includes(type)) && key.length > 0 && (
          <Group title="All languages on record, by family">
            <Rows rows={[...key.map(({ name, color, languages }) => ({ label: name, color, count: languages })), { label: 'Smaller families, each in a quiet color', color: QUIET }]} />
            <p className="mt-1.5 text-muted-foreground">Living and extinct. One with no date on record shows in every year. {layers.some(({ type }) => type === 'language-range-polygons') && 'Areas without a dashed edge are published outlines, and only some languages have one. '}{layers.some(({ type }) => type === 'language-ranges') && 'Areas with a dashed edge are rough outlines drawn by hand. Where two meet the color is darker.'}</p>
          </Group>
        )}
        {layers.filter(({ type }) => TABLES[type] || EACH[type]).map(({ id, type, name }) => (
          <Group key={id} title={name}>
            {TABLES[type] ? <Rows rows={rows(kindsOf(type))} line={type === 'routes' || type === 'language-contacts'} /> : <p>{type === 'civilizations' && activeLayers.has('routes') ? 'The areas with a dashed edge. Choose one to read about it.' : EACH[type]}</p>}
            {type === 'archaeological-sites' && <p className="mt-1 text-muted-foreground">A circle with a number stands for that many sites, whatever its color. Zoom in to part them.</p>}
            {type === 'routes' && <p className="mt-1 text-muted-foreground">A dashed line crosses the sea.</p>}
          </Group>
        ))}
        {layers.filter(({ type }) => type.endsWith('heatmap')).map(({ id, name }) => (
          <Group key={id} title={name}>
            <span className="block h-2.5 rounded" style={{ background: 'linear-gradient(to right, blue, lime, red)' }} aria-hidden="true" />
            <p className="flex justify-between text-muted-foreground"><span>Few</span><span>Many</span></p>
          </Group>
        ))}
      </div>
    </section>
  );
}

/** The colors of the largest families in one line, for a map with no room for the whole key. */
export function FamilyStrip() {
  const { key } = useFamilyColors();
  return key.length === 0 ? null : <Strip label="Languages by family" rows={[...key.map(({ name, color }) => ({ label: name, color })), { label: 'Smaller families', color: QUIET }]} />;
}

/** The same for the kinds of route that are on the map. */
export function RouteStrip({ kinds }: { kinds: Set<string> }) {
  const shown = rows(Object.fromEntries(Object.entries(ROUTE_TYPE_COLORS).filter(([kind]) => kinds.has(kind))));
  return shown.length === 0 ? null : <Strip label="Kinds of route" rows={[...shown, { label: 'Civilizations, in gray', color: 'var(--muted-foreground)' }]} line />;
}

function Strip({ label, rows, line }: { label: string; rows: Row[]; line?: boolean }) {
  return (
    <ul aria-label={label} tabIndex={0} className="pointer-events-auto flex w-fit max-w-full gap-3 overflow-x-auto rounded-md border bg-card/95 px-3 py-1.5 text-xs [scrollbar-width:none] low:hidden">
      {rows.map(({ label, color }) => (
        <li key={label} className="flex items-center gap-1.5 whitespace-nowrap"><span className={line ? 'h-0.5 w-4' : 'h-2.5 w-2.5 rounded-full'} style={{ background: color }} aria-hidden="true" />{label}</li>
      ))}
    </ul>
  );
}
