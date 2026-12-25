import { expect, test, type Locator, type Page } from "@playwright/test";

/** Comparing two years: each side shows its own, and only on its own half. */
const shapes = (page: Page, pane: string) => page.locator(`.leaflet-${pane}-pane path.leaflet-interactive`);

const cut = (pane: Locator) =>
  pane.evaluate((el) => {
    const box = document.querySelector(".leaflet-container")!.getBoundingClientRect();
    const origin = el.getBoundingClientRect();
    const xs = [...getComputedStyle(el).clipPath.matchAll(/(-?[\d.]+)px -?[\d.]+px/g)].map((m) => origin.x + Number(m[1]) - box.x);
    return { from: Math.round(Math.min(...xs)), to: Math.round(Math.max(...xs)), width: Math.round(box.width) };
  });

test("each side of a swipe shows its own year", async ({ page }) => {
  // What the map draws for one year on its own is what that side must draw.
  const drawn: Record<number, number> = {};
  for (const year of [-500, 1000]) {
    await page.goto(`/?view=map&layers=civilizations&year=${year}`);
    await expect(shapes(page, "overlay").first()).toBeAttached({ timeout: 30_000 });
    drawn[year] = await shapes(page, "overlay").count();
  }
  expect(drawn[-500]).not.toBe(drawn[1000]);

  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(shapes(page, "comparison")).toHaveCount(drawn[1000]);
  await expect(shapes(page, "overlay")).toHaveCount(drawn[-500]);

  // The published ranges are a canvas, which must land on the side that asked for it.
  await page.getByLabel("Right year").fill("2020");
  await page.locator("label", { hasText: /^Language Ranges$/ }).last().click();
  await expect(page.locator(".leaflet-comparison-ranges-pane canvas")).toBeAttached();
  await expect(page.locator(".leaflet-overlay-pane canvas")).toHaveCount(0);
  await page.getByLabel("Right year").fill("1000");

  const left = page.locator(".leaflet-overlay-pane");
  const right = page.locator(".leaflet-comparison-pane");
  const { width } = await cut(left);
  const near = (n: number) => expect.poll(async () => Math.abs((await cut(right)).from - n)).toBeLessThan(3);
  await near(width / 2);
  expect((await cut(left)).to).toBe((await cut(right)).from);

  // The cut stays under the divider when the map moves.
  const map = (await page.locator(".leaflet-container").boundingBox())!;
  await page.mouse.move(map.x + 200, map.y + 560);
  await page.mouse.down();
  await page.mouse.move(map.x + 330, map.y + 520, { steps: 4 });
  await page.mouse.up();
  await near(width / 2);

  await page.getByLabel("Divider position").fill("30");
  await near(width * 0.3);

  // The map draws only what is in view, which the drag has changed.
  const inView = await shapes(page, "comparison").count();
  await page.getByRole("button", { name: "Close comparison" }).click();
  await expect(right).toHaveCount(0);
  await expect(shapes(page, "overlay")).toHaveCount(inView);
  expect(await left.evaluate((el) => el.style.clipPath)).toBe("");
});

test("blinking shows one year and then the other", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await page.getByRole("button", { name: "Blink" }).click();
  await expect(page.getByText("Period A: 500 BCE")).toBeVisible();
  const before = await shapes(page, "overlay").count();
  await expect(page.getByText("Period B: 1000 CE")).toBeVisible();
  await expect.poll(() => shapes(page, "overlay").count()).not.toBe(before);
});

test("comparing keeps the map's layer and explains an empty side", async ({ page }) => {
  await page.goto("/?view=map&layers=language-range-polygons");
  await expect(page.locator(".leaflet-overlay-pane canvas")).toBeAttached({ timeout: 30_000 });
  await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(page.locator(".leaflet-comparison-ranges-pane canvas")).toBeAttached();
  await expect(page.getByText(/^No language ranges recorded for \d+ BCE\.$/)).toHaveCount(1);
});

test("a layer that fails on the right side alone says so", async ({ page }) => {
  await page.route("**/api/map/language-range-polygons*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await expect(shapes(page, "overlay").first()).toBeAttached({ timeout: 30_000 });
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await page.locator("label", { hasText: /^Language Ranges$/ }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not load Language Ranges" })).toBeVisible({ timeout: 20_000 });
});

test("'What was here?' asks about the year of the side it is asked on", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await expect(shapes(page, "overlay").first()).toBeAttached({ timeout: 30_000 });
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  const box = (await page.locator(".leaflet-container").boundingBox())!;
  for (const [across, year] of [[0.2, "-500"], [0.6, "1000"]] as const) {
    await page.mouse.click(box.x + box.width * across, box.y + box.height * 0.75, { button: "right" });
    const asked = page.waitForRequest("**/api/search/spatial*");
    await page.getByRole("button", { name: /What was here/ }).click();
    expect(new URL((await asked).url()).searchParams.get("year")).toBe(year);
  }
});

test("on a phone the comparison panel opens folded, clear of the map", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  const options = page.getByRole("button", { name: "Comparison options" });
  await expect(options).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Left year")).toHaveCount(0);
  await options.click();
  await expect(page.getByLabel("Left year")).toBeVisible();
});

test("the right side names its regions too", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(shapes(page, "comparison").first()).toBeAttached({ timeout: 30_000 });
  const named = page.locator(".leaflet-comparison-labels-pane textPath");
  for (let zoom = 0; zoom < 4 && (await named.count()) === 0; zoom++) {
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(600);
  }
  expect(await named.count()).toBeGreaterThan(0);
});

test("the cut stays under the divider when the sidebar closes", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(shapes(page, "comparison").first()).toBeAttached({ timeout: 30_000 });
  const right = page.locator(".leaflet-comparison-pane");
  const before = (await cut(right)).width;
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect.poll(async () => (await cut(right)).width).toBeGreaterThan(before);
  await expect.poll(async () => {
    const { from, to, width } = await cut(right);
    return Math.max(Math.abs(from - width / 2), Math.abs(to - width));
  }).toBeLessThan(3);
});

test("a layer that is only on the left shows the left year", async ({ page, request }) => {
  const { religions } = await (await request.get("/api/religions")).json();
  const alive = (year: number) => religions.filter((r: any) =>
    r.coordinates && (r.timeOrigin ?? -Infinity) <= year && year <= (r.timeEnd ?? Infinity)).length;
  expect(alive(-500)).not.toBe(alive(1000));
  // With nothing on that has a right side, a comparison turns the civilizations on: they are not what is counted
  await page.route("**/api/map/civilizations*", (route) => route.fulfill({ json: { type: "FeatureCollection", features: [] } }));
  await page.goto("/?view=map&layers=religions&year=1000");
  await expect(shapes(page, "overlay")).toHaveCount(alive(1000), { timeout: 20_000 });
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(page.getByText("500 BCE").first()).toBeVisible();
  await expect(shapes(page, "overlay")).toHaveCount(alive(-500));
});

test("the Layers panel turns a layer on and off for both sides", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Toggle split-screen time comparison" }).click();
  await expect(shapes(page, "comparison").first()).toBeAttached({ timeout: 30_000 });
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: /^Civilizations \d/ }).click();
  const box = page.locator(".map-panel").getByText("Civilizations", { exact: true }).last();
  await box.click();
  await expect(shapes(page, "comparison")).toHaveCount(0);
  await expect(page.getByText("No layer is on for this side.")).toHaveCount(2);
  await box.click();
  await expect(shapes(page, "comparison").first()).toBeAttached();
});
