import { expect, test } from "@playwright/test";

/** An unreadable or empty layer must never be filled with invented features. */
const RANGES = "**/api/map/language-ranges*";
const marks = ".leaflet-overlay-pane path.leaflet-interactive";

test("a layer that cannot be read says so, and loads on a second try", async ({ page }) => {
  let broken = true;
  await page.route(RANGES, (route) => (broken ? route.fulfill({ status: 500, body: "{}" }) : route.fallback()));
  await page.goto("/?view=map&layers=language-ranges&year=100");

  const notice = page.getByRole("alert").filter({ hasText: "Could not load Approximate Language Ranges." });
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);

  broken = false;
  await notice.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(marks).first()).toBeAttached({ timeout: 20_000 });
  await expect(notice).toHaveCount(0);
});

for (const layer of ["language-contacts", "kinship-systems"]) {
  test(`${layer} says so when its languages cannot be read`, async ({ page }) => {
    await page.route("**/api/languages", (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.goto(`/?view=map&layers=${layer}&year=2000`);
    await expect(page.getByRole("alert").filter({ hasText: "Could not load" })).toBeVisible({ timeout: 20_000 });
  });
}

for (const [layer, year] of [["battles", -9000], ["urheimat-hypotheses", 2000], ["density-heatmap", 1000]] as const) {
  test(`${layer} with nothing to draw in ${year} says so`, async ({ page }) => {
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    await expect(page.getByText("Nothing recorded here for", { exact: false })).toBeVisible({ timeout: 20_000 });
  });
}

test("the genetics layer places haplogroups only where the corpus does", async ({ page, request }) => {
  const { correlations } = await (await request.get("/api/genetic-linguistic-correlations")).json();
  const placed = new Set(correlations.filter((c: any) => c.geographicOrigin).map((c: any) => c.haplogroupId));
  await page.goto("/?view=map&layers=genetic-linguistic-correlation&year=2000");
  await expect(page.locator(marks).first()).toBeAttached({ timeout: 20_000 });
  const drawn = await page.locator(marks).count();
  expect(drawn).toBeLessThanOrEqual(placed.size);
});

test("the 3D map says which layer it cannot show", async ({ page }) => {
  await page.goto("/?view=map-3d&layers=battles&year=1000");
  await expect(page.getByText("The 3D map cannot show Historical Battles.", { exact: false })).toBeVisible({ timeout: 20_000 });
});

test("an empty layer is reported as empty", async ({ page }) => {
  await page.route(RANGES, (route) => route.fulfill({ json: { type: "FeatureCollection", features: [], metadata: {} } }));
  await page.goto("/?view=map&layers=language-ranges&year=100");
  await expect(page.getByText("Nothing recorded here for 100 CE.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);
});
