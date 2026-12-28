import { expect, test } from "@playwright/test";
import { FIRST_STEP, SCREENS } from "./screens/screens";

/** Every list the service gives comes back empty. A screen must say that nothing is there, and not wait for it for ever or stay blank. */

/** The same answer with nothing in any of its lists */
const emptied = (value: unknown): unknown => {
  if (Array.isArray(value)) return [];
  if (typeof value === "number") return value;
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, emptied(each)])) : value;
};
/** What still has something to say when every list is empty */
const NO_LIST = new Set([
  "not-found", "shared-quiz",
  "ai-review", // its draft is answered by the test itself
  "culture-report", "ancestry", // one record, told without its lists
  "collections", "collections-list", // says how to begin one
]);

for (const [name, address] of Object.entries(SCREENS)) {
  if (NO_LIST.has(name)) continue;
  test(`${name} says so when nothing is on record`, async ({ page }) => {
    await page.route("**/api/**", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch().catch(() => null);
      if (!response) return;
      const body = await response.json().catch(() => null);
      return body && response.ok() ? route.fulfill({ response, json: emptied(body) }) : route.fulfill({ response });
    });
    await page.goto(address);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(1_500);
    const main = page.locator("main").first();
    const text = (await main.innerText()).replace(/\s+/g, " ");
    await expect(page.getByRole("status", { name: /loading/i })).toHaveCount(0);
    expect(text).not.toMatch(/Loading/);
    expect(text).not.toMatch(/\b0 (records|languages|cultures) in|All 0|NaN|undefined|Infinity/);
    expect(text).toMatch(/\bno(ne|thing)?\b|not (yet|been|recorded|on record)|empty/i);
  });
}
