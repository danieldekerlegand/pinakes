import { expect, test } from 'vitest';
import { placeOf, shareSounds, vowelAt } from './ipa';

test('a sound is placed by its letters, whatever modifies them', () => {
  expect(placeOf('kʷʰ')).toEqual({ manner: 'Stops', place: 'Soft palate' });
  expect(placeOf('g')).toEqual(placeOf('ɡ'));
  expect(placeOf('t̪')).toEqual({ manner: 'Stops', place: 'Gum ridge' });
  expect(placeOf('ŋǂ')?.manner).toBe('Clicks and implosives');
  // Its cedilla is part of the letter
  expect(placeOf('ç')).toEqual({ manner: 'Fricatives', place: 'Hard palate' });
  expect(placeOf('?')).toBeNull();
});

test('a stop let go as a fricative is an affricate, with or without a tie bar', () => {
  expect(placeOf('tʃʼ')).toEqual({ manner: 'Affricates', place: 'Behind the ridge' });
  expect(placeOf('t͡s')).toEqual({ manner: 'Affricates', place: 'Gum ridge' });
});

test('long and nasal vowels lie with the plain one', () => {
  expect(vowelAt('ĩː')).toEqual(vowelAt('i'));
  expect(vowelAt('eɪ')?.letter).toBe('e');
});

test('two ways of writing one sound are one sound', () => {
  expect(shareSounds(['g', 'a:', 't͡s'], ['ɡ', 'aː', 'ts', 'p'])).toEqual({ both: ['g', 'a:', 't͡s'], onlyA: [], onlyB: ['p'] });
});
