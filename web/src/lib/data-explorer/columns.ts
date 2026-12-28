/**
 * What the table of each dataset shows: which fields, under which headings, in words. An id, a place's
 * coordinates and a shape are never a column; an id that stands for another record is shown as its name.
 */
import { familyLabel } from '@/lib/visualization/family-outline';
import { parseYear } from '../visualization/adapters/project-helpers';
import { languageName } from '../language-name';
import { SAID, kinTerm } from '../plain-values';
import { formatYear } from './format-year';
import { nameFromId, year, type Row } from './views';

/** Names of the records an id can stand for, by the endpoint that has them. */
export type Names = (endpoint: string, id: string) => string | undefined;

export type Column = {
  heading: string;
  cell: (row: Row, names: Names) => string;
  /** What to put the rows in order by, if not the words of the cell. */
  order?: (row: Row) => number | null;
  /** Numbers and years line up on the right. */
  number?: boolean;
};

export type Table = {
  /** The first column: what the record is called. */
  name: Column;
  columns: Column[];
  /** The page of a row's record, as `[domain, id]`. */
  record?: (row: Row) => [string, string] | null;
  /** Endpoints that say what the ids in the cells stand for. */
  names?: string[];
  /** Its rows are an adapter's facets, not records. */
  facets?: boolean;
};

const LANGUAGES = '/api/languages';
const FAMILIES = '/api/language-families';
const GOODS = '/api/trade-goods';
const LITERATURE = '/api/literary-traditions';

const text = (value: unknown): string => {
  if (value === null || value === undefined || value === 'null' || value === 'none') return '';
  if (typeof value === 'string' && /^(-|unknown( burial practices)?)$/i.test(value.trim())) return '';
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(', ');
  return String(value).trim();
};
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** "split-from" → "Split from"; "gamelan-gong, bonang" → "Gamelan gong, bonang"; "Indo-European" stays */
export const inWords = (value: unknown) => capital(text([value].flat().map((each) => SAID[each as string] ?? each)).replace(/(\p{L})(?:_(?=\p{L})|-(?=\p{Ll}))/gu, '$1 '));

/** A language by its code or its short name, as "eng" or "ancient-greek" */
export function languageOf(id: unknown, names: Names): string {
  const code = text(id);
  if (!code) return '';
  const name = languageName(code, names(LANGUAGES, code));
  return name === code && /^[a-z]/.test(code) ? nameFromId(code) : name;
}

/** "indo_european__romance" → "Romance" */
const familyOf = (id: unknown, names: Names) => familyLabel(names(FAMILIES, text(id)) ?? nameFromId(text(id).split('__').pop()!));

const PRESENT = /^(present|now|current|modern)$/i;
/** The two years of "-500 to -100", "200BCE-500CE", "500BCE-present" or "1066-1400" */
export function yearsOf(value: unknown): [number | null, number | null | 'today'] {
  const parts = /^(-?\d+\s*(?:BCE|CE)?)\s*(?:to|-|–)\s*(.+)$/i.exec(text(value));
  if (!parts) return [year(value), null];
  const end = PRESENT.test(parts[2]) ? 'today' : year(parts[2]);
  const start = parseYear(parts[1]);
  // "500-300 BCE" says the era once, for both
  return [start !== null && start > 0 && typeof end === 'number' && end < 0 ? -start : start || null, end];
}

/** "3100 BCE to 30 BCE", "from 200 BCE", "until 476 CE" */
export function span(start: number | null, end: number | null | 'today'): string {
  const until = end === 'today' ? 'today' : end === null ? '' : formatYear(end);
  if (start === null) return until && `until ${until}`;
  if (!until) return `from ${formatYear(start)}`;
  return start === end ? formatYear(start) : `${formatYear(start)} to ${until}`;
}

type Read = (row: Row) => unknown;
const plain = (heading: string, read: Read): Column => ({ heading, cell: (row) => text(read(row)) });
const words = (heading: string, read: Read): Column => ({ heading, cell: (row) => inWords(read(row)) });
const count = (heading: string, read: Read): Column => ({
  heading,
  number: true,
  cell: (row) => (Number(read(row)) ? Number(read(row)).toLocaleString('en') : ''),
  order: (row) => Number(read(row)) || null,
});
const at = (heading: string, read: Read): Column => ({
  heading,
  number: true,
  cell: (row) => { const found = year(read(row)); return found === null ? '' : formatYear(found); },
  order: (row) => year(read(row)),
});
const when = (start: Read, end: Read = () => null): Column => ({
  heading: 'When',
  cell: (row) => span(year(start(row)), year(end(row))),
  order: (row) => year(start(row)) ?? year(end(row)),
});
const during = (read: Read): Column => ({ heading: 'When', cell: (row) => span(...yearsOf(read(row))), order: (row) => yearsOf(read(row))[0] });
const languages = (read: Read, heading = 'Languages'): Column => ({
  heading,
  cell: (row, names) => [read(row) ?? []].flat().map((id) => languageOf(id, names)).filter(Boolean).join(', '),
});
const named = (heading: string, endpoint: string, read: Read): Column => ({
  heading,
  cell: (row, names) => [read(row) ?? []].flat().map((id) => names(endpoint, text(id)) ?? nameFromId(text(id))).filter(Boolean).join(', '),
});
const size = (value: unknown) => (Array.isArray(value) ? value.length : null);

const name = plain('Name', (r) => r.name);
const region = plain('Region', (r) => r.region);
const about = plain('About', (r) => r.description);
const lasted = when((r) => r.timeOrigin, (r) => r.timeEnd);
const dated = when((r) => r.originDate, (r) => r.endDate);
const inOwnScript = plain('In its own script', (r) => (r.nativeName === r.name ? null : r.nativeName));
const of = (domain: string, id: Read = (r) => r.id): Table['record'] => (row) => (text(id(row)) ? [domain, text(id(row))] : null);

const ORDERS: Record<string, string> = { S: 'subject', V: 'verb', O: 'object' };
/** "SVO" → "Subject, verb, object"; "SOV/V2" says two things, and so do we. */
const wordOrder = (value: unknown) =>
  capital(text(value).split('/').map((part) =>
    /^[SVO]{3}$/.test(part) ? part.split('').map((letter) => ORDERS[letter]).join(', ') : part === 'V2' ? 'verb second in main clauses' : part === 'free' ? 'free' : part,
  ).join('; '));
const DIRECTIONS: Record<string, string> = { LTR: 'Left to right', RTL: 'Right to left', TTB: 'Top to bottom' };
export const CONTACTS: Record<string, string> = {
  superstrate: 'From the language of those who ruled', substrate: 'From the language spoken there before', adstrate: 'From a neighbor',
};
const ORIGINS: Record<string, string> = {
  cognate: 'Same ancestor', etymology: 'Origin', derived_from: 'Inherited or built from', borrowed_from: 'Borrowed from', calque: 'Translated piece by piece',
};
const VERBS: Record<string, string> = {
  'split-from': 'gave rise to', 'evolved-into': 'became', influenced: 'influenced', 'gave-rise-to': 'gave rise to',
  'associated-with': 'is linked with', 'possibly-associated': 'may be linked with', 'preceded-by': 'came before',
};
const forms = (table: unknown) =>
  Object.entries((table ?? {}) as Row).filter(([, v]) => v && typeof v === 'object').slice(0, 1)
    .map(([, people]) => Array.from(new Set(Object.values(people as Row).map(text).filter(Boolean))).join(', ')).join('');

export const TABLES: Record<string, Table> = {
  'language-families': {
    name, record: of('language-family'), names: [FAMILIES],
    columns: [
      { heading: 'Part of', cell: (r, names) => (r.parentId ? familyOf(r.parentId, names) : '') },
      plain('Region', (r) => text(r.region).split(';').join(', ')),
      count('Languages', (r) => r.languageCount), about,
    ],
  },
  languages: {
    name, record: of('language'), names: [FAMILIES],
    columns: [
      inOwnScript,
      { heading: 'Family', cell: (r, names) => (r.familyId ? familyOf(r.familyId, names) : '') },
      region, count('Speakers', (r) => r.totalSpeakers),
      words('State', (r) => r.status || r.endangermentStatus), plain('Writing', (r) => r.writingSystem), lasted,
    ],
  },
  'etymology-relations': {
    name: plain('Word', (r) => r.targetWord), names: [LANGUAGES],
    columns: [
      languages((r) => r.targetLanguage, 'Language'),
      plain('How it got there', (r) => ORIGINS[r.relationType] ?? inWords(r.relationType)),
      plain('Older or related word', (r) => r.sourceWord), languages((r) => r.sourceLanguage, 'Its language'),
    ],
  },
  'phonological-inventories': {
    name: languages((r) => r.languageId, 'Language'), record: of('language', (r) => r.languageId), names: [LANGUAGES],
    columns: [
      count('Consonants', (r) => size(r.consonants)), count('Vowels', (r) => size(r.vowels)), count('Tones', (r) => size(r.tones)),
      plain('Which consonants', (r) => text(r.consonants).replace(/, /g, ' ')), plain('Which vowels', (r) => text(r.vowels).replace(/, /g, ' ')),
      words('Stress', (r) => r.stressSystem),
    ],
  },
  'grammar-features': {
    name: languages((r) => r.languageId, 'Language'), record: of('language', (r) => r.languageId), names: [LANGUAGES],
    columns: [
      plain('Word order', (r) => wordOrder(r.wordOrder)), words('How words are built', (r) => r.morphologicalType),
      words('Genders', (r) => r.genderSystem), words('Numbers', (r) => r.numberSystem), words('Cases', (r) => r.caseSystem),
    ],
  },
  'writing-systems': {
    name, record: of('writing-system'), names: ['/api/writing-systems'],
    columns: [
      words('Kind', (r) => r.type), plain('Written', (r) => DIRECTIONS[r.direction] ?? inWords(r.direction)),
      named('Came from', '/api/writing-systems', (r) => r.parentSystemId || []), at('First used', (r) => r.originDate),
      plain('Where', (r) => r.originRegion), count('Characters', (r) => r.characterCount), plain('A few of them', (r) => r.sampleCharacters),
    ],
  },
  'verb-paradigms': {
    name: languages((r) => r.languageId, 'Language'), record: of('language', (r) => r.languageId), names: [LANGUAGES],
    columns: [
      plain('Verb', (r) => r.infinitiveForm), plain('Means', (r) => r.verbConcept), plain('Its first forms', (r) => forms(r.conjugationTable)),
      plain('Regular', (r) => (r.irregular ? 'No' : 'Yes')), plain('Note', (r) => r.notes),
    ],
  },
  'language-contacts': {
    name: { heading: 'Languages', cell: (r, names) => `${languageOf(r.sourceLanguageId, names)} on ${languageOf(r.targetLanguageId, names)}` }, names: [LANGUAGES],
    columns: [
      plain('What kind', (r) => CONTACTS[r.contactType] ?? inWords(r.contactType)), words('How strong', (r) => r.intensity),
      during((r) => r.timePeriod), region, plain('What passed over', (r) => r.exampleFeatures),
    ],
  },
  'sound-changes': {
    name, names: [LANGUAGES, FAMILIES],
    columns: [
      plain('Change', (r) => r.changeRule),
      { heading: 'Family', cell: (r, names) => familyOf(r.familyId, names) },
      languages((r) => r.sourceLanguageId, 'Compared with'), languages((r) => r.targetLanguageId, 'Seen in'), during((r) => r.dateRange),
      plain('Examples', (r) => [r.examples ?? []].flat().map((e: Row) => `${e.before} → ${e.after}${e.meaning ? ` “${e.meaning}”` : ''}`)),
    ],
  },
  'art-traditions': {
    name, record: of('art-tradition'), names: [LANGUAGES],
    columns: [words('Kind', (r) => r.category), plain('Period', (r) => r.stylePeriod), dated, plain('People', (r) => r.associatedCivilizations), words('Known by', (r) => r.keyFeatures), plain('Examples', (r) => r.notableExamples)],
  },
  'literary-traditions': {
    name, record: of('literary-tradition'), names: [LANGUAGES],
    columns: [region, dated, languages((r) => r.associatedLanguageIds), words('Kinds of writing', (r) => r.genreFocus), words('Themes', (r) => r.keyThemes), plain('Authors', (r) => r.notableAuthors)],
  },
  'literary-works': {
    name: plain('Title', (r) => r.title), record: of('literary-work'), names: [LANGUAGES, LITERATURE],
    columns: [plain('Author', (r) => r.author), at('Written', (r) => r.dateComposed), languages((r) => r.languageId, 'Language'), named('Tradition', LITERATURE, (r) => r.traditionId || []), words('Kind', (r) => r.genre), about],
  },
  'music-traditions': {
    name, record: of('music-tradition'), names: [LANGUAGES],
    columns: [inOwnScript, region, lasted, words('Instruments', (r) => r.instruments), words('Scales', (r) => r.scales), about],
  },
  'musical-instruments': {
    name, record: of('musical-instrument'),
    columns: [inOwnScript, words('Kind', (r) => r.instrumentFamily), plain('From', (r) => r.originRegion), at('Since', (r) => r.timeOrigin), words('Made of', (r) => r.constructionMaterials), words('Played', (r) => r.playingTechnique), about],
  },
  'dance-traditions': {
    name, record: of('dance-tradition'),
    columns: [inOwnScript, region, words('Kind', (r) => r.danceType), lasted, words('Dress', (r) => r.costumes), plain('What it is for', (r) => r.culturalSignificance), about],
  },
  'material-culture': {
    name,
    columns: [words('Kind', (r) => r.category), at('First made', (r) => r.originDate), plain('Then seen among', (r) => [r.spreadData ?? []].flat().map((s: Row) => s.associatedCivilization)), plain('Why it matters', (r) => r.significance), about],
  },
  'cultural-lineages': {
    name: plain('From', (r) => r.sourceName),
    columns: [
      plain('How they are linked', (r) => VERBS[r.relationshipType] ?? inWords(r.relationshipType)), plain('To', (r) => r.targetName),
      when((r) => r.timeStart, (r) => r.timeEnd), words('Evidence', (r) => r.evidenceTypes), about, plain('Sources', (r) => r.sources),
    ],
  },
  'kinship-systems': {
    name: languages((r) => r.languageIds, 'Spoken in'), record: of('kinship-system'), names: [LANGUAGES],
    columns: [
      plain('System', (r) => r.systemType), words('Descent', (r) => r.descentRule), words('Where a couple lives', (r) => r.residenceRule),
      plain('Peoples', (r) => r.associatedCivilizations), plain('Words for kin', (r) => Object.entries(r.terminology ?? {}).map(([kin, word]) => kinTerm(kin, String(word))).filter(Boolean).join('; ')),
    ],
  },
  religions: {
    name, record: of('religion'),
    columns: [inOwnScript, words('Kind', (r) => r.religionType), plain('From', (r) => r.originRegion), lasted, plain('Texts', (r) => r.sacredTexts), words('Practices', (r) => r.ritualPractices), about],
  },
  deities: {
    name, record: of('deity'), names: ['/api/deities'],
    columns: [inOwnScript, words('Mythology', (r) => r.mythology), words('Of', (r) => r.domain), lasted, named('Counterparts', '/api/deities', (r) => r.equivalentDeityIds), about],
  },
  'myth-motifs': {
    name, record: of('myth-motif'), names: ['/api/deities'],
    columns: [words('Kind', (r) => r.motifType), when((r) => r.timeOrigin), plain('Told in', (r) => r.regions), named('Told of', '/api/deities', (r) => r.associatedDeityIds), about, plain('Sources', (r) => r.sources)],
  },
  narratives: {
    name: plain('Title', (r) => r.title), columns: [count('Steps', (r) => size(r.steps)), about],
  },
  civilizations: {
    name, record: of('civilization', (r) => r.civilizationId ?? r.id), names: [LANGUAGES],
    columns: [inOwnScript, when((r) => r.timePeriod?.start, (r) => r.timePeriod?.end), words('Kind of state', (r) => r.politicalStructure), plain('Capital', (r) => r.capital), count('People', (r) => r.population), languages((r) => r.associatedLanguageIds), plain('Writing', (r) => r.writingSystems)],
  },
  'empires-timeline': {
    name: plain('Empire', (r) => r.empireName), record: of('civilization', (r) => r.empireId),
    columns: [at('Year', (r) => r.year), words('What happened', (r) => r.eventType), plain('Ruler', (r) => r.ruler), plain('Capital', (r) => r.capital), count('People', (r) => r.populationEstimate), about],
  },
  'empire-phases': {
    name, record: of('civilization', (r) => r.empireId),
    columns: [words('Stage', (r) => r.phase), when((r) => r.timePeriod?.start, (r) => r.timePeriod?.end), plain('Capital', (r) => r.capital), count('Square kilometers', (r) => r.territoryKm2), count('People', (r) => r.population), plain('What happened', (r) => r.keyEvent), plain('Note', (r) => r.notes)],
  },
  'archaeological-cultures': {
    name, record: of('archaeological-culture'),
    columns: [region, when((r) => r.timePeriodStart, (r) => r.timePeriodEnd), words('Lived by', (r) => r.subsistencePattern), words('Pottery', (r) => r.potteryStyle), words('Burials', (r) => r.burialPractices), words('What they left', (r) => r.materialCultureTraits)],
  },
  battles: {
    name, record: of('battle'),
    columns: [at('Year', (r) => r.date), plain('War', (r) => r.warName), plain('Who fought', (r) => [r.belligerents ?? []].flat().map((side: Row) => side.name)), plain('Outcome', (r) => r.outcome), plain('Dead and wounded', (r) => text(r.casualtiesEstimate).replace(/^~/, 'about ').replace(/\d{4,}/g, (d) => Number(d).toLocaleString('en'))), plain('Why it matters', (r) => r.significance), plain('What it did to languages', (r) => r.associatedLanguageChanges)],
  },
  'migration-routes': {
    name, record: of('migration-route'), names: [LANGUAGES],
    columns: [when((r) => r.startDate, (r) => r.endDate), plain('Who', (r) => r.peoples), languages((r) => r.associatedLanguages), about, plain('What came of it', (r) => r.consequences)],
  },
  'urheimat-hypotheses': {
    name: plain('Proposal', (r) => r.hypothesisName), record: of('urheimat-hypothesis'), names: [FAMILIES],
    columns: [{ heading: 'Family', cell: (r, names) => familyOf(r.languageFamilyId, names) }, plain('Homeland', (r) => r.proposedRegion), when((r) => r.timeRangeStart, (r) => r.timeRangeEnd), plain('Put forward by', (r) => r.keyProponents), plain('Evidence from words', (r) => r.supportingEvidence?.linguistic)],
  },
  settlements: {
    name, record: of('settlement'),
    columns: [plain('Today', (r) => r.modernName), plain('Region', (r) => r.region), words('Kind', (r) => r.type), when((r) => r.foundedYear, (r) => r.abandonedYear), count('Most people', (r) => r.peakPopulation), plain('Known for', (r) => r.notableFeatures)],
  },
  'trade-goods': {
    name, record: of('trade-good'),
    columns: [words('Kind', (r) => r.category), plain('From', (r) => r.originRegion), during((r) => r.timePeriod), named('Went by', '', (r) => r.tradeRoutes), plain('Why it mattered', (r) => r.economicSignificance)],
  },
  'trade-routes': {
    name, record: of('trade-route'), names: [GOODS],
    columns: [words('By', (r) => r.routeType), when((r) => r.startDate, (r) => r.endDate), named('Goods', GOODS, (r) => r.tradedGoods), plain('Cities', (r) => r.keyCities), plain('Held by', (r) => r.controllingPowers), plain('What it did', (r) => r.economicImpact)],
  },
  cuisines: {
    name, record: of('cuisine'), names: [LANGUAGES],
    columns: [inOwnScript, region, lasted, languages((r) => r.associatedLanguageIds), about],
  },
  'cuisine-items': {
    name, record: of('cuisine-item'), names: ['/api/cuisines'],
    columns: [named('Cuisine', '/api/cuisines', (r) => r.cuisineId), words('Kind', (r) => r.foodType), at('Since', (r) => r.timeOrigin)],
  },
  'ingredient-origins': {
    name, names: ['/api/cuisines'],
    columns: [inOwnScript, named('In', '/api/cuisines', (r) => r.cuisineId), plain('From', (r) => r.originRegion), at('Since', (r) => r.timeOrigin), about],
  },
  'cooking-techniques': {
    name, record: of('cooking-technique'), names: ['/api/cuisines'],
    columns: [named('Cuisine', '/api/cuisines', (r) => r.cuisineId), words('Kind', (r) => r.category), at('Since', (r) => r.timeOrigin), about],
  },
  haplogroups: {
    name, record: of('haplogroup'), names: ['/api/haplogroups', FAMILIES],
    columns: [
      named('Branch of', '/api/haplogroups', (r) => r.parentId || []), plain('Passed down by', (r) => (r.haplogroupType === 'Y-chromosome' ? 'Fathers' : r.haplogroupType)),
      plain('First found in', (r) => r.geographicOrigin), at('About', (r) => r.timeOrigin),
      { heading: 'Common among speakers of', cell: (r, names) => (r.associatedLanguageFamilyIds ?? []).map((id: string) => familyOf(id, names)).join(', ') },
    ],
  },
  'architectural-styles': {
    name, record: of('architectural-style'),
    columns: [region, dated, plain('People', (r) => r.associatedCivilizations), words('Known by', (r) => r.keyFeatures), plain('Examples', (r) => r.notableExamples), about],
  },
  'building-types': {
    name,
    columns: [words('Kind', (r) => r.category), plain('When', (r) => r.historicalPeriod), words('Where', (r) => r.regions), words('Parts', (r) => r.structuralFeatures), words('What it is for', (r) => r.culturalFunction), about],
  },
};

TABLES['pinakes-graph'] = {
  name, facets: true,
  columns: [words('Kind', (r) => r.entityType), plain('When', (r) => r.timePeriod), region, count('Links', (r) => r.connections)],
};

/** How the value of a filter reads, by the field it is of. */
export function valueInWords(field: string, value: string, names: Names = () => undefined): string {
  if (field === 'contactType') return CONTACTS[value] ?? inWords(value);
  if (field === 'relationshipType') return capital(VERBS[value] ?? inWords(value));
  if (field === 'familyId') return familyOf(value, names);
  if (/LanguageId$/.test(field)) return languageOf(value, names);
  if (field === 'timePeriod') return span(...yearsOf(value)) || value;
  return inWords(value);
}

/** One record told field by field: what it is called, what is on record, and its own page. */
export function detailOf(dataset: string, payload: Row, names: Names) {
  const row = fieldsOf(payload);
  // A family among its languages, or a language that is only an end of a link
  const table = TABLES[row.taxonomicLevel ? 'language-families' : dataset === 'language-families' ? 'languages' : dataset];
  if (Object.keys(row).length === 1 && row.languageId) return { title: languageOf(row.languageId, names), fields: [], page: ['language', row.languageId] as [string, string] };
  return {
    title: table.name.cell(row, names),
    fields: table.columns.map((column) => ({ label: column.heading, value: column.cell(row, names) })).filter(({ value }) => value),
    page: table.record?.(row) ?? null,
  };
}

/** A map feature keeps its fields one level down. */
export const fieldsOf = (row: Row): Row => (row.type === 'Feature' ? { id: row.id, ...row.properties } : row);
