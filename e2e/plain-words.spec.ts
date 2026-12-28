import { test, expect, type Page } from "@playwright/test";
import { DATASET_REGISTRY } from "../web/src/lib/data-explorer/registry";

/** No dataset shows an id, a code or a column's name where a reader expects words. */

const RAW = [
  /\b[a-z]+(?:_[a-z]+)+\b/g, // snake_case
  /\b[A-Za-z]{4}\d{4}\b/g, // a code of Glottolog's
  /\b(?:split-from|evolved-into|gave-rise-to|associated-with|possibly-associated|preceded-by|borrowed-from)\b/gi,
  /(?<!-)\b[Uu]nknown\b(?! God)/g, // the Unknown God had an altar at Athens, and "South-Arabian-Unknown-k" is a script
  /(?<![\d–-])-\d{3,}\b/g, // a year before our era, signed
  /\b0 CE\b/g,
];
const rawIn = (text: string) => RAW.flatMap((pattern) => text.match(pattern) ?? []);
const words = (page: Page) => page.locator("main").evaluate((main) => {
  const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  const found = new Set<string>();
  while (texts.nextNode()) if (!texts.currentNode.parentElement?.closest("style, script")) found.add(texts.currentNode.textContent ?? "");
  return [...found].join("\n");
});

const EXPLORED = ["language-families", "sound-changes", "language-contacts", "cultural-lineages", "archaeological-cultures", "civilizations",
  "art-traditions", "literary-traditions", "religions", "deities", "myth-motifs", "battles", "trade-goods"];

for (const id of EXPLORED) {
  test(`every view of ${id} speaks in words`, async ({ page }) => {
    test.slow(); // the tree of languages holds thousands
    await page.goto(`/?panel=explore&ds=${id}`);
    const views = page.getByRole("button", { name: /^(Tree|Timeline|Map|Network|Lineage|Table)$/ }).and(page.locator("[title*=' as a ']"));
    await expect(page.getByText(/[\d,]+ records?$/).first()).toBeVisible({ timeout: 30_000 });
    for (const view of await views.all()) {
      const name = await view.innerText();
      await view.click();
      await expect(page.getByText("Loading visualization")).toHaveCount(0, { timeout: 20_000 });
      const text = await words(page);
      expect(text, `${id} as ${name}`).not.toMatch(/Nothing here/);
      expect(rawIn(text), `${id} as ${name}`).toEqual([]);
    }
  });
}

test("every table speaks in words", async ({ page }) => {
  test.setTimeout(240_000);
  for (const { id } of DATASET_REGISTRY) {
    await page.goto(`/explore?ds=${id}&viz=table`);
    await expect(page.locator("main table")).toBeVisible({ timeout: 30_000 });
    expect.soft([...new Set(rawIn(await words(page)))], id).toEqual([]);
  }
});
