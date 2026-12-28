import { expect, test } from "@playwright/test";

/** /mesopotamia over the live corpus: its empires and cities, with the facts they carry. */
test("the Mesopotamia page draws its powers, maps its cities and dates them", async ({ page, request }) => {
  const { settlements } = await (await request.get("/api/settlements?region=Mesopotamia")).json();
  const ur = settlements.find((s: { id: string }) => s.id === "ur");
  const names = new Set(settlements.map((s: { name: string }) => s.name));

  await page.goto("/mesopotamia");
  const powers = page.locator("[data-testid^=power-]");
  await expect(powers).toHaveCount(9, { timeout: 20_000 });
  await expect(page.getByText("Begins · Sargon of Akkad")).toBeVisible();
  await page.getByTestId("power-ur-third-dynasty").click();
  await expect(page.getByTestId("power-ur-third-dynasty")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Begins · Sargon of Akkad")).toHaveCount(0);

  await expect(page.getByTestId("city-map").locator("path.leaflet-interactive")).toHaveCount(names.size);
  const city = page.getByTestId("city");
  await city.getByRole("combobox").selectOption("ur");
  await expect(page.getByTestId("city-map").getByRole("tooltip", { name: "Ur", exact: true })).toBeVisible();
  await expect(city).toContainText(`founded about ${-ur.foundedYear} BCE`);
  await expect(city).toContainText(ur.modernName);
  await expect(city).toContainText(ur.notableFeatures[0]);

  await expect(page.getByTestId("city-lives").getByRole("link")).toHaveCount(names.size);
  await city.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Ur" })).toBeVisible();
});
