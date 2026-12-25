import { expect, test } from "@playwright/test";
import { DEFAULT_LAYER_CONFIGS } from "../web/src/lib/visualization/geospatial-types";

/** Every layer the map offers opens over the real corpus without breaking the page. */
for (const { id, name } of DEFAULT_LAYER_CONFIGS) {
  test(`the ${name} layer opens`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?view=map&layers=${id}&year=1000`);
    // A layer that joins two responses can break when the second one lands.
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText(/^Could not load/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

/** Which response holds each feature type, and the layer that draws it. */
const PANELS: [type: string, layer: string, endpoint: string][] = [
  ["language-range", "language-ranges", "/api/map/language-ranges"],
  ["language-range", "language-range-polygons", "/api/map/language-range-polygons"],
  ["archaeological-site", "archaeological-sites", "/api/map/archaeological-sites"],
  ["archaeological-culture", "archaeological-cultures", "/api/map/archaeological-cultures"],
  ["civilization", "civilizations", "/api/map/civilizations"],
  ["route", "routes", "/api/map/routes"],
  ["cuisine", "cuisines", "/api/cuisines"],
  ["music", "music", "/api/music-traditions"],
  ["dance", "dance", "/api/dance-traditions"],
  ["religion", "religions", "/api/religions"],
  ["battle", "battles", "/api/battles"],
  ["deity", "mythology", "/api/deities"],
  ["haplogroup", "haplogroups", "/api/haplogroups"],
  ["foodway-event", "foodway-events", "/api/foodway-events"],
  ["kinship-system", "kinship-systems", "/api/kinship-systems"],
  ["architectural-style", "architectural-styles", "/api/architectural-styles"],
  ["ingredient-origin", "ingredient-origins", "/api/ingredient-origins"],
  ["cooking-technique", "cooking-techniques", "/api/cooking-techniques"],
  ["urheimat-hypothesis", "urheimat-hypotheses", "/api/urheimat-hypotheses"],
];

for (const [type, layer, endpoint] of PANELS) {
  test(`the ${type} panel on ${layer} describes a real record`, async ({ page, request }) => {
    const body = await (await request.get(endpoint, { maxRetries: 2 })).json();
    const records = Object.values(body).find(Array.isArray) as any[];
    // Kinship systems take their place from their languages.
    const placed = records.filter((r) => r.geometry ?? r.coordinates ?? r.originCoordinates ?? r.proposedCoordinates);
    const undated = placed.find((r) => r.properties?.timePeriod && r.properties.timePeriod.start === null);

    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const record of [placed[0] ?? records[0], undated].filter(Boolean)) {
      const id = record.properties?.languageId ?? record.id;
      // The map holds only what its year does.
      const year = record.properties?.timePeriod?.start ?? record.timeOrigin ?? 2000;
      await page.goto(`/?view=map&layers=${layer}&year=${year}&feature=${type}:${encodeURIComponent(id)}`);
      const title = record.properties?.name ?? record.properties?.languageName ?? record.hypothesisName ?? record.name ?? record.systemType;
      const panel = page.getByRole("dialog");
      await expect(panel).toContainText(title, { timeout: 20_000 });
      await page.waitForLoadState("networkidle");
      await expect(panel).not.toContainText(/undefined|NaN|null|\[object/);
    }
    expect(errors).toEqual([]);
  });
}

test("a route opens its popup, and its details in place of the popup", async ({ page }) => {
  await page.goto("/?view=map&layers=routes&year=1000");
  const line = page.locator(".leaflet-overlay-pane path.leaflet-interactive").first();
  await expect(line).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(1_000); // the layers settle
  const at = await page.locator(".leaflet-overlay-pane path.leaflet-interactive").evaluateAll((lines) => {
    for (const el of lines as SVGPathElement[]) {
      const { x, y } = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()!);
      if (document.elementFromPoint(x, y) === el) return { x, y };
    }
  });
  await page.mouse.click(at!.x, at!.y);
  const popup = page.locator(".leaflet-popup");
  await expect(popup).toContainText("Route Type:");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await popup.getByRole("button", { name: "View Details" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(popup).toHaveCount(0);
});

for (const [width, height] of [[1440, 900], [1100, 720], [390, 844]]) {
  test(`no map control covers another at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=map&layers=civilizations,routes,urheimat-hypotheses&year=1000");
    await expect(page.locator(".leaflet-overlay-pane path").first()).toBeAttached({ timeout: 30_000 });
    const covered = () => page.locator(".map-controls, .leaflet-control-zoom").evaluateAll((bars) =>
      bars.flatMap((bar) => [...bar.querySelectorAll<HTMLElement>("button, input, a")]).filter((el) => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        if (!el.checkVisibility({ visibilityProperty: true })) return false;
        for (let box = el.closest(".overflow-y-auto"); box; box = box.parentElement!.closest(".overflow-y-auto")) {
          const { top, bottom } = box.getBoundingClientRect();
          if (y + h / 2 < top || y + h / 2 > bottom) return false; // scrolled past
        }
        const top = document.elementFromPoint(x + w / 2, y + h / 2);
        return w > 0 && !(top && (el.contains(top) || top.contains(el)));
      }).map((el) => el.title || el.textContent || el.tagName));
    await expect.poll(covered).toEqual([]);
    // The Urheimat layer is one of the tools, so they are all in view.
    // Each panel opens inside the window with every control of its own in reach
    for (const name of ["Bookmarks", "Base Map", "Legend", "What-If", "Urheimat", "What-If Trade"]) {
      await page.locator(".map-controls").getByRole("button", { name, exact: true }).click();
      const panel = page.getByRole("dialog");
      await expect(panel).toBeInViewport({ ratio: 1 });
      const hidden = () => panel.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button, input")].filter((b) => {
        const { x, y, width: w, height: h } = b.getBoundingClientRect();
        const { top, bottom } = b.closest(".overflow-y-auto")?.getBoundingClientRect() ?? el.getBoundingClientRect();
        if (y + h / 2 < top || y + h / 2 > bottom) return false; // scrolled past
        return !b.contains(document.elementFromPoint(x + w / 2, y + h / 2));
      }).map((b) => b.textContent));
      await expect.poll(hidden, name).toEqual([]);
      await panel.getByRole("button", { name: /^Close / }).click();
      await expect(panel).toHaveCount(0);
      await expect.poll(covered).toEqual([]);
    }
    // The two that open down the side take turns there
    const inWindow = (name: string) => expect(page.locator(".map-panel").filter({ hasText: name })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    await inWindow("Map Layers");
    await expect.poll(covered).toEqual([]);
    await page.getByRole("button", { name: "Tours", exact: true }).click();
    await inWindow("Historical Tours");
    await expect(page.locator(".map-panel")).toHaveCount(1);
    await expect.poll(covered).toEqual([]);
    await page.locator(".map-panel").getByRole("button", { name: /close/i }).first().click();
    // Folded, open, and giving way to the layers
    const compare = page.getByRole("button", { name: "Toggle split-screen time comparison" });
    await compare.click();
    await expect.poll(covered).toEqual([]);
    const options = page.getByRole("button", { name: "Comparison options" });
    if (await options.getAttribute("aria-expanded") === "false") await options.click();
    await inWindow("Map Comparison");
    await expect.poll(covered).toEqual([]);
    await options.click();
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    await inWindow("Map Layers");
    await expect.poll(covered).toEqual([]);
  });
}

test("a clicked settlement keeps its popup", async ({ page }) => {
  await page.goto("/?view=map&layers=settlements&year=100");
  const dots = page.locator(".leaflet-overlay-pane path.leaflet-interactive");
  await expect(dots.first()).toBeAttached({ timeout: 30_000 });
  await dots.first().dispatchEvent("click");
  await page.waitForTimeout(1_000);
  await expect(page.locator(".leaflet-popup, [role=dialog]").first()).toBeVisible();
});
