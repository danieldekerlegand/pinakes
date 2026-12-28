import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SCREENS } from "./screens/screens";

/** What holds for every address: one main heading, nothing to scroll sideways, and nothing serious that axe finds. */
const ROUTES = [
  ...new Set(Object.values(SCREENS)), "/", "/explore", "/explore?ds=languages&viz=table",
  "/stories/nope", "/culture-profile/nope/report", "/entity/language/nope", "/collections/nope", "/shared/collection/nope", "/shared/quiz/nope",
];

/** What opens over a page. */
const OPENED: Record<string, [address: string, open: (page: Page) => Promise<unknown>]> = {
  "the layers of the map": ["/", (page) => page.getByRole("button", { name: "Layers", exact: true }).click()],
  "a link to suggest": ["/?view=lineage", async (page) => {
    await page.getByRole("button", { name: "Suggest a link" }).click();
    await page.getByRole("button", { name: /^From/ }).waitFor();
  }],
  "a picker of languages": ["/?panel=phonology", (page) => page.getByRole("button", { name: /^First language/ }).click()],
  "the search": ["/stories", async (page) => {
    await page.getByRole("button", { name: /^Search/ }).first().click();
    await page.getByRole("combobox").fill("latin");
    await page.getByRole("option").first().waitFor();
  }],
  "the filter by status": ["/?view=tree", (page) => page.getByRole("button", { name: /^Status/ }).click()],
  "what was here": ["/?view=map&layers=civilizations&year=1000", async (page) => {
    await page.locator(".leaflet-container").click({ button: "right", position: { x: 200, y: 330 } });
    await page.getByRole("button", { name: "What was here?" }).click();
    await page.getByRole("button", { name: "Close", exact: true }).waitFor();
  }],
  "a place found on the map": ["/?view=map", async (page) => {
    await page.getByRole("textbox", { name: "Find a place" }).fill("rome");
    await page.getByRole("listitem").filter({ hasText: /^Rome/ }).first().waitFor();
  }],
  "a record beside the map": ["/?view=map&layers=cuisines&year=1900&feature=cuisine:ethiopian", (page) => page.getByRole("dialog").waitFor()],
  "the ways to cite": ["/entity/civilization/roman_empire", (page) => page.getByRole("button", { name: "Cite this record" }).click()],
  "the collections of a record": ["/entity/language/lat", (page) => page.getByRole("button", { name: "Collect" }).click()],
  "a report on a language": ["/endangered-languages", (page) => page.getByText("Report news of a language").click()],
  "two years compared": ["/?view=map", async (page) => {
    await page.getByRole("button", { name: "Compare two years" }).click();
  }],
  "the tools of the map": ["/?view=map", (page) => page.getByRole("button", { name: "Tools", exact: true }).click()],
  "the bookmarks of the map": ["/?view=map", (page) => page.getByRole("button", { name: "Bookmarks", exact: true }).click()],
  "the base maps": ["/?view=map", (page) => page.getByRole("button", { name: "Base Map", exact: true }).click()],
  "how the years play": ["/?view=map", (page) => page.getByRole("button", { name: "Playback" }).click()],
  "the ways to export": ["/?view=tree", (page) => page.getByRole("button", { name: "Export", exact: true }).click()],
  "the code for another page": ["/?view=tree", async (page) => {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: "Put it on your own page" }).click();
    await page.getByRole("dialog").waitFor();
  }],
  "marks walked by keyboard": ["/?view=map&layers=civilizations&year=1000", async (page) => {
    await page.locator("path.leaflet-interactive").filter({ visible: true }).first().waitFor(); // the largest are first, and may lie off the screen
    await page.keyboard.press("n");
    await page.getByText("Enter to open, Esc to stop", { exact: true }).waitFor();
  }],
  "the menu": ["/", async (page) => { if (await page.getByRole("button", { name: "Show the menu" }).isVisible()) await page.getByRole("button", { name: "Show the menu" }).click(); }],
  "the menu of a page": ["/stories", (page) => page.getByRole("button", { name: "Show the menu" }).click()],
  "a round of the quiz": ["/quiz", (page) => page.getByRole("button", { name: "Start the quiz" }).click()],
};

const serious = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id, nodes }) => `${id}: ${nodes[0].html}`);

for (const [width, height] of [[390, 844], [1440, 900]]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`at ${width}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      for (const route of ROUTES) {
        test(`${route} fits and passes axe`, async ({ page }) => {
          await page.goto(route);
          await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1, { timeout: 20_000 });
          await expect(page.getByRole("main")).toHaveCount(1);
          // Until what it loads is there, there is little to find fault with
          await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
          expect(await serious(page)).toEqual([]);
        });
      }
      for (const [name, [address, open]] of Object.entries(OPENED)) {
        test(`${name}, opened, passes axe`, async ({ page }) => {
          await page.goto(address);
          await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
          await open(page);
          await page.waitForTimeout(400);
          expect(await serious(page)).toEqual([]);
        });
      }
    });
  }
}

for (const width of [390, 600, 640, 700, 768, 820, 900, 1024]) {
  test(`the whole header is in reach at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const address of ["/?panel=discover", "/stories"]) {
      await page.goto(address);
      await expect(page.getByRole("button", { name: /^Switch to/ })).toBeVisible();
      const reach = await page.getByRole("banner").locator("a:not(.skip-to-content), button").evaluateAll((all) => Math.max(...all.filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect().right)));
      expect(reach, address).toBeLessThanOrEqual(width);
    }
  });
}

test("Escape closes what is open, and not the page", async ({ page }) => {
  for (const [address, title] of [["/?panel=grammar", "How languages work"], ["/?panel=data-overview", "What the atlas holds"]]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
});

test("on a phone the menu takes the keyboard, and Escape closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?panel=grammar");
  await page.getByRole("button", { name: "Show the menu" }).click();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("[aria-label='Primary']"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "How languages work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show the menu" })).toBeFocused();
});

for (const locale of ["ar", "he", "de"]) {
  test(`a browser in ${locale} gets the same page`, async ({ browser }) => {
    const page = await browser.newPage({ locale, viewport: { width: 390, height: 844 } });
    for (const address of ["/", "/stories", "/entity/language/lat"]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1, { timeout: 20_000 });
      expect(await page.evaluate(() => [document.documentElement.lang, document.documentElement.scrollWidth - innerWidth])).toEqual(["en", 0]);
    }
    await page.close();
  });
}
