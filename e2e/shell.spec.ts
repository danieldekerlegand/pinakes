import { expect, test, type Page } from "@playwright/test";

/** One site: the same bar on every page, links that lead where they say, and Back that returns from them. */

const title = (page: Page) => page.getByRole("heading", { level: 1 }).first();
const site = (page: Page) => page.getByRole("navigation", { name: "Site" });

test("every link on the page of the data opens what it names", async ({ page }) => {
  await page.goto("/?panel=data-overview");
  const links = page.getByRole("main").locator('a[href^="/?"]');
  await expect(links.first()).toBeVisible();
  const places = [...new Set(await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")!)))];
  expect(places.length).toBeGreaterThan(5);
  const wrong: string[] = [];
  for (const place of places) {
    await page.goto(place);
    const asked = await title(page).innerText();
    await page.goto("/?panel=data-overview");
    await links.first().waitFor();
    await page.locator(`main a[href="${place}"]`).first().click();
    await expect(title(page)).toHaveText(asked, { timeout: 8_000 }).catch(async () => void wrong.push(`${place}: ${await title(page).innerText()}, not ${asked}`));
  }
  expect(wrong).toEqual([]);
});

test("Back returns through the places of the atlas, and Forward goes on again", async ({ page }) => {
  await page.goto("/stories");
  const seen: [string, string][] = [];
  for (const name of ["Languages", "Cultures", "Data"]) {
    await site(page).getByRole("link", { name, exact: true }).click();
    await expect(site(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    seen.push([name, await title(page).innerText()]);
  }
  expect(new Set(seen.map(([, heading]) => heading)).size).toBe(3);
  for (const [name, heading] of [seen[1], seen[0]]) {
    await page.goBack();
    await expect(title(page), name).toHaveText(heading);
    await expect(site(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
  await page.goBack();
  await expect(page).toHaveURL(/stories$/);
  await page.goForward();
  await expect(title(page)).toHaveText(seen[0][1]);
});

test("a year or a layer chosen on the map is not a step to go back over", async ({ page }) => {
  await page.goto("/stories");
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Hide All" }).first().click();
  await expect(page).toHaveURL(/layers=none/);
  await page.goBack();
  await expect(page).toHaveURL(/stories$/);
});

test("Back brings the map as it was left", async ({ page }) => {
  await page.goto("/?view=map&layers=civilizations&year=1000");
  await expect(page.locator("path.leaflet-interactive").first()).toBeVisible();
  await site(page).getByRole("link", { name: "Data" }).click();
  await expect(title(page)).toHaveText("What the atlas holds");
  expect(new URL(page.url()).search).toBe("?panel=data-overview");
  await page.goBack();
  await expect(page).toHaveURL(/layers=civilizations/);
  await expect(page.locator("path.leaflet-interactive").first()).toBeVisible();
  await expect(page.getByText("1000 CE").first()).toBeVisible();
});

for (const width of [390, 1100, 1440, 1920]) {
  test(`at ${width} the bar is the same on every page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const bars: string[] = [];
    for (const address of ["/?view=tree", "/stories", "/entity/language/lat", "/quiz"]) {
      await page.goto(address);
      await title(page).waitFor();
      bars.push(await page.getByRole("banner").first().evaluate((bar) => JSON.stringify([...bar.querySelectorAll("a, button")].filter((el) => el.checkVisibility() && !el.matches(".skip-to-content")).map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [el.textContent, Math.round(x), Math.round(y), Math.round(height), el.textContent === "" ? Math.round(width) : 0]; }))));
    }
    expect(new Set(bars).size, bars.join("\n")).toBe(1);
  });
}

test("the menu of any page leads to every tool", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/entity/language/lat");
  await page.getByRole("button", { name: "Show the menu" }).click();
  const menu = page.getByRole("navigation", { name: "Primary" });
  for (const group of ["Words", "Cultures", "Data", "Lab"]) await menu.getByRole("button", { name: group, exact: true }).click();
  expect(await menu.getByRole("link").count()).toBeGreaterThan(28);
  await menu.getByRole("link", { name: "Sounds" }).click();
  await expect(title(page)).toHaveText("The sounds of two languages");
  await expect(menu).toHaveCount(0);
});

for (const view of ["map", "map-3d"]) {
  test(`${view} with every layer off says so, and offers the list`, async ({ page }) => {
    await page.goto(`/?view=${view}&layers=none`);
    await expect(page.getByText("No layer is on")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Choose layers" }).click();
    await expect(page.getByRole("heading", { name: "Map Layers" })).toBeVisible();
    await expect(page.getByText("No layer is on")).toHaveCount(0);
  });
}

test("a map with no colors to explain does not offer to", async ({ page }) => {
  await page.goto("/?view=map&layers=none");
  await expect(page.getByRole("button", { name: "Key" })).toBeDisabled();
  await expect(page.locator("[aria-controls='map-key']")).toHaveCount(0);
});

test("a search that failed is told of once", async ({ page }) => {
  await page.route("**/api/search?*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/stories");
  await page.getByTestId("input-search").click();
  await page.getByPlaceholder(/Search or ask/).fill("latin");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2500);
  await expect(page.getByText("A part of this page could not be loaded")).toHaveCount(0);
});

test("a page that waits too long offers to ask again", async ({ page }) => {
  let hangs = true;
  await page.route("**/api/scraping/coverage", (route) => (hangs ? undefined : route.fallback()));
  await page.goto("/scraper");
  await expect(page.getByText("This is taking longer than it should")).toBeVisible({ timeout: 35_000 });
  hangs = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/languages have words on record/)).toBeVisible();
  await expect(page.getByText("This is taking longer than it should")).toHaveCount(0);
});

test("the trials stand apart in the menu, and each opens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [name, path] of [["Your ancestry", "/ancestry"], ["World in the round", "/immersive"], ["Word lists", "/scraper"], ["AI drafts", "/ai-review"]]) {
    await page.goto("/");
    const menu = page.getByRole("navigation", { name: "Primary" });
    await expect(menu.getByRole("link", { name })).toHaveCount(0);
    await menu.getByRole("button", { name: "Lab", exact: true }).click();
    await menu.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});
