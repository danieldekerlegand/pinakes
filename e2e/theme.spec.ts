import { expect, test } from "@playwright/test";

/** The theme belongs to the whole site, and a page keeps no colours of its own. */

const ground = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    let lightest = 0;
    for (const at of [[5, 5], [innerWidth - 5, 5], [5, innerHeight - 5]]) {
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
  const family = page.getByRole("button", { name: /^Uralic/ });
  await expect(family).toBeVisible({ timeout: 20_000 });
  await family.scrollIntoViewIfNeeded();
  const before = (await family.boundingBox())!;
  await family.click();
  await expect(family).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: /^Finnic/ })).toBeVisible();
  const after = (await family.boundingBox())!;
  expect([after.x, after.y]).toEqual([before.x, before.y]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the sea of every map is the theme's own when the theme is ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of ["/?view=map", "/entity/language/lat", "/hypotheses"]) {
      await page.goto(path);
      const sea = page.locator(".leaflet-container").first();
      await expect(sea).toBeVisible({ timeout: 20_000 });
      const [shown, wanted] = await sea.evaluate((el) => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.background = "var(--map-water)";
        return [getComputedStyle(el).backgroundColor, getComputedStyle(probe).backgroundColor];
      });
      expect(shown, path).toBe(wanted);
    }
  });
}
