import { expect, test } from "@playwright/test";

/** The theme belongs to the whole site, and a page keeps no colours of its own. */

const ground = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    let lightest = 0;
    for (const at of [[5, 5], [innerWidth - 5, 5], [innerWidth / 2, innerHeight - 5]]) {
      let el = document.elementFromPoint(at[0], at[1]);
      if (el === document.documentElement) el = document.body; // below a short page its ground carries on
      while (el && getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)") el = el.parentElement;
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      canvas.fillStyle = el ? getComputedStyle(el).backgroundColor : "white";
      canvas.fillRect(0, 0, 1, 1);
      lightest = Math.max(lightest, ...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }
    return lightest;
  });

for (const path of ["/", "/explore", "/quiz", "/stories", "/entity/language/lat", "/word-etymology", "/text-analyzer", "/no-such-page"]) {
  test(`${path} is dark for a reader whose system is dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect.poll(() => ground(page)).toBeLessThan(60);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => ground(page)).toBeGreaterThan(200);
  });
}

test("the reader's own choice holds on other pages and over the system's", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect.poll(() => ground(page)).toBeLessThan(60);
  await page.goto("/stories");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect.poll(() => ground(page)).toBeLessThan(60);
});

test("a family opened in the tree stays where it was clicked", async ({ page }) => {
  await page.goto("/?view=tree");
  const family = page.locator("svg .node").filter({ hasText: /Algic/ }).first();
  await expect(family).toBeVisible({ timeout: 20_000 });
  const place = async () => (await family.locator("circle").boundingBox({ timeout: 1_000 }).catch(() => null)) ?? { x: NaN, y: NaN };
  await expect.poll(async () => (await place()).x).toBeGreaterThan(0);
  const before = await place();
  const rows = await page.locator("svg .node").count();
  await family.click();
  await expect.poll(() => page.locator("svg .node").count()).toBeGreaterThan(rows);
  await expect.poll(async () => Math.abs((await place()).x - before.x)).toBeLessThan(2);
  await expect.poll(async () => Math.abs((await place()).y - before.y)).toBeLessThan(2);
  // The pointer still rests on the family, and nothing is drawn again for that
  await family.evaluate((el) => (el.dataset.kept = "yes"));
  await page.mouse.move(before.x + 3, before.y + 3);
  await page.waitForTimeout(500);
  await expect(family).toHaveAttribute("data-kept", "yes");
  // Lines join a family to its members, and nothing to the root that is not drawn
  expect(await page.locator("svg path.link").count()).toBeLessThan(rows);
});
