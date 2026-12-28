/** Where in the mouth, from the lips back, and how the air is let through. */
export const PLACES = ['Lips', 'Teeth', 'Gum ridge', 'Behind the ridge', 'Tongue curled back', 'Hard palate', 'Soft palate', 'Uvula', 'Throat', 'Glottis'] as const;
export const MANNERS = ['Stops', 'Affricates', 'Fricatives', 'Nasals', 'Trills and taps', 'Glides', 'L sounds', 'Clicks and implosives'] as const;
export type Place = (typeof PLACES)[number];
export type Manner = (typeof MANNERS)[number];

const row = (sounds: string) => sounds.split(' ').map((cell) => [...cell]);
/** One cell to a place, in the order of PLACES; "-" where there is no such sound. */
const CONSONANTS: [Manner, string[][]][] = [
  ['Stops', row('pb - td - ʈɖ cɟ kɡ qɢ ʡ ʔ')],
  ['Fricatives', row('ɸβfv θð szɬɮ ʃʒɕʑ ʂʐ çʝ xɣʍɧ χʁ ħʕ hɦ')],
  ['Nasals', row('mɱ - n ȵ ɳ ɲ ŋ ɴ - -')],
  ['Trills and taps', row('ʙⱱ - rɾ - ɽ - - ʀ - -')],
  ['Glides', row('ʋw - ɹ - ɻ jɥ ɰ - - -')],
  ['L sounds', row('- - lɫɺ - ɭ ʎ ʟ - - -')],
  ['Clicks and implosives', row('ʘɓ ǀ ǃǁɗ ǂ ᶑ ʄ ɠ ʛ - -')],
];
const AT = new Map(CONSONANTS.flatMap(([manner, cells]) => cells.flatMap((cell, i) => cell.filter((s) => s !== '-').map((s) => [s, { manner, place: PLACES[i] }] as const))));

/** One way of writing each sound: records differ on the shape of g, on the colon for length and on tie bars. */
export const sameSound = (sound: string) => sound.normalize('NFD').replace(/c\u0327/g, 'ç').replace(/g/g, 'ɡ').replace(/:/g, 'ː').replace(/[\u0361\u035c]/g, '');

/** The letters of a sound without what modifies them, as in tʃ for tʃʼ. */
const letters = (sound: string) => [...sameSound(sound)].filter((c) => AT.has(c));

/** Null for a sound that the chart has no place for. */
export function placeOf(sound: string): { manner: Manner; place: Place } | null {
  const parts = letters(sound).map((letter) => AT.get(letter)!);
  const [first] = parts;
  if (!first) return null;
  const last = parts[parts.length - 1];
  if (first.manner === 'Stops' && last.manner === 'Fricatives') return { manner: 'Affricates', place: last.place };
  // A nasal before a stop, and a second stop as in kp, leave the sound where its last letter is
  return last;
}

/** From the front (0) to the back (1) of the mouth, and from closed (0) to open (1). */
const VOWELS: Record<string, [number, number]> = {
  i: [0, 0], y: [0.1, 0], ɨ: [0.45, 0], ʉ: [0.55, 0], ɯ: [0.9, 0], u: [1, 0],
  ɪ: [0.12, 0.17], ʏ: [0.24, 0.17], ʊ: [0.86, 0.17],
  e: [0, 0.34], ø: [0.12, 0.34], ɘ: [0.45, 0.34], ɵ: [0.56, 0.34], ɤ: [0.88, 0.34], o: [1, 0.34],
  ə: [0.5, 0.5],
  ɛ: [0, 0.67], œ: [0.14, 0.67], ɜ: [0.45, 0.67], ɞ: [0.58, 0.67], ʌ: [0.86, 0.67], ɔ: [1, 0.67],
  æ: [0, 0.84], ɐ: [0.5, 0.84],
  a: [0, 1], ɶ: [0.16, 1], ɑ: [0.86, 1], ɒ: [1, 1],
};
/** Where the plain vowel lies. Long, nasal and other kinds lie with it, and a glide between two with the first. */
export function vowelAt(sound: string): { letter: string; at: [number, number] } | null {
  const letter = [...sameSound(sound)].find((c) => c in VOWELS);
  return letter ? { letter, at: VOWELS[letter] } : null;
}

/** What two lists of sounds have in common, and what only one has. */
export function shareSounds(a: string[], b: string[]) {
  const inA = new Set(a.map(sameSound));
  const inB = new Set(b.map(sameSound));
  const once = (sounds: string[]) => [...new Map(sounds.map((s) => [sameSound(s), s])).values()];
  return {
    both: once(a).filter((s) => inB.has(sameSound(s))),
    onlyA: once(a).filter((s) => !inB.has(sameSound(s))),
    onlyB: once(b).filter((s) => !inA.has(sameSound(s))),
  };
}

/** Where a reader of English has heard a sound, its letters in capitals. */
const HEARD: Record<string, string> = {
  p: 'as in sPin', b: 'as in Bed', t: 'as in sTop', d: 'as in Dog', k: 'as in sKy', ɡ: 'as in Go', ʔ: 'the catch in “uh-oh”', m: 'as in Man', n: 'as in Net', ŋ: 'as in siNG', ɲ: 'as ñ in Spanish “seÑor”',
  f: 'as in Fan', v: 'as in Van', θ: 'as in THin', ð: 'as in THis', s: 'as in Sun', z: 'as in Zoo', ʃ: 'as in SHip', ʒ: 'as in meaSure', h: 'as in Hat', x: 'as in Scottish “loCH”', ç: 'as at the start of “Huge”',
  ɕ: 'like SH in “SHe”, with the tongue flatter', ʑ: 'like the middle of “viSIOn”, with the tongue flatter', ɸ: 'like F, blown between the lips', β: 'like V, between the lips', ɣ: 'like G, let through softly', ʁ: 'the R of French “RouGe”', r: 'a rolled R, as in Spanish “peRRo”', ɾ: 'as the TT in American “buTTer”', ɹ: 'as in Red',
  l: 'as in Let', ʎ: 'as GLI in Italian “fiGLIo”', j: 'as in Yes', w: 'as in Wet', ɰ: 'like W, with the lips spread', tʃ: 'as in CHin', dʒ: 'as in Jam', ts: 'as in caTS', dz: 'as in beDS', tɕ: 'like CH in “CHeap”', dʑ: 'like J in “Jeep”', ɴ: 'like NG, further back',
  i: 'as in sEE', ɪ: 'as in sIt', e: 'as in French “cafÉ”', ɛ: 'as in bEd', æ: 'as in cAt', a: 'as in Spanish “cAsa”', ɑ: 'as in fAther', ɒ: 'as in British “hOt”', ɔ: 'as in lAW', o: 'as in Spanish “nO”', ʊ: 'as in pUt', u: 'as in tOO', ɯ: 'like OO, with the lips spread', ʌ: 'as in cUp', ə: 'as in About', ɜ: 'as in bIRd', y: 'as in French “tU”', ø: 'as in French “pEU”', œ: 'as in French “pEUr”',
};
export function heardIn(sound: string): string | null {
  const plain = sameSound(sound);
  const said = HEARD[plain] ?? HEARD[plain.replace(/[ː]/g, '')];
  return said ? said + (plain.includes('ː') && !HEARD[plain] ? ', held longer' : '') : null;
}
