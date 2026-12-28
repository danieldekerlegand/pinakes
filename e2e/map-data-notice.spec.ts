import { expect, test } from "@playwright/test";

/** An unreadable or empty layer must never be filled with invented features. */
const RANGES = "**/api/map/language-ranges*";
const marks = ".leaflet-overlay-pane path.leaflet-interactive";

test("a layer that cannot be read says so, and loads on a second try", async ({ page }) => {
  let broken = true;
  await page.route(RANGES, (route) => (broken ? route.fulfill({ status: 500, body: "{}" }) : route.fallback()));
  await page.goto("/?view=map&layers=language-ranges&year=100");

  const notice = page.getByRole("alert").filter({ hasText: "Could not load Language Areas, Roughly Drawn." });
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

for (const [layer, year] of [["battles", -9000], ["urheimat-hypotheses", 2000]] as const) {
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
  await expect(page.getByRole("group", { name: "Point of view" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByText("Nothing recorded here", { exact: false })).toHaveCount(0);
});

test("a view with every mark off screen says so", async ({ page }) => {
  await page.goto("/?view=map&layers=battles&year=1000");
  await expect(page.locator(".leaflet-marker-icon, " + marks).first()).toBeAttached({ timeout: 20_000 });
  const map = page.locator(".leaflet-container");
  const box = (await map.boundingBox())!;
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(box.x + 150, box.y + 380);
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
  // The dots need only their places, so the map is there; the page says what is missing
  await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("alert").filter({ hasText: "all languages have one color" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-page-status]")).toHaveText("");
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(page.getByText("Indo-European").first()).toBeVisible({ timeout: 20_000 });
});

test("the civilization timeline draws only dated civilizations", async ({ page, request }) => {
  const { features } = await (await request.get("/api/map/civilizations")).json();
  const dated = features.filter((f: any) => f.properties.timePeriod.start !== null).length;
  expect(dated).toBeLessThan(features.length);
  await page.goto("/civilization-timeline");
  await expect(page.getByText(`${dated} civilizations, and ${features.length - dated} more with no recorded date.`)).toBeVisible({ timeout: 20_000 });
});

test("an empty layer is reported as empty", async ({ page }) => {
  await page.route(RANGES, (route) => route.fulfill({ json: { type: "FeatureCollection", features: [], metadata: {} } }));
  await page.goto("/?view=map&layers=language-ranges&year=100");
  await expect(page.getByText("Nothing recorded here for 100 CE.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(marks)).toHaveCount(0);
});

test("the 3D map says so when every mark is off screen", async ({ page }) => {
  await page.goto("/?view=map-3d&layers=civilizations&year=1000");
  await expect(page.getByRole("group", { name: "Point of view" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  const notice = page.getByText("Nothing recorded here", { exact: false });
  await expect(notice).toHaveCount(0);
  const box = (await page.locator("#deckgl-wrapper, .deckgl-overlay, canvas").first().boundingBox())!;
  // Zoom in on the open Atlantic.
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -300);
  await expect(notice).toBeVisible();
});

test("the 3D map's labels never print a missing year", async ({ page }) => {
  await page.goto("/?view=map-3d&layers=archaeological-cultures&year=1000");
  await expect(page.getByRole("group", { name: "Point of view" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  const box = (await page.locator("canvas").first().boundingBox())!;
  const tip = page.locator(".deck-tooltip");
  let read = 0;
  for (let x = 0.3; x < 0.85 && read < 5; x += 0.02) {
    for (let y = 0.3; y < 0.6 && read < 5; y += 0.03) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      if (!(await tip.isVisible())) continue;
      read += 1;
      expect(await tip.innerText()).not.toMatch(/null|undefined|NaN/);
    }
  }
  expect(read).toBeGreaterThan(0);
});

test("the density heatmap alone asks for another layer", async ({ page }) => {
  await page.goto("/?view=map&layers=density-heatmap&year=1000");
  await expect(page.getByText("Turn one on to see it", { exact: false })).toBeVisible({ timeout: 20_000 });
});

test("an address naming no known layer opens the usual map", async ({ page }) => {
  await page.goto("/?view=map&layers=bogus&year=2020");
  await expect(page.getByText(/[1-9]\d{3} markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
});

test("the 3D map stays while a layer loads", async ({ page }) => {
  await page.route("**/api/map/language-ranges*", async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  await page.goto("/?view=map-3d&layers=civilizations&year=1000");
  await expect(page.getByRole("group", { name: "Point of view" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 20_000 });
  const canvas = page.locator("#deckgl-overlay");
  await canvas.evaluate((el) => (el.dataset.kept = "yes"));
  await page.getByRole("button", { name: "Layers" }).click();
  await page.getByText("Language Areas, Roughly Drawn", { exact: true }).click();
  await expect(page.getByText("Loading map data...")).toBeVisible();
  await expect(canvas).toHaveAttribute("data-kept", "yes");
  await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-kept", "yes");
});

test("the 3D map's labels give the records served", async ({ page, request }) => {
  test.slow(); // each move is answered by drawing in software where there is no graphics card
  const { features } = await (await request.get("/api/map/civilizations")).json();
  const names = new Map<string, any[]>();
  for (const { properties } of features) names.set(properties.name, [...(names.get(properties.name) ?? []), properties]);
  await page.goto("/?view=map-3d&layers=civilizations&year=1000");
  await expect(page.getByRole("group", { name: "Point of view" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  const box = (await page.locator("canvas").first().boundingBox())!;
  const tip = page.locator(".deck-tooltip");
  const read = new Set<string>();
  for (let x = 0.3; x < 0.85 && read.size < 3; x += 0.05) {
    for (let y = 0.3; y < 0.6 && read.size < 3; y += 0.05) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      if (!(await tip.isVisible())) continue;
      const [name, ...rest] = (await tip.innerText()).split("\n").map((line) => line.trim()).filter(Boolean);
      expect(names.has(name), name).toBe(true);
      const alive = names.get(name)!.filter((r) => r.timePeriod.start <= 1000 && (r.timePeriod.end ?? 1000) >= 1000);
      expect(alive.length, `${name} in 1000`).toBeGreaterThan(0);
      // The date line is one record's own, year for year
      const say = (year: number) => (year < 0 ? `${-year} BCE` : `${year} CE`);
      expect(alive.some((r) => {
        const { start, end } = r.timePeriod;
        return rest.some((line) => line.includes(say(start)) && (end === null || line.includes(say(end))));
      }), `${name}: ${rest.join(" | ")}`).toBe(true);
      const pop = rest.find((line) => line.startsWith("Pop: "));
      if (pop) expect(alive.map((r) => `Pop: ${r.population?.toLocaleString("en-US")}`)).toContain(pop);
      read.add(name);
    }
  }
  expect(read.size).toBeGreaterThan(1);
});
