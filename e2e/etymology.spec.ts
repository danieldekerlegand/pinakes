import { expect, test } from "@playwright/test";

/**
 * Where words come from, over the real `etymology-relations.tsv`. The page once asked for a word's
 * descendants and called them its etymology, so "water" had none; hence the words chosen here.
 */

const history = (word: string) => `The history of ${word}`;

test("a word gives its origin, its sisters and its cousins, and each leads on", async ({ page }) => {
  await page.goto("/word-etymology?word=water");
  const water = page.getByRole("article", { name: history("water") });
  await expect(water).toContainText("wæterOld English");
  await expect(water.getByRole("heading", { name: "Its cousins" })).toBeVisible();
  await water.getByRole("button", { name: "Wasser German" }).click();
  await expect(page.getByRole("article", { name: history("Wasser") })).toBeVisible();
  await expect(page).toHaveURL(/word=Wasser&language=deu/);
});

test("a long history is told in order", async ({ page }) => {
  await page.goto("/word-etymology?word=democracy");
  await expect(page.getByRole("article").getByRole("list").first()).toContainText(/demokratia.*democratia.*democracy/);
});

test("a word with no history says so", async ({ page }) => {
  await page.goto("/word-etymology?word=zzzznosuchword");
  await expect(page.getByRole("heading", { name: "Nothing recorded for “zzzznosuchword”" })).toBeVisible();
});

test("typing a word traces it, with or without its accents", async ({ page }) => {
  await page.goto("/word-etymology");
  await expect(page.getByRole("article")).toBeVisible();
  await page.getByPlaceholder("Enter a word to trace...").fill("faeder");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Nothing recorded for “faeder”" })).toBeVisible();
  await page.getByPlaceholder("Enter a word to trace...").fill("wudu");
  await page.getByRole("button", { name: "Trace" }).click();
  await expect(page.getByRole("article", { name: history("wudu") })).toContainText("wood");
});

test("nothing is cut off on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/word-etymology?word=democracy");
  const cards = page.getByRole("article").locator(".font-serif");
  await expect(cards.first()).toBeVisible();
  for (const box of await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(390);
  }
});

test("a word with no history is still said in other languages, and each leads to its language", async ({ page }) => {
  await page.goto("/word-etymology?word=throat");
  const said = page.getByRole("region", { name: "In other languages" });
  await expect(said).toContainText("No history of the English word is on record.");
  await expect(said.getByRole("term").first()).toHaveText("Indo-European");
  await said.getByRole("link", { name: "Finnish", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Finnish" })).toBeVisible();
});
