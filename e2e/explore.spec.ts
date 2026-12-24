import { test, expect, type Page } from "@playwright/test";
import { DATASET_REGISTRY, getCompatibleVisualizations } from "../web/src/lib/data-explorer/registry";

/**
 * /explore offers a dataset only the views it can draw. This walks every one of them
 * over the real corpus: each must put real records on screen, with nothing thrown.
 */

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openExplorer(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/explore");
  await expect(page.getByRole("heading", { name: "Select a Dataset" })).toBeVisible();
  return errors;
}

for (const category of new Set(DATASET_REGISTRY.map((d) => d.category))) {
  test(`every view draws: ${category}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = await openExplorer(page);
    for (const dataset of DATASET_REGISTRY.filter((d) => d.category === category)) {
      await page.locator("aside").getByRole("button", { name: dataset.name, exact: true }).click();
      for (const { type, label } of getCompatibleVisualizations(dataset)) {
        await test.step(`${dataset.id} as ${type}`, async () => {
          await page.getByRole("tab", { name: new RegExp(`^${label}( auto)?$`) }).click();
          const chart = type === "table" ? page.locator("main table") : page.getByTestId(`explore-${type}`);
          await expect(chart.locator("[data-mark]").first()).toBeAttached({ timeout: 20_000 });
          await expect(chart).not.toContainText(/NaN|undefined|Infinity|\[object/);
          const bad = await chart
            .locator("svg [d], svg [x], svg [cx]")
            .evaluateAll((els) => els.filter((el) => /NaN|undefined/.test(el.outerHTML)).length);
          expect(bad).toBe(0);
        });
      }
    }
    expect(errors).toEqual([]);
  });
}

test("the etymology Sankey carries the corpus' own counts", async ({ page, request }) => {
  const { relations } = await (await request.get("/api/etymology-relations")).json();
  const latin = relations.filter(
    (r: { sourceLanguage: string; relationType: string }) =>
      r.sourceLanguage === "lat" && r.relationType !== "cognate",
  ).length;
  expect(latin).toBeGreaterThan(0);

  await openExplorer(page);
  await page.locator("aside").getByRole("button", { name: "Etymology Relations" }).click();
  await expect(
    page.getByRole("img", { name: `Came from: Latin, ${latin.toLocaleString("en")} words` }),
  ).toBeVisible();
});

test("the treemap opens a group and comes back", async ({ page }) => {
  await openExplorer(page);
  await page.locator("aside").getByRole("button", { name: "Cuisine Items" }).click();
  const chart = page.getByTestId("explore-treemap");
  await chart.getByRole("button", { name: /^Open Japanese,/ }).click();
  await expect(chart.getByRole("button", { name: /^Open Dessert,/ })).toBeVisible();
  await button(page, "All").click();
  await expect(chart.getByRole("button", { name: /^Open Japanese,/ })).toBeVisible();
});
