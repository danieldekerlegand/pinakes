type Share = { related: number; of: number };

/** The answer of `/api/linguistic-distance/shared/{first}/{second}`. */
export interface Shared {
  languages: [string, string];
  /** Whether both are of one family, as far as is on record. A language alone in its family has no name for it. */
  kinship: { related: boolean | null; families: [string | null, string | null] };
  compared: number;
  /** So many more than chance gives that languages without a common past hardly reach it. */
  beyondChance: boolean;
  related: { conceptId: string; meaning: string; words: [string, string]; sounds: [string | null, string | null][]; fit: number; /** How many of the last sounds are an ending, which was not compared. */ ending: number }[];
  byChance: number;
  correspondences: { sounds: [string, string]; count: number; byChance: number; conceptIds: string[] }[];
  basic: Share;
  leastBasic: Share;
}

export const isVowel = (sound: string) => /^[aeiouyæøœɐɑɒɔəɛɜɤɨɪɯɵɶʉʊʌʏɘɞ]/.test(sound);

/** How far one share lies above another, in standard errors: above 1.64, chance gives that once in twenty. */
function above(one: Share, other: Share): number {
  const both = (one.related + other.related) / Math.max(1, one.of + other.of);
  const error = Math.sqrt(both * (1 - both) * (1 / Math.max(1, one.of) + 1 / Math.max(1, other.of)));
  return error === 0 ? 0 : (one.related / one.of - other.related / other.of) / error;
}

const many = (n: number) => Math.round(n).toLocaleString('en');

/** What the numbers say, in a sentence, and how to read them. Kinship is taken from the record and never from a count. */
export function verdict({ related, compared, beyondChance, byChance, basic, leastBasic, kinship }: Shared, [first, second]: string[]): { lead: string; reading: string } {
  const [family] = kinship.families;
  const kin = family ? `Both are ${family} languages` : 'Both are of one family';
  if (!beyondChance) {
    return {
      lead: `${first} and ${second} share hardly more words than chance would give.`,
      reading: `${many(related.length)} of ${many(compared)} fit one another, and chance alone gives about ${many(byChance)}. ${kinship.related
        ? `${kin}, but they parted too long ago for this comparison to show it.`
        : 'That is too few to tell anything from: languages with no common past come as far.'}`,
    };
  }
  const lean = above(basic, leastBasic);
  const basicWords = lean > 1.64 ? 'They share most in the basic words, which are seldom borrowed.' : lean < -1.64 ? 'They share least in the basic words, which are seldom borrowed.' : '';
  const past = kinship.related ? `${kin}, so many of these words come down from a common ancestor. Others may be borrowed.`
    : kinship.related === false ? `No common ancestor of the two is established${kinship.families[0] && kinship.families[1] ? `: one is ${kinship.families[0]}, the other ${kinship.families[1]}` : ''}. Words shared like this are mostly borrowed, from one another or from a third language.`
      : 'The atlas has no sure record of whether the two are kin, and this count alone cannot tell inherited words from borrowed ones.';
  return {
    lead: `${many(related.length)} of ${many(compared)} words of ${first} and ${second} fit one another as words of one origin do.`,
    reading: `Chance alone would give about ${many(byChance)}. ${past} ${basicWords}`.trim(),
  };
}
