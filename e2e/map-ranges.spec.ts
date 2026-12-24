import { expect, test } from "@playwright/test";

/** The map opens on ranges somebody published, and marks the hand-drawn ones. */
test("the default map draws the published ranges and stays up while it is moved", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/?view=map");
  const map = page.locator(".leaflet-container");
  await expect(page.getByText(/[1-9][\d,]* markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
  expect(asked).toContain("/api/map/language-range-polygons");
  expect(asked).not.toContain("/api/map/language-ranges");

  await map.evaluate((el) => (el.dataset.kept = "yes"));
  const refetched = page.waitForRequest(/language-range-polygons\?.*bbox/);
  await map.focus();
  await page.keyboard.press("+");
  await refetched;
  await expect(map).toHaveAttribute("data-kept", "yes");
});

test("clicking a published range opens it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=map&layers=language-range-polygons&year=2020");
  await expect(page.getByText(/[1-9]\d{3} markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
  // The Sahara, which the atlas covers from the Atlantic to the Nile.
  const box = (await page.locator(".leaflet-container").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + 20, box.y + box.height / 2);
  await expect(page.getByRole("dialog").getByRole("link", { name: "Published data" })).toBeVisible();
});

test("a published range names its atlas and licence; a drawn one says it is drawn", async ({ page, request }) => {
  const first = async (path: string) => (await (await request.get(path)).json()).features[0].properties;
  const published = await first("/api/map/language-range-polygons");
  await page.goto(`/?view=map&layers=language-range-polygons&year=2020&feature=language-range:${published.languageId}`);
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("link", { name: "Published data" })).toHaveAttribute("href", published.sourceUrl, { timeout: 30_000 });
  await expect(panel).toContainText(published.license);

  const drawn = await first("/api/map/language-ranges");
  await page.goto(`/?view=map&layers=language-ranges&year=${drawn.timePeriod.start}&feature=language-range:${drawn.languageId}`);
  await expect(panel).toContainText("Drawn by hand", { timeout: 30_000 });
});
