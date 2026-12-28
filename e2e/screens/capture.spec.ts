import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIRST_STEP, LAST_STEP, SCREENS, SIZES, THEMES } from "./screens";

/**
 * Photographs every screen, for judging a design before and after a change.
 * `npm run shots` builds the app and writes `build/shots/$SHOTS/` (`now` unless set), with contact sheets.
 */
const OUT = path.resolve(import.meta.dirname, "../../build/shots", process.env.SHOTS ?? "now");
const FREEZE = "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }";

/** Until no spinner or line of loading is left and two pictures in a row are the same, or it never settles. */
async function settled(page: Page): Promise<Buffer> {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await expect(page.locator(".animate-spin, [data-page-status]")).toHaveCount(0, { timeout: 30_000 });
  const until = Date.now() + 8_000; // a moving graph never settles
  let last = await page.screenshot({ type: "jpeg", quality: 70 });
  while (Date.now() < until) {
    await page.waitForTimeout(400);
    const next = await page.screenshot({ type: "jpeg", quality: 70 });
    if (next.equals(last)) break;
    last = next;
  }
  return last;
}

for (const [name, address] of Object.entries(SCREENS)) {
  test(name, async ({ browser }) => {
    await mkdir(OUT, { recursive: true });
    for (const theme of THEMES) {
      const page = await browser.newPage({ colorScheme: theme, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
      // One culture stands out each day
      // Only the date is set: with the clock of Playwright, set or running, the map draws none of its dots
      await page.addInitScript((day) => {
        const [Real, ahead] = [Date, Date.parse(day) - Date.now()];
        window.Date = class extends Real {
          constructor(...given: unknown[]) { super(...((given.length ? given : [Real.now() + ahead]) as [number])); }
          static now() { return Real.now() + ahead; }
        } as DateConstructor;
      }, "2026-06-01T12:00:00Z");
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.goto(address);
        await page.addStyleTag({ content: FREEZE });
        const step = FIRST_STEP[name];
        if (step) {
          await step(page);
        }
        await writeFile(path.join(OUT, `${name}-${width}-${theme}.jpg`), await settled(page));
      }
      await LAST_STEP[name]?.(page);
      await page.close();
    }
  });
}
