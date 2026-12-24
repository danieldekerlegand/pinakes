import { expect, test } from "@playwright/test";

/** Records point at languages by id; people read names. */
test("a cuisine's popup names its languages", async ({ page, request }) => {
  const { cuisines } = await (await request.get("/api/cuisines")).json();
  const languages = await (await request.get("/api/languages")).json();
  const names = new Map<string, string>(languages.map((l: any) => [l.id, l.name]));
  const known = (cuisine: any) => cuisine.associatedLanguageIds.slice(0, 3).filter((id: string) => names.has(id));
  const cuisine = cuisines.find((c: any) => c.coordinates && known(c).length > 0);

  // The real record alone, so that the one mark on the map is its own.
  await page.route("**/api/cuisines*", (route) => route.fulfill({ json: { cuisines: [cuisine], count: 1 } }));
  await page.goto("/?view=map&layers=cuisines&year=2020");
  const mark = page.locator(".leaflet-overlay-pane path.leaflet-interactive");
  await expect(mark).toHaveCount(1, { timeout: 20_000 });
  await mark.dispatchEvent("click");
  await expect(page.locator(".leaflet-popup-content")).toContainText(names.get(known(cuisine)[0])!, { timeout: 20_000 });
});
