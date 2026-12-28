import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_LAYER_CONFIGS } from "../web/src/lib/visualization/geospatial-types";

/** Every layer the map offers opens over the real corpus without breaking the page. */
for (const { id, name } of DEFAULT_LAYER_CONFIGS) {
  test(`the ${name} layer opens`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?view=map&layers=${id}&year=1000`);
    // A layer that joins two responses can break when the second one lands.
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Loading map data...")).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText(/^Could not load/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

/** Which response holds each feature type, and the layer that draws it. */
const PANELS: [type: string, layer: string, endpoint: string][] = [
  ["language-range", "language-ranges", "/api/map/language-ranges"],
  ["language-range", "language-range-polygons", "/api/map/language-range-polygons"],
  ["archaeological-site", "archaeological-sites", "/api/map/archaeological-sites"],
  ["archaeological-culture", "archaeological-cultures", "/api/map/archaeological-cultures"],
  ["civilization", "civilizations", "/api/map/civilizations"],
  ["route", "routes", "/api/map/routes"],
  ["cuisine", "cuisines", "/api/cuisines"],
  ["music", "music", "/api/music-traditions"],
  ["dance", "dance", "/api/dance-traditions"],
  ["religion", "religions", "/api/religions"],
  ["battle", "battles", "/api/battles"],
  ["deity", "mythology", "/api/deities"],
  ["haplogroup", "haplogroups", "/api/haplogroups"],
  ["foodway-event", "foodway-events", "/api/foodway-events"],
  ["kinship-system", "kinship-systems", "/api/kinship-systems"],
  ["architectural-style", "architectural-styles", "/api/architectural-styles"],
  ["ingredient-origin", "ingredient-origins", "/api/ingredient-origins"],
  ["cooking-technique", "cooking-techniques", "/api/cooking-techniques"],
  ["urheimat-hypothesis", "urheimat-hypotheses", "/api/urheimat-hypotheses"],
];

for (const [type, layer, endpoint] of PANELS) {
  test(`the ${type} panel on ${layer} describes a real record`, async ({ page, request }) => {
    const body = await (await request.get(endpoint, { maxRetries: 2 })).json();
    const records = Object.values(body).find(Array.isArray) as any[];
    // Kinship systems take their place from their languages.
    const placed = records.filter((r) => r.geometry ?? r.coordinates ?? r.originCoordinates ?? r.proposedCoordinates);
    const undated = placed.find((r) => r.properties?.timePeriod && r.properties.timePeriod.start === null);

    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const record of [placed[0] ?? records[0], undated].filter(Boolean)) {
      const id = record.properties?.languageId ?? record.id;
      // The map holds only what its year does.
      const year = record.properties?.timePeriod?.start ?? record.timeOrigin ?? 2000;
      await page.goto(`/?view=map&layers=${layer}&year=${year}&feature=${type}:${encodeURIComponent(id)}`);
      const title = record.properties?.name ?? record.properties?.languageName ?? record.hypothesisName ?? record.name ?? record.systemType;
      const panel = page.getByRole("dialog");
      await expect(panel).toContainText(title, { timeout: 20_000 });
      await page.waitForLoadState("networkidle");
      await expect(panel).not.toContainText(/undefined|NaN|null|\[object/);
    }
    expect(errors).toEqual([]);
  });
}

for (const [width, height] of [[1440, 900], [1100, 720], [390, 844]]) {
test(`a route opens its popup, and its details in place of the popup, at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/?view=map&layers=routes&year=1000");
  const line = page.locator(".leaflet-overlay-pane path.leaflet-interactive").first();
  await expect(line).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(1_000); // the layers settle
  const at = await page.locator(".leaflet-overlay-pane path.leaflet-interactive").evaluateAll((lines) => {
    for (const el of lines as SVGPathElement[]) {
      const { x, y } = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()!);
      if (document.elementFromPoint(x, y) === el) return { x, y };
    }
  });
  await page.mouse.click(at!.x, at!.y);
  const popup = page.locator(".leaflet-popup");
  await expect(popup).toContainText("It crosses");
  // Its chart comes late and makes it larger; it still ends up inside the window
  await expect(popup.getByRole("status")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => popup.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    return left >= 0 && right <= innerWidth;
  })).toBe(true);
  await expect(popup.getByRole("button", { name: "Open the record" })).toBeInViewport({ ratio: 1 });
  // Making room for it moves the map once, not for ever
  const rest = () => page.locator(".leaflet-map-pane").evaluate((el) => el.style.transform);
  await page.waitForTimeout(500);
  const settled = await rest();
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(100);
    expect(await rest()).toBe(settled);
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await popup.getByRole("button", { name: "Open the record" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(popup).toHaveCount(0);
});
}

for (const [width, height] of [[1440, 900], [1100, 720], [390, 844]]) {
  test(`no map control covers another at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=map&layers=civilizations,routes,urheimat-hypotheses&year=1000");
    await expect(page.locator(".leaflet-overlay-pane path").first()).toBeAttached({ timeout: 30_000 });
    const covered = () => page.locator(".map-controls").evaluateAll((bars) =>
      bars.flatMap((bar) => [...bar.querySelectorAll<HTMLElement>("button, input, a")]).filter((el) => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        if (!el.checkVisibility({ visibilityProperty: true })) return false;
        for (let box = el.closest(".overflow-y-auto"); box; box = box.parentElement!.closest(".overflow-y-auto")) {
          const { top, bottom } = box.getBoundingClientRect();
          if (y + h / 2 < top || y + h / 2 > bottom) return false; // scrolled past
        }
        const top = document.elementFromPoint(x + w / 2, y + h / 2);
        return w > 0 && !(top && (el.contains(top) || top.contains(el)));
      }).map((el) => el.title || el.textContent || el.tagName));
    await expect.poll(covered).toEqual([]);
    // The Urheimat layer is one of the tools, so they are all in view.
    // Each panel opens inside the window with every control of its own in reach
    for (const name of ["Bookmarks", "Base Map", "What if", "Homelands", "What-if trade"]) {
      await page.locator(".map-controls").getByRole("button", { name, exact: true }).click();
      const panel = page.getByRole("dialog");
      await expect(panel).toBeInViewport({ ratio: 1 });
      const hidden = () => panel.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button, input")].filter((b) => {
        const { x, y, width: w, height: h } = b.getBoundingClientRect();
        const { top, bottom } = b.closest(".overflow-y-auto")?.getBoundingClientRect() ?? el.getBoundingClientRect();
        if (y + h / 2 < top || y + h / 2 > bottom) return false; // scrolled past
        return !b.contains(document.elementFromPoint(x + w / 2, y + h / 2));
      }).map((b) => b.textContent));
      await expect.poll(hidden, name).toEqual([]);
      await panel.getByRole("button", { name: /^Close / }).click();
      await expect(panel).toHaveCount(0);
      await expect.poll(covered).toEqual([]);
    }
    for (const tool of ["Distance", "Area", "Travel time"]) {
      await page.locator(".map-controls").getByRole("button", { name: tool }).click();
      await expect(page.getByText(/^Click (on the map|to place)/)).toBeInViewport({ ratio: 1 });
      await expect.poll(covered, tool).toEqual([]);
      await page.locator(".map-controls").getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.getByRole("button", { name: "Show keyboard shortcuts" }).click();
    await expect(page.getByRole("dialog", { name: "Keys for the map" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The key stands open where there is room, and is a click away where there is not
    const key = page.getByRole("region", { name: "Key", exact: true });
    const toggle = page.getByRole("button", { name: "Key", exact: true });
    if (await key.count() === 0) await toggle.click();
    await expect(key).toBeInViewport({ ratio: 1 });
    await expect(key.getByText("Trade", { exact: true })).toBeAttached();
    await expect.poll(covered).toEqual([]);
    if (width < 1280) await toggle.click();
    // The two that open down the side take turns there
    const inWindow = (name: string) => expect(page.locator(".map-panel").filter({ hasText: name })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    await inWindow("Map Layers");
    await expect.poll(covered).toEqual([]);
    await page.getByRole("button", { name: "Tours", exact: true }).click();
    await inWindow("Historical Tours");
    await expect(page.locator(".map-panel")).toHaveCount(1);
    await expect.poll(covered).toEqual([]);
    await page.locator(".map-panel").getByRole("button", { name: /close/i }).first().click();
    // Folded, open, and giving way to the layers
    const compare = page.getByRole("button", { name: "Compare two years" });
    await compare.click();
    await expect.poll(covered).toEqual([]);
    const options = page.getByRole("button", { name: "Comparison options" });
    if (await options.getAttribute("aria-expanded") === "false") await options.click();
    await inWindow("Map Comparison");
    await expect.poll(covered).toEqual([]);
    await options.click();
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    await inWindow("Map Layers");
    await expect.poll(covered).toEqual([]);
  });
}

/** The record has come, and is not a frame around a failure. */
async function recordOpens(page: Page, about: string) {
  const beside = page.getByRole("dialog");
  await expect(beside, about).toBeVisible();
  await expect(beside.getByRole("status"), about).toHaveCount(0);
  await expect(beside.getByRole("alert"), about).toHaveCount(0);
  // Some areas drawn by hand are of languages that have no record, and say so
  await expect(beside.getByRole("link", { name: "Open the full record" }).or(beside.getByText("has no record of its own yet")), about).toBeVisible();
  await expect(beside.getByText("could not be loaded"), about).toHaveCount(0);
}

test("whatever is clicked opens the one record beside the map", async ({ page }) => {
  test.slow();
  for (const [layer, year] of [["cuisines", 1900], ["religions", 1000], ["battles", 1450], ["haplogroups", 2026], ["archaeological-sites", -2500], ["dance", 1900], ["music", 1900], ["kinship-systems", 2026], ["cooking-techniques", 1900], ["architectural-styles", 1500], ["foodway-events", 1500], ["mythology", 100]] as const) {
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    const mark = page.locator(".leaflet-overlay-pane path.leaflet-interactive");
    await expect(mark.first(), layer).toBeAttached({ timeout: 30_000 });
    await mark.last().dispatchEvent("click");
    await recordOpens(page, layer);
    await expect(page.locator(".leaflet-popup"), layer).toHaveCount(0);
  }
});

/** With the mouse, which meets whatever lies on top. */
for (const [layer, year] of [["civilizations", 117], ["language-ranges", 1900], ["archaeological-cultures", -3000], ["language-contacts", 1200]] as const) {
  test(`a click anywhere on ${layer} opens a record, also where two overlap`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    // A contact between two languages is a line, and has no record
    const marks = page.locator(layer === "language-contacts" ? ".leaflet-pane path.leaflet-interactive[fill]:not([fill='none'])" : ".leaflet-pane path.leaflet-interactive");
    await expect(marks.first()).toBeAttached({ timeout: 30_000 });
    await page.waitForTimeout(1_500);
    const spots = await marks.evaluateAll((paths) => {
      const found: [number, number][] = [];
      for (let x = 340; x < 1100; x += 23) {
        for (let y = 180; y < 600; y += 23) if (paths.includes(document.elementFromPoint(x, y) as Element)) found.push([x, y]);
      }
      return found;
    });
    if (layer === "language-contacts") {
      const box = (await marks.last().boundingBox())!;
      spots.push([box.x + box.width / 2, box.y + box.height / 2]);
    }
    expect(spots.length).toBeGreaterThan(0);
    const every = Math.ceil(spots.length / 12);
    for (const [x, y] of spots.filter((_, i) => i % every === 0)) {
      await page.mouse.click(x, y);
      await recordOpens(page, `${x}, ${y}`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await expect(page.locator(".leaflet-popup")).toHaveCount(0);
  });
}

test("the map says nothing is recorded only when nothing is", async ({ page }) => {
  await page.goto("/?view=map");
  let untrue = false;
  await expect.poll(async () => {
    untrue ||= await page.getByText("Nothing recorded here").isVisible();
    return page.getByText(/\d{3,} markers and shapes drawn/).count();
  }, { timeout: 40_000, intervals: [50] }).toBeGreaterThan(0);
  expect(untrue).toBe(false);
});

test("a clicked settlement keeps its record", async ({ page }) => {
  await page.goto("/?view=map&layers=settlements&year=100");
  const dots = page.locator(".leaflet-overlay-pane path.leaflet-interactive");
  await expect(dots.first()).toBeAttached({ timeout: 30_000 });
  await dots.first().dispatchEvent("click");
  await page.waitForTimeout(1_000);
  await recordOpens(page, "settlements");
  const link = await page.getByRole("dialog").getByRole("link", { name: "Open the full record" }).getAttribute("href");
  await page.goto(link!);
  await expect(page.getByTestId("entity-page")).toBeVisible();
});

test("the key names the families in the colors the map draws them in", async ({ page, request }) => {
  const families: any[] = await (await request.get("/api/language-families/tree")).json();
  const size = (family: any): number => family.languages.length + family.children.reduce((sum: number, child: any) => sum + size(child), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const key = page.getByRole("region", { name: "Key", exact: true });
  const row = key.getByRole("listitem").filter({ hasText: "Indo-European" });
  await expect(row).toContainText(size(families.find(({ id }) => id === "indo_european")).toLocaleString("en"), { timeout: 30_000 });
  const color = await row.locator("span").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  // Every dot is painted on a canvas: the color of the key is among those on it
  const painted = () => page.locator("canvas").evaluateAll((canvases, wanted) => {
    const [r, g, b] = wanted.match(/\d+/g)!.map(Number);
    return (canvases as HTMLCanvasElement[]).some((canvas) => {
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 60 && Math.abs(data[i] - r) < 12 && Math.abs(data[i + 1] - g) < 12 && Math.abs(data[i + 2] - b) < 12) return true;
      return false;
    });
  }, color);
  await expect.poll(painted, { timeout: 30_000 }).toBe(true);
});

for (const [width, height] of [[1440, 900], [1100, 720], [390, 844]]) {
  test(`the panels of the map take turns, each with its title and its close button in reach, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=map&layers=civilizations,routes,urheimat-hypotheses,genetic-linguistic-correlation&year=1000");
    await expect(page.locator(".leaflet-overlay-pane path").first()).toBeAttached({ timeout: 30_000 });
    const key = page.getByRole("region", { name: "Key", exact: true });
    const toggle = page.getByRole("button", { name: "Key", exact: true });
    const measure = page.getByText("Click on the map to set center point.");
    const picture = page.getByText("Drop a map image here");
    const closeKey = page.getByRole("button", { name: "Close Key" });
    /** The words and buttons of an open panel that something else is drawn over, scrolled ones aside. */
    const inReach = async (panel: typeof key) => {
      await expect(panel).toBeInViewport({ ratio: 1 });
      await expect.poll(() => panel.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button, h2, h3, p, span")].filter((item) => {
        const { x, y, width: w, height: h } = item.getBoundingClientRect();
        const scroller = item.closest(".overflow-y-auto")?.getBoundingClientRect();
        if (!w || !item.checkVisibility() || (scroller && (y < scroller.top || y + h > scroller.bottom))) return false;
        return !el.contains(document.elementFromPoint(x + w / 2, y + h / 2));
      }).map((item) => item.textContent || item.title))).toEqual([]);
    };
    const card = (inside: typeof key) => page.locator(".map-controls .shadow-lg").filter({ has: inside });

    if (await key.count() === 0) await toggle.click();
    await inReach(key);
    // Each new one takes the place, and what it covered is back when it closes
    await page.getByRole("button", { name: "Import a map" }).click();
    await expect(key).toHaveCount(0);
    await inReach(card(picture));
    await page.locator(".map-controls").getByRole("button", { name: "Travel time" }).click();
    await expect(picture).toBeHidden();
    await inReach(card(measure));
    // A point placed is what makes this panel grow
    const open = await page.evaluate(() => {
      const map = document.querySelector(".leaflet-container")!.getBoundingClientRect();
      for (let y = map.bottom - 20; y > map.top; y -= 12) for (let x = map.right - 20; x > map.left; x -= 12) {
        const on = document.elementFromPoint(x, y);
        if (on?.closest(".leaflet-container") && !on.closest(".leaflet-interactive, .leaflet-control")) return [x, y];
      }
    });
    await page.mouse.click(open![0], open![1]);
    await expect(page.getByText("How far in that time")).toBeAttached();
    await inReach(card(measure));
    await page.getByRole("button", { name: "Import a map" }).click();
    await inReach(card(picture));
    await page.locator(".map-controls").getByRole("button", { name: "Travel time" }).click();
    await inReach(card(measure));
    await toggle.click();
    await expect(measure).toBeHidden();
    await inReach(key);
    await closeKey.click();
    await inReach(card(measure));
    await page.locator(".map-controls").getByRole("button", { name: "Close", exact: true }).click();
    await inReach(card(picture));
    await page.getByRole("button", { name: "Close the import panel" }).click();
    await expect(picture).toHaveCount(0);
  });
}

test("the key takes the place of the Layers panel, and comes up while two years are compared", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto("/?view=map&layers=civilizations&year=1000");
  const key = page.getByRole("region", { name: "Key", exact: true });
  const toggle = page.getByRole("button", { name: "Key", exact: true });
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await toggle.click();
  await expect(key).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Hide All" })).toHaveCount(0);
  await toggle.click();
  await expect(key).toHaveCount(0);
  await page.getByRole("button", { name: "Compare two years" }).click();
  await toggle.click();
  await expect(key).toBeInViewport({ ratio: 1 });
});

for (const [width, height] of [[1440, 900], [1100, 720]]) {
  test(`nothing lies over an open popup at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=map&layers=routes,civilizations&year=-500");
    const dot = page.locator(".leaflet-overlay-pane path.leaflet-interactive[fill='#ffffff']");
    await expect(dot.first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator(".map-events")).toBeVisible();
    const popup = page.locator(".leaflet-popup");
    let opened = 0;
    for (const nth of [0, 1, 2, 3]) {
      const at = await dot.evaluateAll((all, nth) => all.map((el) => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        return document.elementFromPoint(x + w / 2, y + h / 2) === el ? [x + w / 2, y + h / 2] : null;
      }).filter((each) => each !== null).sort((a, b) => b[0] - a[0])[nth], nth);
      if (!at) break;
      await page.mouse.click(at[0], at[1]);
      await expect(popup).toHaveCount(1);
      await page.waitForTimeout(600); // the map moves to show it whole
      const covered = () => popup.evaluate((el) => [...el.querySelectorAll<HTMLElement>("h3, button, .leaflet-popup-close-button")].filter((item) => {
        const { x, y, width: w, height: h } = item.getBoundingClientRect();
        return w > 0 && !el.contains(document.elementFromPoint(x + w / 2, y + h / 2));
      }).map((item) => item.textContent));
      await expect.poll(covered).toEqual([]);
      opened += 1;
      await popup.locator(".leaflet-popup-close-button").click();
      await expect(popup).toHaveCount(0);
      await expect(page.locator(".map-events")).toBeVisible();
    }
    expect(opened).toBeGreaterThan(1);
  });
}

test("a dot on a sea crossing opens its route", async ({ page }) => {
  await page.goto("/?view=map&layers=routes&year=1000");
  const dot = page.locator(".leaflet-overlay-pane path.leaflet-interactive[fill='#ffffff']");
  await expect(dot.first()).toBeAttached({ timeout: 30_000 });
  await expect(async () => {
    const at = await dot.evaluateAll((all) => all.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const [cx, cy] = [x + width / 2, y + height / 2];
      return document.elementFromPoint(cx, cy) === el ? [cx, cy] : null;
    }).find(Boolean));
    await page.mouse.click(at![0], at![1]);
    await expect(page.locator(".leaflet-popup").getByRole("button", { name: /Open the record/ })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
});

for (const [layer, year] of [["haplogroups", 2026], ["mythology", -500], ["dance", 1900], ["architectural-styles", 1500]] as const) {
  test(`every mark of ${layer} on one spot can be reached`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    const marks = page.locator(".leaflet-overlay-pane path.leaflet-interactive");
    await expect(marks.first()).toBeAttached({ timeout: 30_000 });
    await page.waitForTimeout(800);
    const spots = await marks.evaluateAll((paths) => paths.map((path) => { const { x, y, width, height } = path.getBoundingClientRect(); return `${Math.round(x + width / 2)},${Math.round(y + height / 2)}`; }));
    expect(spots.length).toBeGreaterThan(10);
    expect(new Set(spots).size).toBe(spots.length);
  });
}

/** Marks that others hide: nothing of them can be seen or clicked. */
const hidden = (page: Page) => page.evaluate(() => {
  const marks = Array.from(document.querySelectorAll<SVGPathElement>("path.leaflet-interactive")).map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width >= 8 && box.width < 40 && Math.abs(box.width - box.height) < 1);
  const lost = marks.filter(({ el, box }) => {
    const spots = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [box.x + box.width / 2 + Math.cos((i * Math.PI) / 4) * box.width * 0.4, box.y + box.height / 2 + Math.sin((i * Math.PI) / 4) * box.width * 0.4]);
    spots.push([box.x + box.width / 2, box.y + box.height / 2]);
    const over = spots.map(([x, y]) => document.elementFromPoint(x, y));
    return over.every((top) => top !== el && top instanceof SVGPathElement);
  });
  return { marks: marks.length, lost: lost.length };
});

for (const [layer, year] of [["religions", 1000], ["mythology", -500], ["foodway-events", 1550], ["material-culture", -1000]] as const) {
  test(`every mark of ${layer} can be reached`, async ({ page }) => {
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    await expect.poll(async () => (await hidden(page)).marks, { timeout: 20_000 }).toBeGreaterThan(4);
    await expect.poll(async () => (await hidden(page)).lost, { timeout: 10_000 }).toBe(0);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(600);
    await expect.poll(async () => (await hidden(page)).lost, { timeout: 10_000 }).toBe(0);
  });
}

for (const [layer, year, says] of [["routes", 200, "Trade"], ["archaeological-sites", -1000, "Settlement"], ["archaeological-cultures", -3000, "Colors tell one culture from the next"]] as const) {
  test(`the 3D map explains its ${layer}`, async ({ page }) => {
    await page.goto(`/?view=map-3d&layers=${layer}&year=${year}`);
    await expect(page.getByText(says).first()).toBeVisible({ timeout: 20_000 });
  });
}

/** The areas that no click reaches, because others lie over all of them. Those too small to hit at this zoom are left out. */
const buried = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll<SVGPathElement>(".leaflet-pane path.leaflet-interactive")).filter((path) => {
  const box = path.getBoundingClientRect();
  const { left, top, right, bottom } = document.querySelector(".leaflet-container")!.getBoundingClientRect();
  if (Math.min(box.width, box.height) < 12 || box.left < left || box.right > right || box.top < top || box.bottom > bottom) return false;
  let inside = 0;
  for (let i = 1; i < 24; i++) {
    for (let j = 1; j < 24; j++) {
      const [x, y] = [box.x + (box.width * i) / 24, box.y + (box.height * j) / 24];
      if (!path.isPointInFill(new DOMPoint(x, y).matrixTransform(path.getScreenCTM()!.inverse()))) continue;
      const over = document.elementFromPoint(x, y);
      if (over === path) return false;
      if (over instanceof SVGPathElement) inside++;
    }
  }
  return inside > 0;
}).length);

for (const [layer, year] of [["civilizations", 1500], ["archaeological-cultures", -3000]] as const) {
  test(`every area of ${layer} can be clicked, whatever lies around it`, async ({ page }) => {
    await page.goto(`/?view=map&layers=${layer}&year=${year}`);
    await expect(page.locator(".leaflet-pane path.leaflet-interactive").nth(5)).toBeAttached({ timeout: 30_000 });
    await expect.poll(() => buried(page), { timeout: 15_000 }).toBe(0);
  });
}

test("a land that smaller ones cover can still be chosen, from what lies under the click", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=map&layers=language-ranges&year=2000&lat=50&lng=15&zoom=5");
  await expect(page.locator(".leaflet-pane path.leaflet-interactive").nth(5)).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  const { x, y, width, height } = (await page.locator(".leaflet-container").boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  const record = page.getByRole("dialog");
  const also = record.getByTestId("also-here");
  await expect(also).toBeVisible();
  const first = await record.getByRole("heading").first().innerText();
  const other = also.getByRole("button").first();
  const name = await other.innerText();
  await other.click();
  await expect(record.getByRole("heading").first()).not.toHaveText(first);
  await expect(record.getByRole("heading").first()).toContainText(name.split(" ")[0]);
  // The way back is there too
  await expect(also.getByRole("button", { name: first })).toBeVisible();
});

test("languages on one spot stand in a ring around it, and each is named", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=map&layers=language-points&year=2000&lat=14.47&lng=-90.99&zoom=10");
  await expect(page.locator(".leaflet-container canvas").first()).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const { x, y, width, height } = (await page.locator(".leaflet-container").boundingBox())!;
  const names = new Set<string>();
  // Nine Kaqchikel languages have this one place
  for (let dy = -24; dy <= 24; dy += 3) {
    for (let dx = -32; dx <= 16; dx += 3) {
      await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy);
      const name = await page.locator(".leaflet-tooltip").allInnerTexts();
      if (name[0]) names.add(name[0]);
    }
  }
  expect(names.size).toBeGreaterThanOrEqual(9);
});
