import { expect, test, type Page } from "@playwright/test";

/** Names on regions: whole, or not there. */
const clipped = (page: Page) =>
  page.locator(".map-labels-svg textPath").evaluateAll((paths) =>
    (paths as SVGTextPathElement[])
      .filter((p) => {
        // A name may be redrawn between the two reads.
        const along = document.querySelector<SVGPathElement>(p.getAttribute("href")!.replace(/^#(.*)$/, (_, id) => `#${CSS.escape(id)}`));
        return along && p.getComputedTextLength() > along.getTotalLength();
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

for (const year of [100, 1500, 1900]) {
  test(`no two names share a place in ${year}`, async ({ page }) => {
    await page.goto(`/?view=map&layers=civilizations,language-ranges,archaeological-cultures&year=${year}`);
    await expect(page.locator(".map-labels-svg")).toBeAttached();
    let seen = 0;
    for (let zoom = 0; zoom < 4; zoom++) {
      await page.waitForTimeout(700);
      const names = await page.locator(".map-labels-svg text:not([fill=none])").evaluateAll((texts) =>
        texts.map((text) => {
          const { x, y, width, height } = text.getBoundingClientRect();
          return { name: text.textContent, x, y, width, height };
        }),
      );
      seen += names.length;
      // A curved name's box is a little roomier than its letters.
      const over = (a: number, aSize: number, b: number, bSize: number) =>
        Math.min(a + aSize, b + bSize) - Math.max(a, b) > 6;
      const clashes = names.flatMap((a, i) =>
        names
          .slice(i + 1)
          .filter((b) => over(a.x, a.width, b.x, b.width) && over(a.y, a.height, b.y, b.height))
          .map((b) => `${a.name} / ${b.name}`),
      );
      expect(clashes).toEqual([]);
      const ids = await page.locator(".map-labels-svg defs path").evaluateAll((paths) => paths.map((p) => p.id));
      expect(new Set(ids).size).toBe(ids.length);
      await page.getByRole("button", { name: "Zoom in" }).click();
    }
    expect(seen).toBeGreaterThan(5);
  });
}

test("a name stays on its region when the map is dragged", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await expect(page.locator(".leaflet-overlay-pane path.leaflet-interactive").first()).toBeAttached({ timeout: 30_000 });
  for (let zoom = 0; zoom < 2; zoom++) {
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(700);
  }
  const name = page.locator(".map-labels-svg text:not([fill=none])").first();
  const region = page.locator(".leaflet-overlay-pane path.leaflet-interactive").first();
  await expect(name).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(700);
  const apart = async () => {
    const [a, b] = [(await name.boundingBox())!, (await region.boundingBox())!];
    return { x: a.x - b.x, y: a.y - b.y, at: b.x };
  };
  const before = await apart();
  const box = (await page.locator(".leaflet-container").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 20, { steps: 6 });
  const during = await apart();
  await page.mouse.up();
  expect(Math.abs(during.at - before.at)).toBeGreaterThan(30);
  expect(Math.abs(during.x - before.x)).toBeLessThan(2);
  expect(Math.abs(during.y - before.y)).toBeLessThan(2);
});

test("a layer's names go when it is switched off", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  const names = page.locator(".map-labels-svg text");
  await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(500);
  }
  await expect(names.first()).toBeAttached({ timeout: 15_000 });
  await page.getByRole("button", { name: "Layers" }).click();
  await page.getByText("Civilizations", { exact: true }).last().click(); // the group
  await page.getByRole("checkbox", { name: "Civilizations" }).click();
  await expect(names).toHaveCount(0);
});
