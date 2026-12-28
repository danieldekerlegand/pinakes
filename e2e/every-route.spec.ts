import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeQuizResult } from "../web/src/lib/quiz-share";
import { SCREENS } from "./screens/screens";

/** What holds for every address: one main heading, nothing to scroll sideways, and nothing serious that axe finds. */
const ROUTES = [
  ...Object.values(SCREENS), "/", "/explore", "/explore?ds=languages&viz=table",
  "/stories/nope", "/culture-profile/nope/report", "/entity/language/nope", "/collections/nope", "/shared/collection/nope", "/shared/quiz/nope",
  `/shared/quiz/${encodeQuizResult({ category: "mixed", difficulty: "medium", correct: 7, total: 10 })}`,
];

/** What opens over a page. */
const OPENED: Record<string, [address: string, open: (page: Page) => Promise<unknown>]> = {
  "the layers of the map": ["/", (page) => page.getByRole("button", { name: "Layers", exact: true }).click()],
  "a picker of languages": ["/?panel=phonology", (page) => page.getByRole("button", { name: /^First language/ }).click()],
  "the search": ["/stories", async (page) => {
    await page.getByRole("button", { name: /^Search/ }).first().click();
    await page.getByRole("combobox").fill("latin");
    await page.getByRole("option").first().waitFor();
  }],
  "the filter by status": ["/?view=tree", (page) => page.getByRole("button", { name: /^Status/ }).click()],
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
