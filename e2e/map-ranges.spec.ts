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
  // The link takes a click, so nothing covers it.
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "On the map" })).toBeVisible();
  await drawer.getByRole("link", { name: "Open the full record" }).click();
  await expect(page).toHaveURL(/\/entity\/language\//);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("the map keeps its place while a layer loads", async ({ page }) => {
  await page.route("**/api/map/language-ranges*", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.goto("/?view=map&layers=language-range-polygons&year=2020");
  const map = page.locator(".leaflet-container");
  await expect(page.getByText(/[1-9]\d{3} markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
  await map.focus();
  const place = () => page.locator(".leaflet-overlay-pane canvas").getAttribute("style");
  const wide = await place();
  await page.keyboard.press("+");
  await expect.poll(place).not.toBe(wide);
  await expect(page.locator(".leaflet-zoom-anim")).toHaveCount(0);
  await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 20_000 });
  await map.evaluate((el) => (el.dataset.kept = "yes"));
  let before = await place();
  await expect
    .poll(async () => {
      const last = before;
      before = await place();
      return before === last;
    }, { intervals: [400] })
    .toBe(true);

  const slow = page.waitForResponse("**/api/map/language-ranges*");
  await page.getByRole("button", { name: "Layers" }).click();
  await page.getByText("Language Areas, Roughly Drawn", { exact: true }).click();
  await expect(page.getByText("Loading map data...")).toBeVisible();
  await expect(map).toHaveAttribute("data-kept", "yes");
  await slow;
  await expect(page.getByText("Loading map data...")).toHaveCount(0);
  await expect(map).toHaveAttribute("data-kept", "yes");
  expect(await place()).toBe(before);
});

test("a published range names its atlas and licence; a drawn one says it is drawn", async ({ page, request }) => {
  const first = async (path: string) => (await (await request.get(path)).json()).features[0].properties;
  const published = await first("/api/map/language-range-polygons");
  await page.goto(`/?view=map&layers=language-range-polygons&year=2020&feature=language-range:${published.languageId}`);
  const panel = page.getByRole("dialog");
  await expect(panel.locator(`a[href="${published.sourceUrl}"]`).first()).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText(published.license);

  const drawn = await first("/api/map/language-ranges");
  await page.goto(`/?view=map&layers=language-ranges&year=${drawn.timePeriod.start}&feature=language-range:${drawn.languageId}`);
  await expect(panel).toContainText("drawn by hand", { timeout: 30_000 });
});
