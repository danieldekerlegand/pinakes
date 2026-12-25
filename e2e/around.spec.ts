import { expect, test } from "@playwright/test";

test("a place shows the sites around it and whose land it was, in the year asked for", async ({ page }) => {
  await page.goto("/around");
  await expect(page.getByRole("link", { name: "Roman Empire" })).toBeVisible();
  const sites = page.getByRole("listitem").filter({ has: page.getByRole("link") }).filter({ hasText: /km/ });
  const inRome = await sites.allTextContents();
  expect(inRome.length).toBeGreaterThanOrEqual(8);
  await page.getByText("Cusco", { exact: true }).click();
  await expect(sites.first()).toContainText(/^(?!.*Rom)/);
  expect(await sites.allTextContents()).not.toEqual(inRome);
  await page.getByText("5000 BCE", { exact: true }).click();
  await expect(page.getByText("The atlas draws no civilization over Cusco in 5000 BCE.")).toBeVisible();
  await page.goto("/ar-history");
  await expect(page).toHaveURL(/\/around$/);
});

test.describe("on a phone that says where it is and which way it faces", () => {
  test.use({ geolocation: { latitude: 41.9, longitude: 12.5 }, permissions: ["geolocation", "camera"], viewport: { width: 390, height: 844 } });

  test("the camera names a site only when it lies ahead", async ({ page }) => {
    // The camera's picture is a blank canvas here: only what is written over it is under test.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => document.createElement("canvas").captureStream();
    });
    await page.goto("/around");
    await page.getByRole("button", { name: "Where I am" }).click();
    await expect(page.getByText("Your place stays in this browser.")).toBeVisible();
    await page.getByRole("button", { name: "Look through the camera" }).click();
    const view = page.getByTestId("camera-view");
    await expect(view).toContainText("Waiting for the compass");
    const site = page.getByRole("listitem").filter({ hasText: /\d km (north|south|east|west)/ }).first();
    const name = await site.getByRole("link").textContent();
    // A compass counts clockwise and this event the other way: north is 0, west 90
    const winds = ["north", "north-west", "west", "south-west", "south", "south-east", "east", "north-east"];
    const toward = 45 * winds.indexOf((await site.textContent())!.match(/km ((?:north|south|east|west)(?:-(?:east|west))?)/)![1]);
    const face = (alpha: number) => page.evaluate((alpha) => window.dispatchEvent(new DeviceOrientationEvent("deviceorientationabsolute", { alpha, absolute: true })), alpha);
    await face(toward);
    await expect(view).toContainText(name!);
    await face((toward + 180) % 360);
    await expect(view).not.toContainText(name!);
  });
});
