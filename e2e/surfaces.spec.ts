import { expect, test } from "@playwright/test";

/** Pages that had only unit tests: each must show what the service serves. */
const json = async (request: any, path: string) => (await request.get(path)).json();

test.beforeEach(({ page }) => {
  // The basemap and terrain hosts can be unreachable; nothing of ours may throw.
  page.on("pageerror", (error) => {
    if (!/unpkg\.com|WebGL/.test(error.message)) throw error;
  });
});

test("family tree draws the families served", async ({ page, request }) => {
  const families = await json(request, "/api/language-families/tree");
  await page.goto("/?view=tree");
  await expect(page.locator("svg text", { hasText: families[0].name }).first()).toBeAttached({ timeout: 20_000 });
});

test("network says how many nodes it draws", async ({ page }) => {
  await page.goto("/?view=network");
  await expect(page.getByText(/Canvas mode \([1-9]\d{3,} nodes\)/)).toBeVisible({ timeout: 30_000 });
});

test("timeline draws bars", async ({ page }) => {
  await page.goto("/?view=timeline");
  await expect.poll(() => page.locator("svg rect").count(), { timeout: 30_000 }).toBeGreaterThan(50);
});

test("contribute offers the form", async ({ page }) => {
  await page.goto("/?view=contribute");
  await expect(page.getByRole("heading", { name: "Contribute Data" }).last()).toBeVisible();
  await expect(page.getByPlaceholder("Entity name")).toBeEditable();
});

test("data overview gives the served counts and coverage", async ({ page, request }) => {
  const stats = await json(request, "/api/data/stats");
  await page.goto("/?panel=data-overview");
  const { temporal, writingSystem } = stats.datasets.find((d: any) => d.name === "Languages").coverage;
  for (const count of [temporal, writingSystem]) {
    expect(count).toBeGreaterThan(0);
    await expect(page.getByText(new RegExp(`^${count.toLocaleString("en")}/|^${count}/`))).toBeVisible({ timeout: 20_000 });
  }
});

test("text analyzer traces a sentence", async ({ page }) => {
  await page.goto("/?panel=text-analyzer");
  await page.getByPlaceholder("Paste your text here...").fill("mother and water");
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/api/"));
  await page.getByRole("button", { name: "Analyze", exact: true }).last().click();
  expect((await answer).status()).toBe(200);
});

for (const panel of ["comparison", "distance", "phonology"]) {
  test(`${panel} compares two languages`, async ({ page }) => {
    await page.goto(`/?panel=${panel}`);
    const boxes = page.getByRole("checkbox");
    await expect(boxes.nth(1)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^Select (at least )?2/)).toBeVisible();
    await boxes.nth(0).click();
    await boxes.nth(1).click();
    await expect(page.getByText(/^Select (at least )?2/)).toHaveCount(0);
  });
}

test("grammar lists every profile served", async ({ page, request }) => {
  const profiles = await json(request, "/api/grammar-features");
  const count = (Array.isArray(profiles) ? profiles : profiles.features ?? profiles.grammarFeatures).length;
  await page.goto("/?panel=grammar");
  await expect(page.getByText(`${count} languages`)).toBeVisible({ timeout: 20_000 });
});

test("writing systems open, with and without a type", async ({ page }) => {
  await page.goto("/?panel=writing");
  await expect(page.getByText(/^115 of 115 systems$/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("combobox").filter({ hasText: "All Types" }).click();
  await expect(page.getByRole("option", { name: "Abjad" })).toBeVisible();
});

test("verb paradigms find a language", async ({ page }) => {
  await page.goto("/?panel=verbs");
  await expect(page.getByText("Verb Conjugation Comparison")).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder("Search languages...").fill("English");
  await page.getByText("(eng)").click();
  await expect(page.getByText("No languages selected")).toHaveCount(0);
});

test("Mesopotamia puts older cities further left", async ({ page }) => {
  await page.goto("/mesopotamia");
  const left = async (city: string) => (await page.getByTitle(new RegExp(`^${city} — founded`)).boundingBox())!.x;
  await expect(page.getByTitle(/^Nineveh — founded/)).toBeVisible({ timeout: 20_000 });
  expect(await left("Nineveh")).toBeLessThan(await left("Eridu"));
  expect(await left("Eridu")).toBeLessThan(await left("Uruk"));
});

test("a civilization's tooltip keeps its region and its government apart", async ({ page }) => {
  await page.goto("/civilization-timeline");
  await expect(page.locator("svg rect").nth(3)).toBeAttached({ timeout: 20_000 });
  await page.locator("svg rect").nth(3).hover({ force: true });
  const tooltip = page.locator(".fixed.pointer-events-none").filter({ hasText: "Type:" });
  await expect(tooltip).toContainText("Political structure:");
  await expect(tooltip).toContainText("End:");
  await expect(tooltip).not.toContainText(/Region:\s*(Empire|Kingdom|City-states|Federation)/);
});

test("endangered dashboard says what its share leaves out", async ({ page }) => {
  await page.goto("/endangered-languages");
  await expect(page.getByText(/^of the \d+ spoken languages with a recorded status are endangered\. [\d,]+ have none recorded\.$/)).toBeVisible({ timeout: 20_000 });
});

test("a collection can be made and opened", async ({ page }) => {
  await page.goto("/collections");
  await page.getByPlaceholder(/New collection title/).fill("Rivers");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Rivers").first()).toBeVisible();
});

test("a language's own address names it", async ({ page }) => {
  await page.goto("/entity/language/lat");
  await expect(page.getByText("Latin", { exact: true })).toBeVisible();
  await expect(page.getByText("cs:language:lat")).toBeVisible();
});

test("a culture report prints names, not ids", async ({ page }) => {
  await page.goto("/culture-profile/cp-roman/report");
  const report = page.getByTestId("culture-profile-report");
  await expect(report).toContainText("Ancient Greek Religion", { timeout: 20_000 });
  await expect(report).toContainText("Pompeii");
  await expect(report).not.toContainText(/ws_001|art-003|arch-003|lit-trad-003/);
});

test("the embed shows the tree", async ({ page }) => {
  await page.goto("/embed");
  await expect(page.locator("svg text").first()).toBeVisible({ timeout: 20_000 });
});

test("the research console opens with a query", async ({ page }) => {
  await page.goto("/advanced-tools");
  await expect(page.getByText("Query editor")).toBeVisible();
});

test("hypotheses are all on the map when it opens", async ({ page, request }) => {
  const { sitePredictions } = await json(request, "/api/hypotheses");
  await page.goto("/hypotheses");
  const map = page.getByTestId("prediction-map");
  const dots = map.locator("path.leaflet-interactive");
  await expect(dots).toHaveCount(sitePredictions.length * 2, { timeout: 20_000 });
  const frame = (await map.boundingBox())!;
  const outside = await dots.evaluateAll((els, box) => els.filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width === 0 || b.right < box.x || b.left > box.x + box.width;
  }).length, frame);
  expect(outside).toBe(0);
});

test("scraper counts the languages with word lists", async ({ page }) => {
  await page.goto("/scraper");
  await expect(page.getByText(/^108 \/ \d+$/)).toBeVisible({ timeout: 20_000 });
});

test("living dataset lists every file's age", async ({ page }) => {
  await page.goto("/living-dataset");
  await expect(page.getByText(/records across 58 files/)).toBeVisible({ timeout: 20_000 });
});
