/** What a value of the corpus says, for the ones whose own word says nothing to most readers. */
export const SAID: Record<string, string> = {
  neolocal: "in a home of their own", patrilocal: "with or near his family", matrilocal: "with or near her family",
  patrilineal: "through the father", matrilineal: "through the mother", bilateral: "through both parents",
};

const KIN: Record<string, string> = {
  FB: "father's brother", FZ: "father's sister", MB: "mother's brother", MZ: "mother's sister",
  FBS: "father's brother's son", FZS: "father's sister's son", FZD: "father's sister's daughter",
  MBS: "mother's brother's son", MBD: "mother's brother's daughter", MB_daughter: "mother's brother's daughter",
  father_brother: "father's brother", father_sister: "father's sister", mother_brother: "mother's brother", mother_sister: "mother's sister",
  parent_sibling: "parent's brother or sister", parent_gen: "parents and their brothers and sisters",
  parallel_cousin: "child of a father's brother or a mother's sister", parallel_cousin_m: "son of a father's brother or a mother's sister",
  cross_cousin: "child of a father's sister or a mother's brother", cross_cousin_m: "son of a father's sister or a mother's brother",
};
/** A note on how the terms are arranged, where a word in the language should be */
const NOTE = /^(yes|no|distinct|elevated|lowered|matrilateral|marriageable|sibling|.*(^|[-_ ])(term|terms|type|equiv|merged|spouse|candidate|category|class|parent|generation|gen|down|same|different)([-_ ]|$).*)$/i;

/** "MB: mama/mother_husband_equiv" → "mother's brother: mama", and nothing for a word that is not on record. */
export function kinTerm(relation: string, word: string): string {
  const words = word.split("/").map((each) => each.trim()).filter((each) => each && !NOTE.test(each)).map((each) => each.replace(/_/g, " "));
  if (words.length === 0) return "";
  const who = KIN[relation] ?? KIN[relation.replace(/ /g, "_")] ?? relation.replace(/_/g, " ");
  return who === words.join() ? who : `${who}: ${words.join(" or ")}`;
}

const countryNames = new Intl.DisplayNames("en", { type: "region", fallback: "code" });

/** Headings whose values are tags, written with hyphens where a reader expects none: "goat-skin", "ancestor-worship". */
const TAGGED = /^(Kind|Largest kind of settlement|Practices|Buildings|Made of|Scales|Rhythms|Watches over)$/;
const COMPOUND = /^(city-states?|jo-ha-kyu|drone-based|non-binary)$/;
const untagged = (value: string) => value.replace(/\b[a-z]+(?:-[a-z]+)+\b/g, (tag) => (COMPOUND.test(tag) ? tag : tag === "death-rebirth" ? "death and rebirth" : tag.replace(/-/g, " ")));

/** What a record says under one heading, as a reader would say it. */
export function factValues({ label, values }: { label: string; values: string[] }): string[] {
  if (label === "Countries") return values.map((code) => (/^[A-Z]{2}$/.test(code) ? countryNames.of(code)! : code));
  if (label === "Words for kin") return values.join(", ").split(/, (?=[\w ]+: )/).map((each) => kinTerm(...(each.split(/: (.*)/).slice(0, 2) as [string, string]))).filter(Boolean);
  if (TAGGED.test(label)) return values.map((value) => untagged(value.replace(/_/g, " ")));
  if (label === "Played") return values.map((value) => (value === "struck-with-stick" ? "struck with a stick" : value === "plucked-strummed" ? "plucked and strummed" : value.replace(/_/g, " ")));
  // 60000000 as "60,000,000"; years and codes are left as they are
  return values.map((value) => SAID[value] ?? (/^\d{5,}$/.test(value) ? Number(value).toLocaleString("en") : value.replace(/_/g, " ")));
}
