import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** `/entity/:kind/:id`: a page for each record, with the source and licence of what it says. */

test("a civilization's page says when, where, what and by whose word", async ({ page }) => {
  await page.goto("/entity/civilization/roman-empire");
  await expect(page.getByRole("heading", { level: 1, name: "Roman Empire" })).toBeVisible();
  await expect(page).toHaveTitle("Roman Empire | Pinakes");
  await expect(page.getByText("27 BCE to 476 CE")).toBeVisible();
  await expect(page.getByTestId("record-sources")).toContainText("Open (CC0-1.0)");

  const area = page.locator(".record-map path.leaflet-interactive").first();
  const before = await area.getAttribute("d");
  await page.getByRole("button", { name: "Diocletian's Tetrarchy (300 CE)" }).click();
  await expect.poll(() => area.getAttribute("d")).not.toBe(before);

  await page.getByRole("button", { name: "Show all 55" }).click();
  await page.getByRole("link", { name: "Volubilis" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Volubilis" })).toBeVisible();
});

test("a language's page gives its ancestry, each step with its source", async ({ page }) => {
  await page.goto("/entity/language/lat");
  await expect(page.getByTestId("entity-stable-id")).toHaveText("cs:language:lat");
  const step = page.getByRole("listitem").filter({ hasText: "Proto-Italic became Latin" });
  await expect(step).toContainText("Baldi 2002");
  await expect(step).toContainText("License not recorded");
});

test("a link to a language in the atlas, as they once were, leads to its page", async ({ page }) => {
  await page.goto("/?langDetail=lat");
  await expect(page).toHaveURL(/\/entity\/language\/lat$/);
  await expect(page.getByRole("heading", { level: 1, name: "Latin" })).toBeVisible();
});

test("the atlas opens on the record's own layer and time", async ({ page }) => {
  await page.goto("/entity/civilization/roman-empire");
  await page.getByTestId("entity-view-atlas").click();
  await expect(page).toHaveURL(/layers=civilizations/);
  await expect(page.getByRole("slider", { name: "Year" })).toHaveValue("117");
  await expect(page).toHaveURL(/lat=4\d\.\d+&lng=/);
  await page.goto("/entity/archaeological-site/petra-site");
  await page.getByTestId("entity-view-atlas").click();
  await expect(page.locator(".leaflet-tooltip", { hasText: "Petra" })).toBeInViewport();
});

test("a record can be left for another by searching, and named instead of numbered", async ({ page }) => {
  await page.goto("/entity/language/latin");
  await expect(page).toHaveURL(/\/entity\/language\/lat$/);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search or ask a question").fill("petra");
  await page.getByRole("option", { name: /^Petra/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Petra/ })).toBeVisible();
});

test("a record that is not there leads to the search", async ({ page }) => {
  await page.goto("/entity/language/no-such-language");
  await page.getByRole("button", { name: "Search the atlas" }).click();
  await expect(page.getByPlaceholder("Search or ask a question")).toBeFocused();
});

test("a record with little in it says what is missing", async ({ page }) => {
  await page.goto("/entity/language-family/indo_european");
  await expect(page.getByTestId("record-sources")).toContainText("Not given yet");
  await expect(page.getByTestId("record-sources")).toContainText("License not recorded");
  await page.goto("/entity/language/no-such-language");
  await expect(page.getByRole("heading", { name: "There is no such record" })).toBeVisible();
});

for (const width of [1440, 1100, 390]) {
  test(`the page fits and passes axe at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ["civilization/roman-empire", "language/lat", "trade-good/tg-001"]) {
        await page.goto(`/entity/${path}`);
        await expect(page.getByTestId("entity-page")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).exclude(".leaflet-container").analyze();
        expect(violations.map(({ id, nodes }) => [id, nodes[0].html]), `${path} ${scheme}`).toEqual([]);
      }
    }
  });
}

test("a script shows its signs, drawn by a font the site brings", async ({ page }) => {
  await page.goto("/entity/writing-system/ws_026");
  await expect(page.getByRole("region", { name: "Some of its signs" }).getByRole("listitem").first()).toHaveText("\u{12000}", { timeout: 20_000 });
  const fonts = () => page.evaluate(() => [...document.fonts].filter((font) => font.family.includes("Ancient scripts") && font.status === "loaded").length);
  await expect.poll(fonts).toBe(1);
  await page.goto("/entity/language/lat");
  await expect(page.getByTestId("entity-name")).toHaveText("Latin");
  expect(await fonts()).toBe(0);
});
