import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { languageName } from "./language-name";

const LEXICONS = join(__dirname, "../../../data/source/lexicons");
const table = (file: string) => {
  const [head, ...rows] = readFileSync(join(LEXICONS, file), "utf8").split("\n").map((line) => line.split("\t"));
  return { head, rows };
};

describe("languageName", () => {
  it("knows every code that the corpus names a language by and has no record of", () => {
    const languages = table("languages.tsv");
    const id = languages.head.indexOf("id");
    const known = new Set(languages.rows.map((row) => row[id]));
    const unnamed = new Set<string>();
    for (const file of readdirSync(LEXICONS).filter((name) => name.endsWith(".tsv"))) {
      const { head, rows } = table(file);
      head.forEach((column, i) => {
        if (!/^(associated_)?language(s|_ids?|_id)?$/.test(column) && !/^associated_language(s|_ids)$/.test(column)) return;
        for (const row of rows) for (const code of row[i]?.match(/(?<=^|["[, ;])[a-z]{3}(?=$|["\], ;])/g) ?? []) if (!known.has(code) && languageName(code) === code) unnamed.add(code);
      });
    }
    // "edo" is the name of a language and "occ" is no code: neither is shown
    expect([...unnamed].filter((code) => !["edo", "occ"].includes(code))).toEqual([]);
  });

  it("drops the years a name carries", () => expect(languageName("dum")).toBe("Middle Dutch"));
});
