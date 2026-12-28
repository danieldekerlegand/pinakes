import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { DATASET_REGISTRY, getCompatibleVisualizations } from "../web/src/lib/data-explorer/registry";
import { recordsOf, rowsOf } from "../web/src/lib/data-explorer/views";

/**
 * /explore offers a dataset only the views it can draw. This walks every one of them
 * over the real corpus: each must put real records on screen, with nothing thrown.
 */

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openExplorer(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/explore");
  await expect(page.getByRole("heading", { level: 2, name: "Civilizations" }).or(page.locator("main table, [data-testid^=explore-]")).first()).toBeVisible({ timeout: 20_000 });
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
          await page.getByRole("tab", { name: new RegExp(`^${label}$`) }).click();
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

/** Serbian's grammar, filed under Sora's code: left out until the record is corrected (`tsv.MISCODED_RECORDS`). */
const LEFT_OUT = new Set(["gram_020"]);

test("each dataset serves every row of the file it names", async ({ request }) => {
  const different: string[] = [];
  for (const { id, endpoint, file } of DATASET_REGISTRY) {
    const [header, ...all] = readFileSync(`data/source/lexicons/${file}`, "utf8").split(/\r?\n/).filter((l) => l.trim());
    const column = header.split("\t").indexOf("id");
    const lines = all.filter((l) => !LEFT_OUT.has(l.split("\t")[column]));
    const ids = new Set(lines.map((l) => l.split("\t")[column]));
    const served = recordsOf(id, rowsOf(await (await request.get(endpoint)).json()));
    const strangers = served.filter((r) => !ids.has(r.id));
    if (strangers.length || served.length !== lines.length) {
      different.push(`${id}: ${served.length} of ${lines.length} rows, ${strangers.length} from elsewhere`);
    }
  }
  expect(different).toEqual([]);
});

test("the languages map places exactly the languages with a recorded place", async ({ page }) => {
  const [header, ...lines] = readFileSync("data/source/lexicons/languages.tsv", "utf8").split(/\r?\n/).filter((l) => l.trim());
  const [lat, lng] = ["latitude", "longitude"].map((name) => header.split("\t").indexOf(name));
  const placed = lines.map((l) => l.split("\t")).filter((c) => c[lat] && c[lng] && (Number(c[lat]) || Number(c[lng]))).length;
  await openExplorer(page);
  await page.locator("aside").getByRole("button", { name: "Languages", exact: true }).click();
  await page.getByRole("tab", { name: /^Map$/ }).click();
  await expect(page.locator("main")).toContainText(placed.toLocaleString("en"), { timeout: 20_000 });
});

test("the etymology Sankey carries the corpus' own counts", async ({ page, request }) => {
  const { relations } = await (await request.get("/api/etymology-relations")).json();
  const latin = relations.filter(
    (r: { sourceLanguage: string; relationType: string }) =>
      r.sourceLanguage === "lat" && r.relationType !== "cognate",
  ).length;
  expect(latin).toBeGreaterThan(0);

  await openExplorer(page);
  await page.locator("aside").getByRole("button", { name: "Word origins" }).click();
  await expect(
    page.getByRole("img", { name: `Came from: Latin, ${latin.toLocaleString("en")} words` }),
  ).toBeVisible();
});

test("the treemap opens a group and comes back", async ({ page }) => {
  await openExplorer(page);
  await page.locator("aside").getByRole("button", { name: "Dishes" }).click();
  const chart = page.getByTestId("explore-treemap");
  await chart.getByRole("button", { name: /^Open Japanese,/ }).click();
  await expect(chart.getByRole("button", { name: /^Open Dessert,/ })).toBeVisible();
  await button(page, "All").click();
  await expect(chart.getByRole("button", { name: /^Open Japanese,/ })).toBeVisible();
});

test("a place on the map can be read by tap and by keyboard", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/explore?ds=battles&viz=map");
  const map = page.getByTestId("explore-map");
  const svg = map.locator("svg[role=group]");
  await expect(svg.locator("[data-mark]")).toBeAttached({ timeout: 20_000 });
  await svg.focus();
  await page.keyboard.press("ArrowRight");
  await expect(map.getByRole("status")).toContainText(/\w/);
  await page.keyboard.press("Tab");
  await expect(map.getByRole("status")).toHaveCount(0);

  const start = (await svg.locator("[data-mark]").getAttribute("d"))!.match(/M([\d.]+),([\d.]+)/)!;
  await svg.tap({ position: { x: Number(start[1]), y: Number(start[2]) } });
  await expect(map.getByRole("status")).toContainText(/\w/);
  await context.close();
});
