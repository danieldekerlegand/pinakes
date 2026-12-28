import { expect, test } from "@playwright/test";

test("a pair of languages shows which sounds answer to which, and in which words", async ({ page, request }) => {
  const found = await (await request.get("/api/linguistic-distance/shared/eng/deu")).json();
  await page.goto("/?panel=distance");
  const shared = page.getByTestId("shared-words");
  await expect(shared.getByTestId("shared-lead")).toContainText(`${found.related.length} of ${found.compared.toLocaleString("en")}`);
  await shared.getByRole("button", { name: /^t answers to ts/ }).click();
  await expect(shared.getByRole("heading", { name: /words where English t is German ts/ })).toBeVisible();
  await shared.getByRole("button", { name: /^Show all/ }).click();
  await expect(shared.getByText("ten · zehn")).toBeVisible();
  await shared.getByRole("button", { name: "See every word they share" }).click();
  await shared.getByRole("button", { name: /^Show all/ }).click();
  await expect(shared.getByRole("listitem").filter({ has: page.getByRole("table") })).toHaveCount(found.related.length);
});

test("a near language and a square of the table lead to what they share", async ({ page }) => {
  await page.goto("/?panel=distance");
  await page.getByTestId("nearest").getByRole("button").nth(1).click();
  await expect(page.locator("#shared-title")).toContainText("What English and");
  await page.getByTestId("distance-grid").getByRole("button", { name: /^French and Italian/ }).click();
  await expect(page.locator("#shared-title")).toHaveText("What French and Italian share");
  await expect(page.locator("#shared-title")).toBeInViewport();
  await expect(page.getByTestId("shared-lead")).toContainText("fit one another");
  // The pair is in the address
  await page.reload();
  await expect(page.locator("#shared-title")).toHaveText("What French and Italian share");
});

test("two languages with nothing in common are told so, at 390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?panel=distance");
  await page.getByRole("button", { name: /^Second language/ }).click();
  await page.getByPlaceholder("Find a language").fill("Mandarin");
  await page.getByRole("option", { name: /Mandarin/ }).first().click();
  await expect(page.getByTestId("shared-lead")).toContainText("hardly more words than chance", { timeout: 20_000 });
  expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll("#shared li")].map((el) => el.getBoundingClientRect().right)))).toBeLessThanOrEqual(390);
});
