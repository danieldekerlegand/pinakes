import { expect, test } from "@playwright/test";
import { SCREENS } from "./screens/screens";

/** Screens that need nothing from the service to be of use, and why. */
const STANDS_ALONE: Record<string, string> = {
  "advanced-tools": "says itself that its graph is offline",
  contribute: "a form",
  "not-found": "links only",
  quiz: "its first screen is a choice; the questions come after",
};

test.use({ serviceWorkers: "block" });

for (const [name, path] of Object.entries(SCREENS).filter(([name]) => !(name in STANDS_ALONE))) {
  test(`${name} says so when the service fails, and can ask again`, async ({ page }) => {
    await page.route("**/api/**", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Try again" }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/could not/i).first()).toBeVisible();
  });

  test(`${name} says that it is loading`, async ({ page }) => {
    await page.route("**/api/**", () => {});
    await page.goto(path);
    await expect(page.locator("main, #root").getByRole("status").first()).toBeAttached({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await expect(page.locator("main, #root").getByRole("status").first()).toBeAttached();
  });
}
