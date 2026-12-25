import type { WordComparison } from '@contracts/types';

type Form = { form?: string | null; ipa?: string | null };
export const formOf = (word: WordComparison, language: string): Form | null => {
  const found = (word.translations as Record<string, Form | string | null | undefined>)[language];
  return !found ? null : typeof found === 'string' ? { form: found } : found.form ? found : null;
};

/** Sounds without spaces, length or stress, which records mark each in their own way. */
const plain = (text: string) => [...text.normalize('NFD').replace(/[\s\u0300-\u036fːˈˌ.‿]/gu, '').toLowerCase()];

function edits(a: string[], b: string[]): number {
  let row = b.map((_, i) => i + 1);
  row.unshift(0);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(a[i] !== b[j])));
    row = next;
  }
  return row[b.length];
}

/** From 0, nothing alike, to 1, the same sounds, over every two of the languages; -1 where a word is missing. */
export function likeness(word: WordComparison, languages: string[]): number {
  const forms = languages.map((id) => formOf(word, id));
  if (forms.length < 2 || forms.some((form) => !form)) return -1;
  const sounds = forms.map((form) => plain(form!.ipa || form!.form!));
  let [sum, pairs] = [0, 0];
  sounds.forEach((a, i) => sounds.slice(i + 1).forEach((b) => {
    sum += 1 - edits(a, b) / Math.max(a.length, b.length, 1);
    pairs++;
  }));
  return sum / pairs;
}

/** A cell of a CSV file: quotes in it doubled, and no text that a spreadsheet would run as a formula. */
export const csvCell = (text: string) => `"${(/^[=+@\t\r-]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
