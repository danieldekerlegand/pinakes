import { expect, test } from "@playwright/test";

/** /mesopotamia over the live corpus: its empires and cities, with the facts they carry. */
test("the Mesopotamia page draws its empires and dates its cities", async ({ page, request }) => {
  const { settlements } = await (await request.get("/api/settlements?region=Mesopotamia")).json();
  const ur = settlements.find((s: { id: string }) => s.id === "ur");

  await page.goto("/mesopotamia");
  const panel = page.getByTestId("mesopotamia-showcase");
  await expect(panel).toContainText(/Explore \d+ city-states and 9 empires/);
  await expect(page.locator("[data-testid^=empire-bar-]")).toHaveCount(9);
  await page.getByTestId("empire-bar-akkadian-empire").click();
  await expect(panel).toContainText("Sargon");

  await page.getByTestId("civ-filter").selectOption(ur.civilizationId);
  await page.getByTestId("view-cards").click();
  const card = page.getByTestId("city-card-ur");
  await expect(card).toContainText(`${-ur.foundedYear} BCE`);
  await expect(card).toContainText(ur.modernName);
  await card.click();
  await expect(card).toContainText(ur.notableFeatures[0]);
});
