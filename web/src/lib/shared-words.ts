type Share = { related: number; of: number };

/** The answer of `/api/linguistic-distance/shared/{first}/{second}`. */
export interface Shared {
  languages: [string, string];
  compared: number;
  related: { conceptId: string; meaning: string; words: [string, string]; sounds: [string | null, string | null][]; fit: number; /** How many of the last sounds are an ending, which was not compared. */ ending: number }[];
  byChance: number;
  mostByChance: number;
  shuffles: number;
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

/** What the numbers say, in a sentence, and how to read it. No more than chance gives is nothing. */
export function verdict({ related, compared, mostByChance, shuffles, basic, leastBasic }: Shared, [first, second]: string[]): { lead: string; reading: string; beyond: boolean } {
  const many = (n: number) => n.toLocaleString('en');
  if (related.length <= mostByChance) {
    return {
      beyond: false,
      lead: `${first} and ${second} share no more words than chance would give.`,
      reading: `${many(related.length)} of ${many(compared)} words fit one another, but shuffle the meanings and as many as ${many(mostByChance)} still do. If the two ever were one language, their words no longer show it.`,
    };
  }
  const lead = `About ${many(related.length)} of ${many(compared)} words of ${first} and ${second} are likely of one origin.`;
  const chance = `Shuffled ${shuffles} times, never more than ${many(mostByChance)} fitted.`;
  const lean = above(basic, leastBasic);
  return {
    beyond: true,
    lead,
    reading: `${chance} ${lean > 1.64 ? 'They share most in the basic words, which are seldom borrowed. That is the mark of a common ancestor.'
      : lean < -1.64 ? 'They share least in the basic words, which are seldom borrowed. That is the mark of neighbors who took words from one another, or both from a third.'
        : 'They share about as much in words that are easily borrowed as in basic ones, so at least a part of it was probably borrowed.'}`,
  };
}
