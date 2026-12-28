import { expect, test, type Page } from "@playwright/test";

/** What can be done with a mouse can be done with a keyboard, and the focus is never lost. */

const focused = (page: Page) => page.evaluate(() => (document.activeElement === document.body ? "nothing" : document.activeElement!.getAttribute("aria-label") ?? document.activeElement!.textContent!.trim().slice(0, 40)));
const walk = async (page: Page, address: string) => {
  await page.goto(address);
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.keyboard.press("n");
  await expect(page.getByText(/^(Enter to open, )?Esc to stop$/)).toBeVisible();
};

test("a mark is chosen, read and left by keyboard alone", async ({ page }) => {
  await walk(page, "/?view=map&layers=civilizations&year=1000");
  await page.keyboard.press("ArrowRight");
  const name = (await page.getByText("Enter to open, Esc to stop", { exact: true }).locator("xpath=preceding-sibling::span").innerText()).trim();
  await page.keyboard.press("Enter");
  const record = page.getByRole("dialog");
  await expect(record.getByRole("heading", { name })).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await record.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await record.getByRole("link", { name: "Open the full record" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});

test("a button keeps its own keys while marks are walked, and Tab leaves the map", async ({ page }) => {
  await walk(page, "/?view=map&layers=civilizations&year=1000");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("a, button, input"))).toBe(true);
  await page.getByRole("button", { name: "Layers", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Map Layers" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const [layer, year] of [["routes", 1500], ["cuisines", 1500], ["music", 1500], ["dance", 1900], ["religions", 1500], ["mythology", -500], ["settlements", 1500], ["battles", 1500], ["haplogroups", 2026], ["foodway-events", 1500], ["architectural-styles", 1500], ["archaeological-cultures", -3000], ["ingredient-origins", 1500], ["cooking-techniques", 1500]] as const) {
  test(`the marks of ${layer} can be walked`, async ({ page }) => {
    await walk(page, `/?view=map&layers=${layer}&year=${year}`);
    await expect(page.getByText("Enter to open, Esc to stop", { exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    const record = page.getByRole("dialog");
    await expect(record).toBeVisible();
    await expect(record.getByText("could not be loaded")).toHaveCount(0);
  });
}

test("the focus goes back to where it was", async ({ page }) => {
  for (const address of ["/stories", "/?view=map", "/entity/language/lat"]) {
    await page.goto(address);
    await page.getByRole("button", { name: /^Search/ }).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.waitForTimeout(100); // as a very quick hand: Radix hears Escape only some milliseconds after opening
    await page.keyboard.press("Escape");
    await expect.poll(() => focused(page), address).toMatch(/^Search/);
  }
  await page.goto("/?view=tree");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "Put it on your own page" }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(100);
  await page.keyboard.press("Escape");
  await expect.poll(() => focused(page)).toBe("Export");

  await page.goto("/?view=map");
  await page.getByRole("button", { name: "Layers", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => focused(page)).toBe("Close the layers");
  await page.keyboard.press("Escape");
  await expect.poll(() => focused(page)).toBe("Layers");

  await page.getByRole("textbox", { name: "Find a place" }).fill("rome");
  await page.getByRole("listitem").filter({ hasText: /^Rome/ }).first().getByRole("button").press("Enter");
  await expect.poll(() => focused(page)).toBe("Find a place");
});

test.describe("where the system picks the colors", () => {
  test.use({ viewport: { width: 1100, height: 720 } });
  for (const [address, bar] of [["/endangered-languages", "[style*=background]"], ["/civilization-timeline", "[role=img] > [style*=height]"], ["/?panel=distance", ".bg-primary[style*=width]"]]) {
    test(`${address} keeps its bars`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
      await page.goto(address);
      await page.locator(bar).first().waitFor({ state: "attached" });
      const colors = await page.locator(bar).evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().width > 0).map((el) => getComputedStyle(el).backgroundColor));
      expect(new Set(colors).size).toBeGreaterThan(0);
      for (const color of colors) expect(color).not.toMatch(/^rgb\(255, 255, 255\)$|, 0\)$/);
    });
  }
});

test.describe("a phone held sideways", () => {
  test.use({ viewport: { width: 844, height: 390 } });
  test("has room for the map, its layers and the network", async ({ page }) => {
    await page.goto("/?view=map");
    await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    await expect(page.locator(".map-controls")).toHaveCount(2);
    await page.waitForTimeout(1500);
    const [top, bottom] = await page.locator(".map-controls").evaluateAll((bars) => [bars[0].getBoundingClientRect().bottom, bars[1].getBoundingClientRect().top]);
    expect(bottom - top).toBeGreaterThan(110);
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    await expect(page.getByRole("button", { name: "Languages" }).or(page.getByText(/^Languages/)).first()).toBeInViewport();
    await page.goto("/?view=network");
    const wheel = page.getByTestId("family-network").locator("svg[role=img]");
    await wheel.waitFor();
    expect((await wheel.boundingBox())!.height).toBeGreaterThan(200);
  });
});

test("a link is suggested without a mouse", async ({ page }) => {
  // Nothing is sent from a test
  await page.route("**/api/relationships/edge", (route) => route.fulfill({ status: 500, body: "oops" }));
  await page.goto("/?view=lineage");
  await page.getByRole("button", { name: "Suggest a link" }).press("Enter");
  for (const [side, name] of [["From", "Proto-Germanic"], ["To", "Old Norse"]]) {
    await page.getByRole("button", { name: new RegExp(`^${side}:`) }).press("Enter");
    await page.keyboard.type(name);
    await expect(page.getByRole("option", { name }).first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: `${side}: ${name}` })).toBeVisible();
  }
  await page.getByLabel("How they are linked").last().selectOption({ index: 1 });
  await page.getByRole("button", { name: "Send it for review" }).press("Enter");
  await expect(page.getByRole("alert")).toHaveText("It could not be sent. What you wrote is still here: try again.");
});
