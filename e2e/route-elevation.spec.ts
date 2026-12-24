import { test, expect, type Page } from "@playwright/test";

/**
 * A route's popup says what its drawn line crosses and how high it climbs. The
 * coastline ships with the app; elevation comes from public terrain tiles, stubbed
 * here so the run needs no network. When they cannot be read the popup must say so,
 * never show a guess.
 */

const TILES = "**/elevation-tiles-prod/**";

/** Show only the corpus' real Silk Road, then click it on its longest drawn stretch. */
async function openSilkRoad(page: Page) {
  await page.route("**/api/map/routes*", async (route) => {
    const response = await route.fetch();
    const routes = await response.json();
    routes.features = routes.features.filter(
      (f: { properties: { name: string } }) => f.properties.name === "Silk Road",
    );
    expect(routes.features).toHaveLength(1);
    await route.fulfill({ response, json: routes });
  });
  await page.goto("/?view=map&layers=routes&year=1000&lat=38&lng=70&zoom=4");

  // Clicking the element's centre would miss: a line rarely crosses the middle of its box.
  const popup = page.locator(".leaflet-popup");
  await expect(async () => {
    const [x, y] = await page
      .locator(".leaflet-overlay-pane path.leaflet-interactive")
      .evaluateAll((els) => {
        const length = (el: SVGPathElement) => el.getTotalLength();
        const line = (els as SVGPathElement[]).sort((a, b) => length(b) - length(a))[0];
        const at = line.getPointAtLength(length(line) / 2);
        const { x, y } = new DOMPoint(at.x, at.y).matrixTransform(line.getScreenCTM()!);
        return [x, y];
      });
    await page.mouse.click(x, y);
    await expect(popup).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  return popup;
}

/** A 256 x 256 terrain tile that is 1,000 m everywhere. */
async function flatTile(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const value = 32768 + 1000;
    ctx.fillStyle = `rgb(${value >> 8}, ${value & 255}, 0)`;
    ctx.fillRect(0, 0, 256, 256);
    return canvas.toDataURL("image/png");
  });
  return Buffer.from(url.split(",")[1], "base64");
}

test.describe("route popup", () => {
  test("reports elevation read from the terrain tiles", async ({ page }) => {
    const body = await flatTile(page);
    await page.route(TILES, (route) =>
      route.fulfill({
        body,
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    const popup = await openSilkRoad(page);
    await expect(popup.getByText(/^Land( \d+%, water \d+%)?$/)).toBeVisible();
    await expect(popup.getByText("Highest 1,000 m")).toBeVisible();
    await expect(popup.getByText(/Natural Earth/)).toBeVisible();
  });

  test("says so when elevation cannot be read", async ({ page }) => {
    await page.route(TILES, (route) => route.abort());
    const popup = await openSilkRoad(page);
    await expect(popup.getByText("Elevation data could not be loaded.")).toBeVisible();
    await expect(popup.getByText(/Highest/)).toHaveCount(0);
  });

  test("says so when the coastline cannot be read", async ({ page }) => {
    await page.route("**/land-110m*", (route) => route.abort());
    const popup = await openSilkRoad(page);
    await expect(popup.getByText(/The coastline could not be loaded/)).toBeVisible();
    await expect(popup.getByText("Drawn line crosses:")).toHaveCount(0);
  });
});
