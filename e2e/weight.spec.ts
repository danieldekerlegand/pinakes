import { expect, test } from "@playwright/test";

/** What a first visit may bring over the wire, in KB: all of it, and the scripts alone. */
const BUDGET: Record<string, { all: number; scripts: number }> = {
  "/": { all: 3200, scripts: 800 },
  "/stories": { all: 700, scripts: 250 },
  "/entity/language/lat": { all: 900, scripts: 500 },
  "/quiz": { all: 700, scripts: 250 },
};

// Hidden behind the service worker, half of what comes would go uncounted
test.use({ serviceWorkers: "block" });

for (const [path, most] of Object.entries(BUDGET)) {
  test(`a first visit to ${path} stays within its weight`, async ({ page }) => {
    const wire = await page.context().newCDPSession(page);
    const [urls, got] = [new Map<string, string>(), { all: 0, scripts: 0 }];
    await wire.send("Network.enable");
    wire.on("Network.responseReceived", ({ requestId, response }) => urls.set(requestId, response.url));
    wire.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
      got.all += encodedDataLength / 1024;
      if (urls.get(requestId)?.endsWith(".js")) got.scripts += encodedDataLength / 1024;
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    expect(got.all).toBeLessThan(most.all);
    expect(got.scripts).toBeLessThan(most.scripts);
  });
}
