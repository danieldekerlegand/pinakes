import type { CorpusRecord } from "@/lib/record";
import { NOT_FAMILIES } from "@/lib/visualization/family-outline";

const a = (words: string) => `${/^[aeiou]/i.test(words) ? "An" : "A"} ${words}`;
const list = new Intl.ListFormat("en", { type: "conjunction" });
const n = (count: number, one: string, many: string) => `${count.toLocaleString("en")} ${count === 1 ? one : many}`;

/** One sentence on what a record is, put together from what it says, for the kinds nobody has written a summary of. */
export function describeRecord({ domain, facts, links, lineage = [] }: Pick<CorpusRecord, "domain" | "facts" | "links"> & Partial<Pick<CorpusRecord, "lineage">>): string | null {
  const fact = (label: string) => facts.find((each) => each.label === label)?.values ?? [];
  const linked = (...labels: string[]) => links.find(({ label }) => labels.includes(label));
  const first = (...labels: string[]) => linked(...labels)?.items[0]?.name;
  const civilization = first("Civilization");
  switch (domain) {
    case "language": {
      const family = first("Language family");
      if (!family) return null;
      const kin = NOT_FAMILIES.has(family) ? "" : ` of the ${family} branch`;
      const gone = /extinct|dormant/i.test(fact("Status")[0] ?? "") ? "extinct " : "";
      const countries = fact("Countries").length;
      const from = lineage.filter(({ object, verb }) => object.self && verb === "became").map(({ subject }) => subject.name);
      const into = lineage.filter(({ subject, verb }) => subject.self && verb === "became").map(({ object }) => object.name).slice(0, 4);
      const works = linked("Literary works", "Literary work")?.items.map(({ name }) => name).slice(0, 3) ?? [];
      const more = [
        from.length > 0 && into.length > 0 ? ` It grew out of ${list.format(from)}, and became ${list.format(into)}.` : from.length > 0 ? ` It grew out of ${list.format(from)}.` : into.length > 0 ? ` It became ${list.format(into)}.` : "",
        civilization ? ` It was a language of the ${civilization}.` : "",
        works.length > 0 ? ` Written in it: ${list.format(works)}.` : "",
      ];
      return `${a(`${gone}language`)}${kin}${countries > 1 ? `, recorded in ${countries} countries` : ""}.${more.join("")}`;
    }
    case "language-family": {
      const parent = first("Parent language family");
      const holds = [["Languages", "language", "languages"], ["Branches", "branch", "branches"]].flatMap(([label, one, many]) => {
        const total = linked(label, one[0].toUpperCase() + one.slice(1))?.total;
        return total ? [n(total, one, many)] : [];
      });
      const what = parent ? `A branch of ${parent}` : "A family of languages";
      return parent || holds.length > 0 ? `${what}${holds.length > 0 ? `, with ${list.format(holds)}` : ""}.` : null;
    }
    case "writing-system": {
      const type = fact("Type")[0];
      if (!type) return null;
      const from = first("Derived from");
      const languages = linked("Languages", "Language")?.total;
      const kind = { alphabet: "An alphabet", abjad: "A script that writes the consonants", abugida: "A script of consonants that carry a vowel", syllabary: "A script with a sign for each syllable", logographic: "A script whose signs stand for words", featural: "A script whose shapes show how sounds are made" }[type.toLowerCase()] ?? a(type.replace(/[_-]/g, " "));
      return `${kind}${from ? ` that grew out of ${from}` : ""}${languages ? `, used to write ${n(languages, "language", "languages")} in the atlas` : ""}.`;
    }
    case "settlement": {
      const type = fact("Type")[0];
      const known = fact("Notable features").slice(0, 3);
      if (!type) return null;
      return `${a(type.replace(/[_-]/g, " "))}${civilization ? ` of the ${civilization}` : ""}${known.length > 0 ? `, known for ${list.format(known)}` : ""}.`;
    }
    default:
      return null;
  }
}
