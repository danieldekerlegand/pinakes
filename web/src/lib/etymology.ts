import { entityColor } from "./chart-color";

/** What `/api/etymology-relations` lists. The source is the older word, but for cognates, which are equals, and calques, where the corpus has some of them the wrong way round. */
export type Relation = { sourceWord: string; sourceLanguage: string; targetWord: string; targetLanguage: string; relationType: string };
export type Word = { word: string; language: string };
export type Step = Word & { relation: string | null };
export type Family = {
  word: Word;
  /** The same spelling in other languages */
  elsewhere: Word[];
  /** Each way back, oldest word first, ending in the word itself; `relation` is to the one before */
  origins: Step[][];
  /** What else came of the word's own forebears */
  sisters: { from: Word; words: Word[] }[];
  descendants: Word[];
  cognates: Word[];
  /** Words put together from the same parts, one after the other's example */
  calques: Word[];
};

/** The languages that most recorded words go back to, each with a chart colour of its own; the rest share one. */
const SOURCES = ["lat", "ang", "grc", "arb", "non", "fra", "nci"];
export const sourceColor = (language: string) => entityColor(SOURCES.indexOf(language));

const key = ({ word, language }: Word) => `${language}\t${word}`;
const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const push = <T,>(map: Map<string, T[]>, at: string, item: T) => void (map.get(at)?.push(item) ?? map.set(at, [item]));

export class Etymologies {
  private words = new Map<string, Word>();
  private parents = new Map<string, Step[]>();
  private children = new Map<string, Word[]>();
  private cognates = new Map<string, Word[]>();
  private calques = new Map<string, Word[]>();
  private bySpelling = new Map<string, Word[]>();

  constructor(relations: Relation[]) {
    const seen = new Set<string>();
    for (const { sourceWord, sourceLanguage, targetWord, targetLanguage, relationType } of relations) {
      const older = this.known({ word: sourceWord, language: sourceLanguage });
      const younger = this.known({ word: targetWord, language: targetLanguage });
      const pair = [key(older), key(younger)];
      const equals = { cognate: this.cognates, calque: this.calques }[relationType];
      const once = `${equals ? relationType : ""} ${(equals ? pair.sort() : pair).join(" ")}`;
      if (older === younger || seen.has(once)) continue;
      seen.add(once);
      if (equals) {
        push(equals, key(older), younger);
        push(equals, key(younger), older);
      } else {
        push(this.parents, key(younger), { ...older, relation: relationType });
        push(this.children, key(older), younger);
      }
    }
  }

  private known(word: Word): Word {
    const found = this.words.get(key(word));
    if (found) return found;
    this.words.set(key(word), word);
    push(this.bySpelling, plain(word.word), word);
    return word;
  }

  private size(word: Word) {
    return [this.parents, this.children, this.cognates, this.calques].reduce((sum, map) => sum + (map.get(key(word))?.length ?? 0), 0);
  }

  private above(word: Word, seen = new Set<string>()): Set<string> {
    for (const parent of this.parents.get(key(word)) ?? []) if (!seen.has(key(parent))) this.above(parent, seen.add(key(parent)));
    return seen;
  }

  private waysBack(word: Word, relation: string | null, below: string[]): Step[][] {
    const step: Step = { word: word.word, language: word.language, relation };
    const parents = (this.parents.get(key(word)) ?? []).filter((parent) => !below.includes(key(parent)));
    // Greek "demokratia" gave English "democracy" by way of Latin, so the short cut says nothing more
    const nearest = parents.filter((parent) => !parents.some((other) => other !== parent && this.above(other).has(key(parent))));
    if (nearest.length === 0) return [[{ ...step, relation: null }]];
    return nearest.flatMap((parent) =>
      this.waysBack(parent, parent.relation, [...below, key(word)]).map((way) => [...way, { ...step, relation: parent.relation }]));
  }

  /** The languages with words here, most words first. */
  languages(): { language: string; words: number }[] {
    const counts = new Map<string, number>();
    this.words.forEach(({ language }) => counts.set(language, (counts.get(language) ?? 0) + 1));
    return Array.from(counts, ([language, words]) => ({ language, words })).sort((a, b) => b.words - a.words);
  }

  /** The way back of a word of this language, oldest first; null when nothing is recorded of where it came from. */
  wayBack(text: string, language: string): Step[] | null {
    const word = this.bySpelling.get(plain(text))?.find((each) => each.language === language);
    return word ? this.waysBack(word, null, []).filter((way) => way.length > 1).sort((a, b) => b.length - a.length)[0] ?? null : null;
  }

  /** The family of a word, typed with or without its accents. Without a language, the best attested one is meant. */
  trace(text: string, language?: string): Family | null {
    const spelt = (this.bySpelling.get(plain(text.trim())) ?? []).sort((a, b) =>
      Number(b.word === text.trim()) - Number(a.word === text.trim()) || this.size(b) - this.size(a));
    const word = spelt.find((each) => each.language === language) ?? spelt[0];
    if (!word) return null;
    const origins = this.waysBack(word, null, []).filter((way) => way.length > 1);
    const forebears = new Map(origins.flat().slice().filter((step) => key(step) !== key(word)).map((step) => [key(step), step]));
    const sisters = Array.from(forebears.values(), (from) => ({
      from,
      words: (this.children.get(key(from)) ?? []).filter((each) => each !== word && !forebears.has(key(each))),
    })).filter(({ words }) => words.length > 0);
    return {
      word,
      elsewhere: spelt.filter((each) => each !== word),
      origins,
      sisters,
      descendants: this.children.get(key(word)) ?? [],
      cognates: this.cognates.get(key(word)) ?? [],
      calques: this.calques.get(key(word)) ?? [],
    };
  }
}
