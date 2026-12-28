/** Tense to forms by person; or to one form that serves for all. */
export type Table = Record<string, unknown>;

/** Some tables name their tenses in their own language. */
const IN_ENGLISH: Record<string, string> = {
  presente: 'present', présent: 'present', präsens: 'present',
  futuro: 'future', futur: 'future', futur_i: 'future',
  imparfait: 'imperfect', imperfetto: 'imperfect', imperfecto: 'imperfect', imperfeito: 'imperfect',
  passé_simple: 'preterite', passato_remoto: 'preterite', pretérito: 'preterite', präteritum: 'preterite',
  subjonctif: 'subjunctive', congiuntivo: 'subjunctive', subjuntivo: 'subjunctive',
  conditionnel: 'conditional', condizionale: 'conditional', condicional: 'conditional',
};
const PERSON: Record<string, string> = { 1: 'I', 2: 'You', 3: 'He, she or it' };
const PLURAL: Record<string, string> = { 1: 'We', 2: 'You all', 3: 'They' };
const DUAL: Record<string, string> = { 1: 'We two', 2: 'You two', 3: 'Those two' };
const OBJECT: Record<string, string> = { '1sg': 'me', '2sg': 'you', '3sg': 'him, her or it', '1pl': 'us', '2pl': 'you all', '3pl': 'them' };
const GENDER: Record<string, string> = { m: 'masculine', f: 'feminine', n: 'neuter' };
const ORDER = ['1sg', '2sg', '3sg', '1du', '2du', '3du', '1pl', '2pl', '3pl'];

const words = (key: string) => { const text = key.replace(/_/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1); };
export const tenseLabel = words;

/** "I" for 1sg, "I → him, her or it" for 1sg>3sg, "You, formal" for 2sg_formal. */
export function formLabel(form: string): string {
  if (form === '') return 'All persons';
  const [doer, doneTo] = form.split('>');
  const one = (part: string) => {
    const [, person, number, more] = /^([123])(sg|pl|du)(?:_(.+))?$/.exec(part) ?? [];
    if (!person) return words(part);
    const who = { sg: PERSON, pl: PLURAL, du: DUAL }[number as 'sg' | 'pl' | 'du'][person];
    return more ? `${who}, ${GENDER[more] ?? more.replace(/_/g, ' ')}` : who;
  };
  return doneTo ? `${one(doer)} → ${OBJECT[doneTo] ?? one(doneTo).toLowerCase()}` : one(doer);
}

/** How many letters two forms begin with alike, whatever their accents. */
export function sharedStart(a: string, b: string): number {
  const [one, two] = [a, b].map((form) => Array.from(form.normalize('NFC'), (letter) => letter.normalize('NFD')[0].toLowerCase()));
  let same = 0;
  while (same < one.length && one[same] === two[same]) same++;
  return Array.from(a.normalize('NFC')).slice(0, same).join('').length;
}

const rank = (form: string) => { const at = ORDER.indexOf(form.slice(0, 3)); return at < 0 ? ORDER.length : at; };

/** The tenses of either table, those in both first, with the forms of each side by side. */
export function matchTenses(first: Table, second: Table) {
  const [a, b] = [first, second].map((table) => new Map(Object.entries(table).map(([tense, forms]) => {
    const key = IN_ENGLISH[tense.toLowerCase()] ?? tense;
    // Its own name where the table has both, so that neither is lost
    return [key !== tense && key in table ? tense : key, typeof forms === 'string' ? { '': forms } : (forms ?? {}) as Record<string, string>] as const;
  })));
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => Number(b.has(y) && a.has(y)) - Number(b.has(x) && a.has(x)));
  return keys.map((key) => {
    const sides = [a.get(key) ?? {}, b.get(key) ?? {}] as Record<string, string | undefined>[];
    const forms = [...new Set(sides.flatMap((side) => Object.keys(side)))].sort((x, y) => rank(x) - rank(y));
    return { key, rows: forms.map((form) => ({ form, words: sides.map((side) => side[form]) })) };
  });
}
