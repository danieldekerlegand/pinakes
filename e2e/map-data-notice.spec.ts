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

test("the 3D map says which of several layers it cannot show", async ({ page }) => {
  await page.goto("/?view=map-3d&layers=battles,archaeological-sites&year=1000");
  await expect(page.getByText("The 3D map cannot show Historical Battles.", { exact: false })).toBeVisible({ timeout: 20_000 });
});

test("the 3D map does not call a layer it has drawn empty", async ({ page }) => {
  const loaded = page.waitForResponse("**/api/map/civilizations*");
  await page.goto("/?view=map-3d&layers=civilizations&year=1000");
  await (await loaded).finished();
  await expect(page.getByText("Camera", { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByText("Nothing recorded here", { exact: false })).toHaveCount(0);
});

test("a view with every mark off screen says so", async ({ page }) => {
  await page.goto("/?view=map&layers=battles&year=1000");
  await expect(page.locator(".leaflet-marker-icon, " + marks).first()).toBeAttached({ timeout: 20_000 });
  const map = page.locator(".leaflet-container");
  const box = (await map.boundingBox())!;
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(box.x + 150, box.y + 480);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 140, { steps: 5 });
    await page.mouse.up();
  }
  await expect(page.getByText("Nothing recorded here for 1000 CE.", { exact: false })).toBeVisible();
});

test("a year that is not a number is ignored", async ({ page }) => {
  await page.goto("/?view=map&layers=battles&year=abc");
  await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("NaN", { exact: false })).toHaveCount(0);
});

test("the map can try again when the families cannot be read", async ({ page }) => {
  let broken = true;
  await page.route("**/api/language-families/tree*", (route) => (broken ? route.fulfill({ status: 500, body: "{}" }) : route.fallback()));
  await page.goto("/?view=map");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load the language families." })).toBeVisible({ timeout: 30_000 });
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
});

test("the civilization timeline draws only dated civilizations", async ({ page, request }) => {
  const { features } = await (await request.get("/api/map/civilizations")).json();
  const dated = features.filter((f: any) => f.properties.timePeriod.start !== null).length;
  expect(dated).toBeLessThan(features.length);
  await page.goto("/civilization-timeline");
  await expect(page.getByText(`${dated} civilizations, ${features.length - dated} more have no recorded date`)).toBeVisible({ timeout: 20_000 });
});

test("an empty layer is reported as empty", async ({ page }) => {
  await page.route(RANGES, (route) => route.fulfill({ json: { type: "FeatureCollection", features: [], metadata: {} } }));
  await page.goto("/?view=map&layers=language-ranges&year=100");
  await expect(page.getByText("Nothing recorded here for 100 CE.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);
});
