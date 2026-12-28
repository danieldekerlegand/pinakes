import { expect, test, type Page } from "@playwright/test";
import { SCREENS } from "./screens/screens";

/**
 * A screen is made from several answers. Without any one of them it must say so and offer to ask
 * again, and while one is still to come it must say that it is loading: what is left would
 * otherwise pass for all there is.
 */
const NEEDLESS: [RegExp, string][] = [
  [/\/api\/scraping-jobs/, "a strip that shows only while a job runs"],
  [/\/api\/contributions\/entity\//, "who has added to a record, which most often is nobody"],
];

const isNeeded = (url: string) => !NEEDLESS.some(([pattern]) => pattern.test(url));
const without = (url: string) => { const { pathname, search } = new URL(url); return pathname + search; };

async function asksFor(page: Page, address: string): Promise<string[]> {
  const asked = new Set<string>();
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/") && isNeeded(request.url())) asked.add(without(request.url())); });
  await page.goto(address);
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  page.removeAllListeners("request");
  return [...asked];
}

test.use({ serviceWorkers: "block" });

for (const [name, address] of Object.entries(SCREENS)) {
  test(`${name} owns up to each part that fails or is slow`, async ({ page, context }) => {
    test.setTimeout(600_000);
    const asked = await asksFor(page, address);
    for (const url of asked) {
      for (const how of ["fails", "is slow"]) {
        const one = await context.newPage();
        let met = false;
        await one.route((each) => without(each.href) === url, (route) => { met = true; return how === "fails" ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : undefined; });
        await one.goto(address);
        await expect.poll(() => met, { timeout: 15_000 }).toBe(true);
        const sign = how === "fails" ? one.getByRole("button", { name: "Try again" }) : one.getByRole("status").and(one.locator("[aria-label*='oading' i], [aria-label^='Working'], [aria-label^='Counting'], [aria-label^='Looking'], [aria-label^='Drawing']")).or(one.getByRole("status").filter({ hasText: /loading|counting/i }));
        await expect.soft(sign.first(), `${url} ${how}`).toBeAttached({ timeout: 8_000 });
        if (how === "fails") await expect.soft(one.locator("h1"), `the title, when ${url} ${how}`).toHaveCount(1);
        await one.close();
      }
    }
  });
}

test("a list of stewards that fails is not taken for an empty one", async ({ page }) => {
  await page.route("**/api/stewardship", (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto("/contribute");
  await page.getByText("Look after", { exact: false }).first().click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByText("No subject has anyone yet.")).toHaveCount(0);
});

for (const address of ["/collections/abc", "/shared/collection/abc"]) {
  test(`${address} that fails is not said to be deleted`, async ({ page }) => {
    await page.route("**/api/collections/**", (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto(address);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByText("There is no such collection")).toHaveCount(0);
  });
}
