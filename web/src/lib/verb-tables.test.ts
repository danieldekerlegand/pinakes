import { expect, test } from 'vitest';
import { formLabel, matchTenses, sharedStart } from './verb-tables';

test('a tense named in its own language stands beside its English name', () => {
  const [present, future, past] = matchTenses(
    { past: { '1sg': 'x' }, present: { '1sg': 'sum' }, future: { '1sg': 'ero' } },
    { presente: { '3pl': 'sono', '1sg': 'sono' }, futuro: { '1sg': 'sarò' } },
  );
  expect(present).toEqual({ key: 'present', rows: [{ form: '1sg', words: ['sum', 'sono'] }, { form: '3pl', words: [undefined, 'sono'] }] });
  expect([future.key, past.key]).toEqual(['future', 'past']);
});

test('no tense is lost when a table has both names, nor a form that serves for all', () => {
  const tenses = matchTenses({ future: 'a', futur: 'b' }, {});
  expect(tenses).toEqual([{ key: 'future', rows: [{ form: '', words: ['a', undefined] }] }, { key: 'futur', rows: [{ form: '', words: ['b', undefined] }] }]);
});

test('the shorthand of a table is put into words', () => {
  expect(['1sg', '2sg_m', '1sg>3sg', '1du', 'give_up', ''].map(formLabel)).toEqual(['I', 'You, masculine', 'I → him, her or it', 'We two', 'Give up', 'All persons']);
});

test('counts the letters two forms begin with alike, accents aside', () => {
  expect([sharedStart('sum', 'sono'), sharedStart('est', 'è'), sharedStart('sumus', 'siamo'), sharedStart('am', 'sum'), sharedStart('être', 'est'), sharedStart('sein', 'sein')]).toEqual([1, 1, 1, 0, 1, 4]);
});
