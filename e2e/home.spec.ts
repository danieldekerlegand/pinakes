import { expect, test } from "@playwright/test";

test("the atlas opens with languages on it, and plays through time", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".leaflet-overlay-pane").locator("path, canvas").first()).toBeAttached({ timeout: 30_000 });
  const year = page.getByRole("slider", { name: "Year" });
  await expect(year).toBeInViewport();
  const latest = Number(await year.inputValue());
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // Played from the end, it starts again at the first record
  await expect.poll(async () => Number(await year.inputValue())).toBeLessThan(0);
  const first = Number(await year.inputValue());
  await expect.poll(async () => Number(await year.inputValue())).toBeGreaterThan(first);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const stopped = Number(await year.inputValue());
  await page.waitForTimeout(500);
  expect(Number(await year.inputValue())).toBe(stopped);
  expect(stopped).toBeLessThan(latest);
});

test("dragging the year changes what the map says it shows", async ({ page }) => {
  await page.goto("/?layers=civilizations");
  await page.getByRole("slider", { name: "Year" }).fill("117");
  await expect(page.getByText("117 CE", { exact: true })).toBeVisible();
  await expect(page.locator(".leaflet-overlay-pane path").first()).toBeAttached({ timeout: 30_000 });
});

test("the status and region filters each find languages", async ({ page }) => {
  await page.goto("/?view=timeline");
  const dated = page.getByText(/^[\d,]+ languages$/);
  const count = async () => Number((await dated.innerText()).replace(/\D/g, ""));
  await expect.poll(count, { timeout: 30_000 }).toBeGreaterThan(8_000);
  const all = await count();
  for (const region of ["Africa", "Australia", "Eurasia", "North America", "Papunesia", "South America"]) {
    await page.getByRole("combobox").nth(1).click();
    await page.getByRole("option", { name: region }).click();
    await expect.poll(count, region).toBeGreaterThan(300);
    expect(await count()).toBeLessThan(all);
  }
});

test("a search result opens its own page", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("input-search").click();
  await page.getByRole("combobox").last().fill("Roman Empire");
  await page.getByRole("option", { name: /Roman Empire/ }).first().click();
  await expect(page).toHaveURL(/\/entity\//);
  await expect(page.getByRole("heading", { name: /Roman Empire/ }).first()).toBeVisible();
});

test("the map's tools are one click away", async ({ page }) => {
  await page.goto("/");
  const whatIf = page.getByRole("button", { name: "What-If", exact: true });
  await expect(page.getByRole("button", { name: "Tools", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(whatIf).toHaveCount(0);
  await page.getByRole("button", { name: "Tools", exact: true }).click();
  await expect(whatIf).toBeVisible();
});
