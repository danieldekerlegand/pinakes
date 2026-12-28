import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** What holds for every route: one main heading, nothing to scroll sideways, and nothing serious that axe finds. */
const PANELS = ["phonology", "grammar", "writing", "verbs", "word-etymology", "comparison", "distance", "text-analyzer", "correlation", "explore", "data-overview", "discover"];
const ROUTES = [
  "/", "/?view=map-3d&layers=civilizations&year=100", "/?view=tree", "/?view=network", "/?view=timeline",
  ...PANELS.map((panel) => `/?panel=${panel}`),
  "/explore", "/explore?ds=languages&viz=table", "/embed", "/stories", "/quiz", "/scraper", "/civilization-timeline", "/mesopotamia", "/culture-profile/cp-roman/report",
  "/entity/language/eng", "/advanced-tools", "/collections", "/ai-review", "/ancestry", "/hypotheses", "/around", "/contribute", "/immersive",
  "/endangered-languages", "/living-dataset", "/no-such-page", "/stories/nope", "/culture-profile/nope/report",
];

// Each on a phone in one theme and a desktop in the other: between them, every rule of either is met by most screens
for (const [width, height, colorScheme] of [[390, 844, "dark"], [1440, 900, "light"]] as const) {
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
        const { violations } = await new AxeBuilder({ page }).exclude(".leaflet-container").analyze();
        expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
      });
    }
  });
}
