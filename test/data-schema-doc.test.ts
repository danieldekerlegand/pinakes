import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "..");
const lexicons = join(root, "data/source/lexicons");

it("DATA_SCHEMA.md lists every corpus file with the columns it has", () => {
  const doc = readFileSync(join(root, "docs/reference/DATA_SCHEMA.md"), "utf8");
  const documented = Object.fromEntries(
    doc.split("\n### ").slice(1).map((section) => {
      const lines = section.trim().split("\n");
      return [lines[0].replaceAll("`", ""), lines[lines.length - 1].replaceAll("`", "").split(", ")];
    }),
  );
  const actual = Object.fromEntries(
    readdirSync(lexicons)
      .filter((name) => name.endsWith(".tsv"))
      .map((name) => [name, readFileSync(join(lexicons, name), "utf8").split(/\r?\n/, 1)[0].split("\t")]),
  );
  expect(documented).toEqual(actual);
});
