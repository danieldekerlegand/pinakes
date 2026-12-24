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

  await page.getByRole("button", { name: "Close comparison" }).click();
  await expect(right).toHaveCount(0);
  await expect(shapes(page, "overlay")).toHaveCount(drawn[1000]);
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
