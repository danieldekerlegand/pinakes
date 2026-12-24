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
