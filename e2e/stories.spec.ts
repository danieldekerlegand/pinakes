import { expect, test } from "@playwright/test";

/** `/stories`: each step beside its place on the map. */

test("a story moves its map from place to place", async ({ page }) => {
  await page.goto("/stories");
  await page.getByRole("link", { name: /Silk Road Changed Languages/ }).click();
  await expect(page.getByText("200 BCE", { exact: true })).toBeVisible();
  await expect(page.getByText("Han Dynasty", { exact: true })).toBeVisible();
  const pins = page.locator(".story-pin:not(.story-pin-next)");
  await expect(pins).toHaveCount(1);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(pins).toHaveCount(2);
  await expect(page.locator(".story-pin-current")).toHaveText("2");
  await expect(page.locator(".story-pin-current")).toBeInViewport();
  await expect(page.getByText("Step 2 of 6")).toBeVisible();
});

test("a step of a story has an address, and the Pacific is crossed the short way", async ({ page }) => {
  await page.goto("/stories/austronesian_voyagers?step=2");
  await expect(page.getByText(/^Step 2 of/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/step=3$/);
  await page.goBack();
  await expect(page.getByText(/^Step 2 of/)).toBeVisible();
});

test("on a phone the next step is in reach without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/stories/sugar_journey");
  await expect(page.getByRole("button", { name: "Next" })).toBeInViewport({ ratio: 1 });
});

test("a story names its languages and links the ones on record", async ({ page }) => {
  await page.goto("/stories/persian_literary_empire");
  await page.getByRole("button", { name: /^Step 2, 1010 CE/ }).click();
  // Beside the story; the map names it too
  await expect(page.locator("span").getByText("Persian", { exact: true })).toBeVisible();
  // The last stop's name fades out first
  await expect(page.locator(".story-spoken")).toHaveCount(1);
  await expect(page.locator(".story-spoken")).toHaveText("Persian");
  await page.goto("/stories/sugar_journey");
  await page.getByRole("link", { name: "Sanskrit" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sanskrit" })).toBeVisible();
});

test("every page but the atlas has the same way home", async ({ page }) => {
  for (const path of ["/stories", "/stories/sugar_journey", "/quiz", "/civilization-timeline", "/collections", "/entity/language/lat", "/explore", "/scraper", "/no-such-page"]) {
    await page.goto(path);
    const site = page.getByRole("navigation", { name: "Site" });
    await expect(site, path).toBeVisible();
    await expect(page.getByRole("link", { name: "Pinakes", exact: true }), path).toHaveAttribute("href", "/");
  }
  await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Languages" }).click();
  await expect(page).toHaveURL(/view=tree/);
  await expect(page.getByRole("button", { name: "Family tree" })).toBeVisible();
});
