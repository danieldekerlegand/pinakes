import { expect, test } from "@playwright/test";
import { SCREENS } from "./screens/screens";

/** Screens that need nothing from the service to be of use, and why. */
const STANDS_ALONE: Record<string, string> = {
  "advanced-tools": "says itself that its graph is offline",
  contribute: "a form",
  "not-found": "links only",
  "shared-quiz": "its address holds the score",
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

test("a page whose script does not arrive says so under the site's own header", async ({ page }) => {
  await page.route(/\/assets\/(stories|word-comparison)-.*\.js/, (route) => route.abort());
  await page.goto("/stories");
  await expect(page.getByRole("heading", { name: "This page could not be shown" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Quiz" }).click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/could not/);
  await page.goto("/?panel=comparison");
  await expect(page.getByRole("heading", { name: "This page could not be shown" })).toBeVisible({ timeout: 20_000 });
});

test("the front page keeps the site's header when its own script does not arrive", async ({ page }) => {
  await page.route(/\/assets\/dashboard-.*\.js/, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "This page could not be shown" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Site" })).toBeVisible();
});

test("asking again for the words asks for whatever failed", async ({ page }) => {
  let down = true;
  await page.route("**/api/**/available-languages*", (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  await page.goto("/?panel=comparison");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  down = false;
  await again.click();
  await expect(again).toHaveCount(0);
});

for (const path of ["/?panel=grammar", "/?panel=phonology", "/?panel=verbs", "/ancestry", "/word-etymology?word=sugar"]) {
  test(`${path} says that names are missing when only the languages fail`, async ({ page }) => {
    let down = true;
    await page.route(/\/api\/languages$/, (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.continue()));
    await page.goto(path);
    const notice = page.getByRole("alert").filter({ hasText: "could not be loaded" });
    await expect(notice).toBeVisible({ timeout: 20_000 });
    down = false;
    await notice.getByRole("button", { name: "Try again" }).click();
    await expect(notice).toHaveCount(0);
  });
}

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });
  test("what was opened once opens again without a connection", async ({ page, context }) => {
    await page.goto("/stories");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("pinakes-build")), { timeout: 20_000 }).not.toBeNull();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Stories" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Stories" })).toBeVisible();
    await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Quiz" }).click();
    await expect(page.getByText("You are offline", { exact: false })).toBeVisible();
  });
});
