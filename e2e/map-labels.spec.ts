import { expect, test, type Page } from "@playwright/test";

/** Names on regions: whole, or not there. */
const clipped = (page: Page) =>
  page.locator(".map-labels-svg textPath").evaluateAll((paths) =>
    (paths as SVGTextPathElement[])
      .filter((p) => {
        const along = document.querySelector<SVGPathElement>(p.getAttribute("href")!.replace(/^#(.*)$/, (_, id) => `#${CSS.escape(id)}`))!;
        return p.getComputedTextLength() > along.getTotalLength();
      })
      .map((p) => p.textContent),
  );

test("a region's name is whole at every zoom", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations,language-ranges&year=1000");
  const names = page.locator(".map-labels-svg textPath");
  await page.locator(".leaflet-container").focus();
  let seen = 0;
  for (let zoom = 0; zoom < 4; zoom++) {
    await page.waitForTimeout(700);
    expect(await clipped(page)).toEqual([]);
    seen += await names.count();
    await page.getByRole("button", { name: "Zoom in" }).click();
  }
  expect(seen).toBeGreaterThan(0);
});
