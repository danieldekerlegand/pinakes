import type { WordComparison } from '@contracts/types';
import { expect, test } from 'vitest';
import { csvCell, likeness } from './word-likeness';

const word = (translations: Record<string, unknown>) => ({ baseWord: 'x', translations }) as unknown as WordComparison;

test('the same sounds are wholly alike however they are spelt or spaced', () => {
  expect(likeness(word({ a: { form: 'Haus', ipa: 'h a ʊ s' }, b: { form: 'house', ipa: 'haʊs' } }), ['a', 'b'])).toBe(1);
  expect(likeness(word({ a: { form: 'ab' }, b: { form: 'cd' } }), ['a', 'b'])).toBe(0);
});

test('a word missing from one language comes after every other', () => {
  expect(likeness(word({ a: { form: 'ab' }, b: { form: null } }), ['a', 'b'])).toBe(-1);
});

test('a cell keeps its quotes and is never a formula', () => {
  expect(csvCell('say "x"')).toBe('"say ""x"""');
  expect(csvCell('=1+1')).toBe('"\'=1+1"');
});
