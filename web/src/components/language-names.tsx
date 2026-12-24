import { useQuery } from '@tanstack/react-query';

interface Named {
  id: string;
  name: string;
  children?: Named[];
}

const SOURCES = {
  language: '/api/languages',
  family: '/api/language-families/tree',
} as const;

/** The standard name of an ISO 639 code: `ja` reads "Japanese". */
const codeNames = new Intl.DisplayNames('en', { type: 'language' });

/** What a record calls a language the corpus has no row for: `ancient-greek` reads "Ancient Greek". */
export function unmatchedName(ref: string): string {
  if (/^[a-z]{2,3}$/.test(ref)) return codeNames.of(ref) ?? ref;
  if (ref.length <= 3 || /\s/.test(ref)) return ref;
  return ref.replace(/[-_]+/g, ' ').replace(/(^|\s)\p{Ll}/gu, (letter) => letter.toUpperCase());
}

/** One index per response, however many labels read it. */
const indexes = new WeakMap<Named[], Map<string, string>>();

function indexOf(data: Named[]): Map<string, string> {
  let names = indexes.get(data);
  if (!names) {
    names = new Map();
    const waiting = [...data];
    for (let item = waiting.pop(); item; item = waiting.pop()) {
      names.set(item.id, item.name);
      waiting.push(...(item.children ?? []));
    }
    indexes.set(data, names);
  }
  return names;
}

/** Looks up what a language, or a language family, is called. */
export function useLanguageName(kind: keyof typeof SOURCES = 'language'): (ref: string) => string {
  const { data } = useQuery<Named[]>({ queryKey: [SOURCES[kind]] });
  return (ref) => (data && indexOf(data).get(ref)) ?? unmatchedName(ref);
}

/** The names of some languages, the first few and how many more. */
export function LanguageNames({ refs, limit = 3, kind }: { refs: string[]; limit?: number; kind?: keyof typeof SOURCES }) {
  const nameOf = useLanguageName(kind);
  const names = refs.map(nameOf);
  return (
    <span title={names.join(', ')}>
      {names.slice(0, limit).join(', ')}
      {names.length > limit && ` +${names.length - limit}`}
    </span>
  );
}

/** One language, by name, for lists that style each entry themselves. */
export function LanguageName({ id }: { id: string }) {
  return <>{useLanguageName()(id)}</>;
}
