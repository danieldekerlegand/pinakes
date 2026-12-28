/**
 * How each dataset's records become each chart in /explore. A chart is offered only for
 * a dataset that has an entry here, and every caption says what the chart leaves out.
 */

import { parseYear } from '../visualization/adapters/project-helpers';
import { formatYear } from './format-year';
import { buildChordDataFromRelationships } from '../../components/visualizations/shared/chord-diagram-utils';
import type {
  ChordModel,
  FlowModel,
  HeatmapModel,
  MapModel,
  NetworkModel,
  TimelineModel,
  TimelineRow,
  TreeModel,
  TreeNode,
  View,
} from './models';

// Records arrive as untyped JSON from three dozen endpoints.
export type Row = Record<string, any>;
/** The name of a language from its id, or the id when the corpus has no such language. */
export type LanguageName = (id: string) => string;
type Build<V extends View = View> = (rows: Row[], languageName: LanguageName) => V;

export type ChartType = View['model']['kind'];

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

const n = (count: number) => count.toLocaleString('en');

/** "38 of 277 cultures", or "277 cultures" when nothing was left out. */
function share(shown: number, total: number, noun: string): string {
  return shown === total ? `${n(total)} ${noun}` : `${n(shown)} of ${n(total)} ${noun}`;
}

const text = (value: unknown) => (value == null || value === 'null' ? '' : String(value).trim());

/** "silk-road" → "Silk Road", for ids that have no name of their own in the response. */
export function nameFromId(id: string): string {
  return id.replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** "split-from" → "Split from" */
const sentence = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]+/g, ' ');

/** There was no year 0; loaders write it where the date is missing. */
export function year(value: unknown): number | null {
  return parseYear(value) || null;
}

/** [lng, lat] from either form the API uses. */
export function lngLat(value: unknown): [number, number] | null {
  const [lat, lng] = Array.isArray(value)
    ? value
    : [(value as Row | null)?.lat, (value as Row | null)?.lng];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lng, lat];
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/**
 * Turn one path per record (e.g. [donor, type, recipient]) into a Sankey. Each column
 * keeps its `keep` largest entries; the rest join one "Other" node, never vanish.
 */
export function flow(paths: string[][], columns: string[], keep = 14): FlowModel {
  const kept = columns.map((_, c) => {
    const ranked = Array.from(countBy(paths, (p) => p[c])).sort((a, b) => b[1] - a[1]);
    // Folding a single entry would only hide its name.
    return new Set((ranked.length <= keep + 1 ? ranked : ranked.slice(0, keep)).map(([k]) => k));
  });
  const nodes = new Map<string, FlowModel['nodes'][number]>();
  const links = new Map<string, FlowModel['links'][number]>();
  for (const path of paths) {
    const ids = path.map((name, column) => {
      const label = kept[column].has(name) ? name : 'Other';
      const id = `${column}:${label}`;
      nodes.set(id, { id, label, column });
      return id;
    });
    for (let i = 1; i < ids.length; i++) {
      const key = `${ids[i - 1]}|${ids[i]}`;
      const link = links.get(key) ?? { source: ids[i - 1], target: ids[i], value: 0 };
      link.value += 1;
      links.set(key, link);
    }
  }
  return {
    kind: 'sankey',
    columns,
    nodes: Array.from(nodes.values()),
    links: Array.from(links.values()),
  };
}

function chord(pairs: [string, string][]): ChordModel {
  return {
    kind: 'chord',
    ...buildChordDataFromRelationships(
      // A pair within one group sits on the diagonal, where the builder adds it twice.
      pairs.map(([source, target]) => ({ source, target, value: source === target ? 0.5 : 1 })),
    ),
  };
}

function sum(nodes: TreeNode[]): number {
  return nodes.reduce((total, node) => total + node.size, 0);
}

const bySize = (a: TreeNode, b: TreeNode) => b.size - a.size || a.label.localeCompare(b.label);

/**
 * Nest records by parent id, each sized by every record under it. A record whose parent
 * is missing, or loops, is a root.
 */
export function nest(
  records: { id: string; parentId: string; label: string; detail?: string }[],
): TreeNode[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  const children = new Map<string, typeof records>();
  const roots: typeof records = [];
  for (const record of Array.from(byId.values())) {
    const seen = new Set([record.id]);
    let up = byId.get(record.parentId);
    while (up && !seen.has(up.id)) {
      seen.add(up.id);
      up = byId.get(up.parentId);
    }
    const loops = up !== undefined;
    if (!byId.has(record.parentId) || loops) roots.push(record);
    else children.set(record.parentId, [...(children.get(record.parentId) ?? []), record]);
  }
  const build = ({ id, label, detail }: (typeof records)[number]): TreeNode => {
    const below = (children.get(id) ?? []).map(build).sort(bySize);
    return { id, label, detail, children: below, size: below.length ? below.length + sum(below.filter((b) => b.children.length)) : 1 };
  };
  return roots.map(build).sort(bySize);
}

/** Group leaves by the first key, then the next, and so on. */
export function group(leaves: { id: string; label: string; path: string[] }[], depth = 0): TreeNode[] {
  const groups = new Map<string, typeof leaves>();
  for (const leaf of leaves) {
    const key = leaf.path[depth];
    groups.set(key, [...(groups.get(key) ?? []), leaf]);
  }
  return Array.from(groups, ([label, members]): TreeNode => {
    const deeper = members[0].path.length > depth + 1;
    return {
      id: members[0].path.slice(0, depth + 1).join('/'),
      label,
      size: members.length,
      children: deeper
        ? group(members, depth + 1)
        : members.map((m) => ({ id: m.id, label: m.label, size: 1, children: [] })),
    };
  }).sort(bySize);
}

/** Two kinds of thing joined by "has a", e.g. goods and the routes that carried them. */
function twoSided(
  pairs: { a: string; b: string; bLabel: string; aLabel: string }[],
  aGroup: string,
  bGroup: string,
): NetworkModel {
  const nodes = new Map<string, NetworkModel['nodes'][number]>();
  for (const { a, b, aLabel, bLabel } of pairs) {
    nodes.set(`a:${a}`, { id: `a:${a}`, label: aLabel, group: aGroup });
    nodes.set(`b:${b}`, { id: `b:${b}`, label: bLabel, group: bGroup });
  }
  return {
    kind: 'network',
    nodes: Array.from(nodes.values()),
    links: pairs.map(({ a, b }) => ({ source: `a:${a}`, target: `b:${b}`, value: 1 })),
  };
}

/** Links between records of one dataset. Each pair is drawn once, in whichever direction. */
function among(rows: Row[], linked: (row: Row) => string[]): NetworkModel {
  const names = new Map(rows.map((r) => [r.id as string, text(r.name)]));
  const links = new Map<string, NetworkModel['links'][number]>();
  for (const row of rows) {
    for (const other of linked(row)) {
      if (!names.has(other) || other === row.id) continue;
      const [source, target] = [row.id, other].sort();
      links.set(`${source}|${target}`, { source, target, value: 1 });
    }
  }
  const used = new Set(Array.from(links.values()).flatMap((l) => [l.source, l.target]));
  return {
    kind: 'network',
    nodes: Array.from(used, (id) => ({ id, label: names.get(id)! })),
    links: Array.from(links.values()),
  };
}

/** Links that carry a count, between ids that need naming. */
function counted(pairs: [string, string][], name: (id: string) => string): NetworkModel {
  const links = new Map<string, NetworkModel['links'][number]>();
  for (const pair of pairs) {
    const [source, target] = [...pair].sort();
    if (source === target) continue;
    const link = links.get(`${source}|${target}`) ?? { source, target, value: 0 };
    link.value += 1;
    links.set(`${source}|${target}`, link);
  }
  const used = new Set(Array.from(links.values()).flatMap((l) => [l.source, l.target]));
  return {
    kind: 'network',
    nodes: Array.from(used, (id) => ({ id, label: name(id) })),
    links: Array.from(links.values()),
  };
}

const span = (start: number | null, end: number | null) =>
  start === null ? undefined : end === null ? `From ${formatYear(start)}` : start === end
    ? formatYear(start)
    : `${formatYear(start)} to ${formatYear(end)}`;

/** Points on the map, for records with a name and one location. */
function points(noun: string, at: (row: Row) => unknown, detail?: (row: Row) => string | undefined): Build<View<MapModel>> {
  return (rows) => {
    const placed = rows.flatMap((row) => {
      const position = lngLat(at(row));
      if (!position) return [];
      return [{ lng: position[0], lat: position[1], label: text(row.name), detail: detail?.(row) }];
    });
    return {
      model: { kind: 'map', points: placed, lines: [], areas: [] },
      unit: noun,
      caption: `${share(placed.length, rows.length, noun)}${
        placed.length < rows.length ? '. The rest have no recorded location' : ''
      }.`,
    };
  };
}

/** Outlines, for map features that have one. */
function borders(rows: Row[], detail?: (row: Row) => string): MapModel['areas'] {
  return rows.flatMap((f) => {
    const rings: [number, number][][] = f.geometry?.type === 'Polygon' ? f.geometry.coordinates : [];
    if (!rings.length) return [];
    const { start, end } = f.properties.timePeriod;
    return [{
      rings,
      label: text(f.properties.name),
      detail: [span(year(start), year(end)), detail?.(f)].filter(Boolean).join('. ') || undefined,
    }];
  });
}

function timeline(
  noun: string,
  when: (row: Row) => { start: unknown; end?: unknown },
  label: (row: Row) => string = (row) => text(row.name),
  detail?: (row: Row) => string | undefined,
): Build<View<TimelineModel>> {
  return (rows) => {
    const dated = rows.flatMap((row): TimelineRow[] => {
      const { start, end } = when(row);
      const from = year(start);
      if (from === null) return [];
      return [{
        id: row.id,
        label: label(row),
        detail: detail?.(row),
        start: from,
        end: end === undefined ? from : year(end),
      }];
    });
    dated.sort((a, b) => a.start - b.start || (a.end ?? Infinity) - (b.end ?? Infinity));
    const open = dated.filter((r) => r.end === null).length;
    return {
      model: { kind: 'timeline', rows: dated },
      unit: noun,
      caption: [
        `${share(dated.length, rows.length, noun)}, earliest first.`,
        dated.length < rows.length && 'The rest have no recorded date.',
        open > 0 && 'A bar that fades out has no recorded end.',
      ].filter(Boolean).join(' '),
    };
  };
}

// ---------------------------------------------------------------------------
// Datasets with a shape of their own
// ---------------------------------------------------------------------------

const familyTree = (kind: TreeModel['kind']): Build<View<TreeModel>> => (rows) => {
  const build = (family: Row): TreeNode => {
    const children = [
      ...(family.children as Row[]).map(build),
      ...(family.languages as Row[]).map((l) => ({
        id: `language:${l.id}`,
        label: text(l.name),
        detail: text(l.nativeName) || undefined,
        size: 1,
        children: [],
      })),
    ].filter((child) => child.size > 0).sort(bySize);
    return {
      id: `family:${family.id}`,
      label: text(family.name),
      // Glottolog's macro-areas, semicolon-separated.
      detail: text(family.region).replace(/;/g, ', ') || undefined,
      children,
      size: sum(children),
    };
  };
  const roots = rows.map(build).filter((f) => f.size > 0).sort(bySize);
  return {
    model: { kind, roots },
    unit: 'languages',
    caption: `${n(sum(roots))} languages in ${n(roots.length)} top-level groups${
      roots.length < rows.length ? `; ${n(rows.length - roots.length)} groups with no language are left out` : ''
    }. Languages with no recorded family are not shown. Glottolog's own headings for what has no family, such as sign languages, are included.`,
  };
};

const directedEtymology = (rows: Row[]) => rows.filter((r) => r.relationType !== 'cognate' && r.relationType !== 'calque');

function pantheons(rows: Row[]) {
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const pairs = new Map<string, [Row, Row]>();
  for (const row of rows) {
    for (const id of (row.equivalentDeityIds ?? []) as string[]) {
      const other = byId.get(id);
      if (other && other !== row) pairs.set([row.id, id].sort().join('|'), [row, other]);
    }
  }
  return Array.from(pairs.values());
}

/** Consonant inventories in the size classes used by the World Atlas of Language Structures. */
const CONSONANT_BANDS: [string, number][] = [
  ['14 or fewer', 14],
  ['15 to 18', 18],
  ['19 to 25', 25],
  ['26 to 33', 33],
  ['34 or more', Infinity],
];
const VOWEL_BANDS: [string, number][] = [
  ['3 or fewer', 3],
  ['4', 4],
  ['5', 5],
  ['6', 6],
  ['7 to 9', 9],
  ['10 to 13', 13],
  ['14 or more', Infinity],
];
const band = (bands: [string, number][], count: number) => bands.findIndex(([, max]) => count <= max);

function heatmap(
  pairs: [string, string][],
  rows: string[],
  columns: string[],
  rowTitle: string,
  columnTitle: string,
): HeatmapModel {
  const cells = rows.map(() => columns.map(() => 0));
  for (const [row, column] of pairs) cells[rows.indexOf(row)][columns.indexOf(column)] += 1;
  return { kind: 'heatmap', rowTitle, columnTitle, rows, columns, cells };
}

const mostCommonFirst = (values: string[]) =>
  Array.from(countBy(values, (v) => v)).sort((a, b) => b[1] - a[1]).map(([value]) => value);

// Lineage records that say one thing descends from another; the rest record influence.
const DESCENT = new Set(['split-from', 'evolved-into', 'gave-rise-to', 'descended-from']);

// ---------------------------------------------------------------------------
// The views
// ---------------------------------------------------------------------------

export const VIEWS: Record<string, Partial<Record<ChartType, Build>>> = {
  'language-families': { tree: familyTree('tree'), treemap: familyTree('treemap') },

  languages: {
    map: points('languages', (r) => r.coordinates, (r) => text(r.status) || undefined),
  },

  'etymology-relations': {
    sankey: (rows, name) => {
      const directed = directedEtymology(rows);
      return {
        model: flow(
          directed.map((r) => [name(r.sourceLanguage), name(r.targetLanguage)]),
          ['Came from', 'Came into'],
          20,
        ),
        unit: 'words',
        caption: `${n(directed.length)} words traced from one language into another, by inheritance or borrowing. ${n(rows.length - directed.length)} cognate and calque pairs are left out because they have no sure direction.`,
      };
    },
    network: (rows, name) => ({
      model: counted(rows.map((r) => [r.sourceLanguage, r.targetLanguage]), name),
      unit: 'related words',
      caption: `Languages joined by ${n(rows.length)} word relations: inheritance, borrowing, calque and cognates. Thicker lines carry more words.`,
    }),
  },

  'phonological-inventories': {
    heatmap: (rows) => ({
      model: heatmap(
        rows.map((r) => [
          CONSONANT_BANDS[band(CONSONANT_BANDS, r.consonants.length)][0],
          VOWEL_BANDS[band(VOWEL_BANDS, r.vowels.length)][0],
        ]),
        CONSONANT_BANDS.map(([label]) => label),
        VOWEL_BANDS.map(([label]) => label),
        'Consonants',
        'Vowels',
      ),
      unit: 'languages',
      caption: `How many of ${n(rows.length)} sound inventories have each combination of consonant and vowel counts. Long and nasal vowels count separately where the source lists them.`,
    }),
  },

  'grammar-features': {
    heatmap: (rows) => {
      const known = rows.filter((r) => text(r.wordOrder) && text(r.morphologicalType));
      const pairs = known.map((r): [string, string] => [r.wordOrder, r.morphologicalType]);
      return {
        model: heatmap(
          pairs,
          mostCommonFirst(pairs.map(([order]) => order)),
          mostCommonFirst(pairs.map(([, type]) => type)),
          'Word order',
          'Word structure',
        ),
        unit: 'languages',
        caption: `Basic word order against how words are built, for ${share(known.length, rows.length, 'languages')}. S is the subject, O the object, V the verb.`,
      };
    },
  },

  'writing-systems': {
    tree: (rows) => {
      const roots = nest(
        rows.map((r) => ({
          id: r.id,
          parentId: text(r.parentSystemId),
          label: text(r.name),
          detail: [text(r.type), span(year(r.originDate), null)].filter(Boolean).join(', ') || undefined,
        })),
      );
      const alone = roots.filter((r) => r.children.length === 0).length;
      return {
        model: { kind: 'tree', roots },
        unit: 'scripts',
        caption: `${n(rows.length)} writing systems, each under the script it grew out of. ${n(alone)} have no recorded parent or descendant.`,
      };
    },
  },

  'language-contacts': {
    sankey: (rows, name) => ({
      model: flow(
        rows.map((r) => [name(r.sourceLanguageId), nameFromId(r.contactType), name(r.targetLanguageId)]),
        ['Donor', 'Kind of contact', 'Recipient'],
        18,
      ),
      unit: 'contacts',
      caption: `${n(rows.length)} recorded contacts, from the donor language through the kind of contact to the language it changed.`,
    }),
    chord: (rows, name) => {
      const pairs = rows.map((r): [string, string] => [name(r.sourceLanguageId), name(r.targetLanguageId)]);
      const counts = countBy(pairs.flat(), (l) => l);
      const shown = pairs.filter((pair) => pair.every((l) => counts.get(l)! >= 2));
      return {
        model: chord(shown),
        unit: 'contacts',
        caption: `${share(shown.length, rows.length, 'contacts')}: those between languages with at least two each.`,
      };
    },
    network: (rows, name) => ({
      model: counted(rows.map((r) => [r.sourceLanguageId, r.targetLanguageId]), name),
      unit: 'contacts',
      caption: `Languages joined by ${n(rows.length)} recorded contacts.`,
    }),
  },

  'sound-changes': {
    network: (rows) => {
      const model = among(rows, (r) => r.relatedChanges ?? []);
      return {
        model,
        unit: 'links',
        caption: `${share(model.nodes.length, rows.length, 'sound changes')}, joined where the record calls them related.`,
      };
    },
  },

  'art-traditions': {
    map: points('art traditions', (r) => r.originCoordinates, (r) => span(year(r.originDate), year(r.endDate))),
    timeline: timeline('art traditions', (r) => ({ start: r.originDate, end: r.endDate })),
  },
  'literary-traditions': {
    timeline: timeline('literary traditions', (r) => ({ start: r.originDate, end: r.endDate })),
  },
  'literary-works': {
    timeline: timeline('works', (r) => ({ start: r.dateComposed }), (r) => text(r.title), (r) => text(r.author) || undefined),
  },
  'music-traditions': {
    map: points('music traditions', (r) => r.coordinates, (r) => span(year(r.timeOrigin), year(r.timeEnd))),
    network: (rows) => {
      const model = among(rows, (r) => r.relatedTraditions ?? []);
      return {
        model,
        unit: 'links',
        caption: `${share(model.nodes.length, rows.length, 'music traditions')}, joined where the record calls them related.`,
      };
    },
  },
  'musical-instruments': {
    map: points('instruments', (r) => r.coordinates, (r) => span(year(r.timeOrigin), null)),
  },
  'dance-traditions': { map: points('dance traditions', (r) => r.coordinates, (r) => text(r.danceType) || undefined) },
  'material-culture': {
    map: (rows) => {
      const lines = rows.flatMap((row) => {
        const origin = lngLat(row.originCoordinates);
        return ((row.spreadData ?? []) as Row[]).flatMap((step) => {
          const to = lngLat(step.coordinates);
          return origin && to
            ? [{
                coordinates: [origin, to],
                label: text(row.name),
                detail: `Reached ${text(step.associatedCivilization) || 'here'}${
                  year(step.date) === null ? '' : ` by ${formatYear(year(step.date)!)}`
                }`,
              }]
            : [];
        });
      });
      const view = points('kinds of object', (r) => r.originCoordinates, (r) => span(year(r.originDate), null))(rows, String);
      return {
        ...view,
        model: { ...view.model, lines },
        caption: `Where ${share(view.model.points.length, rows.length, 'kinds of object')} began. Lines join an origin to each place it is recorded as reaching; they are not routes.`,
      };
    },
  },
  'cultural-lineages': {
    tree: (rows) => {
      const names = new Map<string, string>();
      const parents = new Map<string, Row>();
      const descent = rows.filter((r) => DESCENT.has(r.relationshipType));
      for (const r of descent) {
        names.set(r.sourceId, text(r.sourceName));
        names.set(r.targetId, text(r.targetName));
        if (!parents.has(r.targetId)) parents.set(r.targetId, r);
      }
      const left = descent.length - parents.size;
      return {
        model: {
          kind: 'tree',
          roots: nest(
            Array.from(names, ([id, label]) => {
              const from = parents.get(id);
              return {
                id,
                label,
                parentId: from?.sourceId ?? '',
                detail: from && `${sentence(from.relationshipType)}, ${span(year(from.timeStart), year(from.timeEnd))}`,
              };
            }),
          ),
        },
        unit: 'lineages',
        caption: `${n(names.size)} languages and cultures under what they descend from. ${n(rows.length - descent.length)} records of influence are in the network view${
          left > 0 ? `, along with ${n(left)} second lines of descent` : ''
        }.`,
      };
    },
    network: (rows) => {
      const names = new Map(rows.flatMap((r) => [[r.sourceId, text(r.sourceName)], [r.targetId, text(r.targetName)]] as [string, string][]));
      return {
        model: {
          kind: 'network',
          nodes: Array.from(names, ([id, label]) => ({ id, label })),
          links: rows.map((r) => ({
            source: r.sourceId,
            target: r.targetId,
            value: 1,
            label: sentence(r.relationshipType),
          })),
        },
        unit: 'links',
        caption: `${n(names.size)} languages and cultures joined by ${n(rows.length)} records of descent or influence.`,
      };
    },
  },

  religions: {
    map: points('religions', (r) => r.coordinates, (r) => span(year(r.timeOrigin), year(r.timeEnd))),
    timeline: timeline('religions', (r) => ({ start: r.timeOrigin, end: r.timeEnd })),
  },
  deities: {
    chord: (rows) => {
      const known = pantheons(rows).filter((pair) => pair.every((d) => text(d.mythology)));
      const without = rows.filter((r) => !text(r.mythology)).length;
      return {
        model: chord(known.map(([a, b]) => [nameFromId(a.mythology), nameFromId(b.mythology)])),
        unit: 'pairs of deities',
        caption: `How often deities of one pantheon are matched with another's, over ${n(known.length)} pairs. ${n(without)} of ${n(rows.length)} deities have no recorded pantheon and are left out.`,
      };
    },
    network: (rows) => {
      const model = among(rows, (r) => r.equivalentDeityIds ?? []);
      return {
        model,
        unit: 'links',
        caption: `${share(model.nodes.length, rows.length, 'deities')}, joined where one is recorded as the counterpart of another.`,
      };
    },
  },
  'myth-motifs': {
    network: (rows) => {
      const pairs = rows.flatMap((r) =>
        ((r.associatedDeityIds ?? []) as string[]).map((id) => ({ a: r.id, aLabel: text(r.name), b: id, bLabel: nameFromId(id) })),
      );
      return {
        model: twoSided(pairs, 'Motif', 'Deity'),
        unit: 'links',
        caption: `${share(new Set(pairs.map((p) => p.a)).size, rows.length, 'motifs')} and the deities whose stories use them.`,
      };
    },
  },

  civilizations: {
    timeline: timeline(
      'civilizations',
      (f) => ({ start: f.properties.timePeriod.start, end: f.properties.timePeriod.end }),
      (f) => text(f.properties.name),
    ),
    map: (rows) => {
      const areas = borders(rows);
      return {
        model: { kind: 'map', points: [], lines: [], areas },
        unit: 'civilizations',
        caption: `Rough extents of ${share(areas.length, rows.length, 'civilizations')}, from every period at once, so many overlap. These are sketches, not surveyed borders.`,
      };
    },
  },
  'empires-timeline': {
    timeline: (rows) => {
      const empires = new Map<string, Row[]>();
      for (const row of rows) empires.set(row.empireId, [...(empires.get(row.empireId) ?? []), row]);
      const dated = Array.from(empires, ([id, events]): TimelineRow => {
        const years = events.map((e) => Number(e.year));
        return {
          id,
          label: text(events[0].empireName),
          start: Math.min(...years),
          end: Math.max(...years),
          events: events
            .map((e) => ({ year: Number(e.year), label: text(e.description) || nameFromId(text(e.eventType)) }))
            .sort((a, b) => a.year - b.year),
        };
      }).sort((a, b) => a.start - b.start);
      return {
        model: { kind: 'timeline', rows: dated },
        unit: 'empires',
        caption: `${n(rows.length)} events in ${n(dated.length)} empires. Each bar runs from the first recorded event to the last, which may not be the empire's whole life.`,
      };
    },
  },
  'empire-phases': {
    timeline: timeline(
      'phases',
      (f) => ({ start: f.properties.timePeriod.start, end: f.properties.timePeriod.end }),
      (f) => text(f.properties.name),
      (f) => text(f.properties.keyEvent) || undefined,
    ),
    map: (rows) => {
      const areas = borders(rows, (f) => text(f.properties.keyEvent));
      return {
        model: { kind: 'map', points: [], lines: [], areas },
        unit: 'phases',
        caption: `Rough extents of ${share(areas.length, rows.length, 'phases')} in the lives of ${n(new Set(rows.map((f) => f.properties.empireId)).size)} empires, all at once, so they overlap. These are sketches, not surveyed borders.`,
      };
    },
  },
  'archaeological-cultures': {
    timeline: timeline('cultures', (r) => ({ start: r.timePeriodStart, end: r.timePeriodEnd }), undefined, (r) => text(r.region) || undefined),
    map: points('cultures', (r) => r.coordinates, (r) => span(year(r.timePeriodStart), year(r.timePeriodEnd))),
  },
  battles: {
    map: points('battles', (r) => r.coordinates, (r) => span(year(r.date), year(r.date))),
    timeline: timeline('battles', (r) => ({ start: r.date }), undefined, (r) => text(r.warName) || undefined),
  },
  'migration-routes': {
    map: (rows) => {
      const lines = rows
        .filter((r) => (r.waypoints?.coordinates?.length ?? 0) > 1)
        .map((r) => ({
          coordinates: r.waypoints.coordinates as [number, number][],
          label: text(r.name),
          detail: span(year(r.startDate), year(r.endDate)),
        }));
      return {
        model: { kind: 'map', points: [], lines, areas: [] },
        unit: 'routes',
        caption: `${share(lines.length, rows.length, 'routes')}, each drawn through a handful of approximate waypoints.`,
      };
    },
  },
  'urheimat-hypotheses': {
    map: (rows) => {
      const view = points('proposed homelands', (r) => r.proposedCoordinates)(
        rows.map((r) => ({ ...r, name: r.hypothesisName })),
        String,
      );
      return { ...view, caption: `${n(view.model.points.length)} proposed homelands of language families. Rival proposals for one family each have a point.` };
    },
  },
  settlements: {
    map: points('settlements', (r) => ({ lat: r.latitude, lng: r.longitude }), (r) => [nameFromId(text(r.type)), text(r.modernName) && `now ${text(r.modernName)}`].filter(Boolean).join(', ')),
    treemap: (rows) => ({
      model: {
        kind: 'treemap',
        roots: group(rows.map((r) => ({ id: r.id, label: text(r.name), path: [text(r.region) || 'No region recorded', nameFromId(text(r.type))] }))),
      },
      unit: 'settlements',
      caption: `${n(rows.length)} settlements by region, then by what kind of place they were. The sizes show what the corpus holds, not how many there were.`,
    }),
  },

  'trade-goods': {
    sankey: (rows) => {
      const paths = rows.flatMap((r) => ((r.tradeRoutes ?? []) as string[]).map((route) => [nameFromId(text(r.category)), nameFromId(route)]));
      return {
        model: flow(paths, ['Kind of goods', 'Route'], 20),
        unit: 'goods',
        caption: `${n(rows.length)} goods by the routes that carried them. A good counts once on each of its routes, ${n(paths.length)} times in all. Widths count kinds of goods, not volume or value.`,
      };
    },
    network: (rows) => {
      const pairs = rows.flatMap((r) => ((r.tradeRoutes ?? []) as string[]).map((route) => ({ a: r.id, aLabel: text(r.name), b: route, bLabel: nameFromId(route) })));
      return {
        model: twoSided(pairs, 'Good', 'Route'),
        unit: 'links',
        caption: `${share(new Set(pairs.map((p) => p.a)).size, rows.length, 'goods')} and the routes that carried them.`,
      };
    },
  },
  'trade-routes': {
    map: (rows) => {
      const lines = rows
        .filter((r) => r.waypoints?.type === 'LineString')
        .map((r) => ({
          coordinates: r.waypoints.coordinates as [number, number][],
          label: text(r.name),
          detail: span(year(r.startDate), year(r.endDate)),
        }));
      return {
        model: { kind: 'map', points: [], lines, areas: [] },
        unit: 'routes',
        caption: `${share(lines.length, rows.length, 'trade routes')}, each drawn through a handful of approximate waypoints.`,
      };
    },
    network: (rows, name) => {
      const pairs = rows.flatMap((r) => ((r.tradedGoods ?? []) as string[]).map((good) => ({ a: r.id, aLabel: text(r.name), b: good, bLabel: name(good) })));
      return {
        model: twoSided(pairs, 'Route', 'Good'),
        unit: 'links',
        caption: `${share(new Set(pairs.map((p) => p.a)).size, rows.length, 'trade routes')} and the goods they carried.`,
      };
    },
  },

  cuisines: { map: points('cuisines', (r) => r.coordinates, (r) => text(r.region) || undefined) },
  'cuisine-items': {
    treemap: (rows) => ({
      model: {
        kind: 'treemap',
        roots: group(rows.map((r) => ({ id: r.id, label: text(r.name), path: [nameFromId(text(r.cuisineId)), text(r.foodType) || 'Other'] }))),
      },
      unit: 'dishes',
      caption: `${n(rows.length)} dishes, foods and drinks by cuisine, then by type. The sizes show what the corpus holds, not how large each cuisine is.`,
    }),
  },
  'ingredient-origins': {
    sankey: (rows) => {
      const known = rows.filter((r) => text(r.originRegion) && text(r.cuisineId));
      return {
        model: flow(known.map((r) => [text(r.originRegion), nameFromId(r.cuisineId)]), ['Came from', 'Used in'], 24),
        unit: 'ingredients',
        caption: `${share(known.length, rows.length, 'ingredients')}, from the region each came from to the cuisine that uses it. The rest have no recorded origin or cuisine.`,
      };
    },
    map: points('ingredients', (r) => r.coordinates, (r) => [text(r.originRegion), span(year(r.timeOrigin), null)].filter(Boolean).join(', ') || undefined),
  },

  haplogroups: {
    tree: (rows) => ({
      model: {
        kind: 'tree',
        roots: nest(
          rows.map((r) => ({
            id: r.id,
            parentId: text(r.parentId),
            label: text(r.name),
            detail: [text(r.geographicOrigin), span(year(r.timeOrigin), null)].filter(Boolean).join(', ') || undefined,
          })),
        ),
      },
      unit: 'haplogroups',
      caption: `${n(rows.length)} haplogroups, each under the one it branched from.`,
    }),
  },
  'architectural-styles': {
    timeline: timeline('styles', (r) => ({ start: r.originDate, end: r.endDate }), undefined, (r) => text(r.region) || undefined),
  },
};

/** The records of a response, which most endpoints wrap in an object. */
export function rowsOf(body: unknown): Row[] {
  if (!body) return [];
  if (Array.isArray(body)) return body;
  return Object.values(body).find(Array.isArray) ?? [body as Row];
}

/** One row per record of the file: a family response nests its families and languages. */
export function recordsOf(datasetId: string, rows: Row[]): Row[] {
  if (datasetId !== 'language-families') return rows;
  return rows.flatMap(({ children, languages: _languages, ...family }) => [
    family,
    ...recordsOf(datasetId, (children as Row[]) ?? []),
  ]);
}

/** Datasets that name another dataset's records by id only, and where the names are. */
export const NAMES_FROM: Record<string, string> = {
  'etymology-relations': '/api/languages',
  'language-contacts': '/api/languages',
  'trade-routes': '/api/trade-goods',
};
