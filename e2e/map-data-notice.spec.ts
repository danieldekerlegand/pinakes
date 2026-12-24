import { expect, test } from "@playwright/test";

/** An unreadable or empty layer must never be filled with invented features. */
const RANGES = "**/api/map/language-ranges*";
const marks = ".leaflet-overlay-pane path.leaflet-interactive";

test("a layer that cannot be read says so, and loads on a second try", async ({ page }) => {
  let broken = true;
  await page.route(RANGES, (route) => (broken ? route.fulfill({ status: 500, body: "{}" }) : route.fallback()));
  await page.goto("/?view=map&layers=language-ranges&year=100");

  const notice = page.getByRole("alert").filter({ hasText: "Could not load Language Ranges." });
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);

  broken = false;
  await notice.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(marks).first()).toBeAttached({ timeout: 20_000 });
  await expect(notice).toHaveCount(0);
});

test("an empty layer is reported as empty", async ({ page }) => {
  await page.route(RANGES, (route) => route.fulfill({ json: { type: "FeatureCollection", features: [], metadata: {} } }));
  await page.goto("/?view=map&layers=language-ranges&year=100");
  await expect(page.getByText("Nothing recorded here for 100 CE.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);
});
