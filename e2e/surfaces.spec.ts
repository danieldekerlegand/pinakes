import { expect, test, type Page } from "@playwright/test";

/** Pages that had only unit tests: each must show what the service serves. */
const json = async (request: any, path: string) => (await request.get(path, { maxRetries: 2 })).json();

test.beforeEach(({ page }) => {
  // The basemap and terrain hosts can be unreachable; nothing of ours may throw.
  page.on("pageerror", (error) => {
    if (!/WebGL/.test(error.message)) throw error;
  });
});

test("family tree draws the families served", async ({ page, request }) => {
  const families = await json(request, "/api/language-families/tree");
  await page.goto("/?view=tree");
  await expect(page.locator("svg text", { hasText: families[0].name }).first()).toBeAttached({ timeout: 20_000 });
});

test("network draws every family and every language in one", async ({ page, request }) => {
  const languages: any[] = await json(request, "/api/languages");
  await page.goto("/?view=network");
  await expect(page.getByText(/[1-9]\d?,\d{3} dots/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`${languages.length.toLocaleString("en-US")} languages`)).toBeVisible();
});

test("timeline draws the families served", async ({ page, request }) => {
  const names = new Set(["No family recorded"]);
  const waiting: any[] = [...(await json(request, "/api/language-families/tree"))];
  for (let family = waiting.pop(); family; family = waiting.pop()) {
    names.add(family.name);
    waiting.push(...(family.children ?? []));
  }
  await page.goto("/?view=timeline");
  await expect.poll(() => page.locator("svg rect").count(), { timeout: 30_000 }).toBeGreaterThan(50);
  // A name too long for its margin has the whole of it in its title.
  const labels = await page.locator(".y-axis text").evaluateAll((els) => els.map((el) => el.querySelector("title")?.textContent ?? el.textContent!));
  expect(labels.length).toBeGreaterThan(50);
  expect(labels.filter((label) => !names.has(label))).toEqual([]);
});

test("contribute offers the form", async ({ page }) => {
  await page.goto("/?view=contribute");
  await expect(page.getByRole("heading", { name: "Contribute Data" }).last()).toBeVisible();
  await expect(page.getByPlaceholder("Entity name")).toBeEditable();
});

test("data overview gives the served counts and coverage", async ({ page, request }) => {
  const stats = await json(request, "/api/data/stats");
  await page.goto("/?panel=data-overview");
  const { temporal, writingSystem } = stats.datasets.find((d: any) => d.name === "Languages").coverage;
  for (const count of [temporal, writingSystem]) {
    expect(count).toBeGreaterThan(0);
    await expect(page.getByText(new RegExp(`^${count.toLocaleString("en")}/|^${count}/`))).toBeVisible({ timeout: 20_000 });
  }
});

test("the text analyzer gives each word its oldest form on record", async ({ page }) => {
  await page.goto("/?panel=text-analyzer");
  const origins = page.getByTestId("text-origins");
  await expect(origins).toBeVisible();
  await page.getByPlaceholder("Paste your text here...").fill("mother wants coffee and democracy xyzzy");
  // Not English: a word's origin is where it came from, not what it became
  for (const row of [/Old English.*mother/, /Arabic.*coffee|Turkish.*coffee/, /Ancient Greek.*democracy/]) {
    await expect(origins.getByRole("listitem").filter({ hasText: row })).toBeVisible();
  }
  await expect(origins).toContainText(/Not traced:.*xyzzy/);
  await origins.getByRole("button", { name: "democracy" }).click();
  await expect(page.getByRole("article", { name: "The history of democracy" })).toBeVisible();
});

test("two texts are compared side by side", async ({ page }) => {
  await page.goto("/text-analyzer");
  await page.getByRole("button", { name: "Compare it with another text" }).click();
  await expect(page.getByTestId("text-origins")).toHaveCount(2);
});

test("connections: a list, then a record and what it shares, on a phone too", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { relationships } = await json(request, "/api/cross-domain/connections/religion/buddhism");
  await page.goto("/?view=explorer");
  await page.getByPlaceholder(/^Find a religion/).fill("buddh");
  await page.getByRole("list", { name: "Records" }).getByRole("button", { name: /^Buddhism/ }).click();
  const side = page.getByRole("region", { name: "Connections" });
  await expect(side.getByRole("heading", { name: "Buddhism" })).toBeVisible();
  for (const { target } of relationships.slice(0, 3)) await expect(side.getByRole("button", { name: target.name })).toHaveCount(1);
  await side.getByRole("button", { name: "All records" }).click();
  await expect(page.getByRole("list", { name: "Records" })).toBeVisible();
});

/** Ticks a panel's first two languages. */
async function pickTwo(page: Page, panel: string) {
  await page.goto(`/?panel=${panel}`);
  const boxes = page.getByRole("checkbox");
  await expect(boxes.nth(1)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/^Select (at least )?2/)).toBeVisible();
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await expect(page.getByText(/^Select (at least )?2/)).toHaveCount(0);
}

test("comparison sets the words served side by side", async ({ page, request }) => {
  await pickTwo(page, "comparison");
  const asked = page.waitForRequest(/\/api\/word-comparisons\?/);
  await page.getByRole("button", { name: "Compare Languages" }).click();
  const url = new URL((await asked).url());
  const words: any[] = await json(request, url.pathname + url.search);
  const languages = url.searchParams.getAll("languages");
  const shown = page.locator("tbody tr");
  await expect(shown).toHaveCount(words.length);
  for (const language of languages) {
    expect(words.filter((word) => word.translations[language]?.form).length).toBeGreaterThan(100);
  }
  for (const word of words.slice(0, 5)) {
    const row = shown.nth(words.indexOf(word));
    await expect(row).toContainText(word.baseWord);
    for (const language of languages) {
      const form = word.translations[language]?.form;
      if (form) await expect(row).toContainText(form);
    }
  }
});

test("distance gives the figure served", async ({ page, request }) => {
  await pickTwo(page, "distance");
  const asked = page.waitForRequest(/\/api\/linguistic-distance\/matrix/);
  await page.getByRole("button", { name: "Analyze Distances" }).click();
  const data = (await asked).postDataJSON();
  const { matrix } = await (await request.post("/api/linguistic-distance/matrix", { data, maxRetries: 2 })).json();
  const [first, second] = data.languageIds;
  const distance = Array.isArray(matrix) ? matrix[0][1] : matrix[first][second];
  expect(distance).toBeGreaterThan(0);
  await expect(page.getByRole("cell", { name: distance.toFixed(3) })).toHaveCount(2);
});

test("phonology counts the sounds served", async ({ page, request }) => {
  const { inventories } = await json(request, "/api/phonological-inventories");
  const languages: any[] = await json(request, "/api/languages");
  await pickTwo(page, "phonology");
  const header = await page.locator("tr", { hasText: "Feature" }).first().getByRole("columnheader").allTextContents();
  const picked = header.slice(1).map((name) => {
    const ids = languages.filter((l) => l.name === name).map((l) => l.id);
    return inventories.find((i: any) => ids.includes(i.languageId));
  });
  expect(picked).toHaveLength(2);
  for (const [label, key] of [["Total Consonants", "consonants"], ["Total Vowels", "vowels"]]) {
    const cells = page.locator("tr", { hasText: label }).getByRole("cell");
    await expect(cells).toHaveText([label, ...picked.map((i) => String(i[key].length))]);
  }
});

test("grammar lists every profile served", async ({ page, request }) => {
  const profiles = await json(request, "/api/grammar-features");
  const count = (Array.isArray(profiles) ? profiles : profiles.features ?? profiles.grammarFeatures).length;
  await page.goto("/?panel=grammar");
  await expect(page.getByText(`${count} languages`)).toBeVisible({ timeout: 20_000 });
});

test("writing systems: every one is on the chart or in the list, and opens its record", async ({ page, request }) => {
  const { systems } = await json(request, "/api/writing-systems");
  await page.goto("/?panel=writing");
  const panel = page.getByRole("region", { name: "Writing systems" });
  await expect(panel.getByTestId("descent-chart").getByRole("button").first()).toBeVisible();
  expect(await panel.getByTestId("descent-chart").getByRole("button").count() + await panel.getByRole("link").count()).toBe(systems.length);
  await panel.getByRole("button", { name: "featural" }).click();
  await expect(panel.getByRole("link")).toHaveCount(systems.filter((s: any) => s.type === "featural").length);
  await panel.getByRole("button", { name: "featural" }).click();
  await panel.getByRole("button", { name: /^Greek/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Greek" })).toBeVisible();
});

test("verb paradigms give the forms served", async ({ page, request }) => {
  const { paradigms } = await json(request, "/api/verb-paradigms?verb_concept=to+be");
  const { conjugationTable: table } = paradigms.find((p: any) => p.languageId === "eng");
  await page.goto("/?panel=verbs");
  await expect(page.getByText("Verb Conjugation Comparison")).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder("Search languages...").fill("English");
  await page.getByText("(eng)").click();
  for (const [person, label] of [["1sg", "1st Sg"], ["3pl", "3rd Pl"]]) {
    const forms = ["present", "past", "future", "subjunctive"].map((tense) => table[tense][person]);
    await expect(page.locator("tr", { hasText: label }).getByRole("cell")).toHaveText([label, ...forms]);
  }
});

test("the civilization timeline names every bar, over no other, and opens its record", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/civilization-timeline");
    for (const grouping of ["Region", "Kind of rule", "Script"]) {
      await page.getByRole("button", { name: grouping }).click();
      const names = page.getByTestId("civilization-chart").locator("li a > span:last-child");
      await expect(names.first()).toBeVisible();
      const clashes = await names.evaluateAll((els) => {
        const boxes = els.map((el) => ({ text: el.textContent, box: el.getBoundingClientRect() }));
        return boxes.flatMap((a, i) => boxes.slice(i + 1)
          .filter((b) => a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1)
          .map((b) => `${a.text} / ${b.text}`));
      });
      expect(clashes, `${width} ${grouping}`).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.getByRole("button", { name: "Region" }).click();
  await page.getByRole("link", { name: /^Ottoman Empire, / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ottoman Empire" })).toBeVisible();
});

test("endangered dashboard gives the share served and what it leaves out", async ({ page, request }) => {
  const { byCategory: n, endangermentRate } = await json(request, "/api/languages/preservation");
  const spoken = (n.living + n.endangered).toLocaleString("en-US");
  await page.goto("/endangered-languages");
  await expect(page.getByText(`of the ${spoken} spoken languages with a recorded status are endangered. ${n.unknown.toLocaleString("en-US")} have none recorded.`)).toBeVisible({ timeout: 20_000 });
  expect(endangermentRate).toBeCloseTo(n.endangered / (n.living + n.endangered), 6);
  await expect(page.getByText(new RegExp(`^${Math.round(endangermentRate * 100)}(\\.\\d+)?%$`)).first()).toBeVisible();
});

test("a collection can be made, shared and opened by its link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/collections");
  const title = `Rivers ${Date.now()}`;
  await page.getByPlaceholder(/New collection title/).fill(title);
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Private" }).click();
  await page.getByRole("button", { name: "Copy share link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await page.goto(await page.evaluate(() => navigator.clipboard.readText()));
  await expect(page.getByText("Shared collection")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("a culture report prints names, not ids", async ({ page }) => {
  await page.goto("/culture-profile/cp-roman/report");
  const report = page.getByTestId("culture-profile-report");
  await expect(report).toContainText("Ancient Greek Religion", { timeout: 20_000 });
  await expect(report).toContainText("Pompeii");
  await expect(report).not.toContainText(/ws_001|art-003|arch-003|lit-trad-003/);
});

test("no culture report prints an id", async ({ page }) => {
  test.slow();
  const profiles = ["ancient-egypt", "ancient-greek", "sumerian", "indus-valley", "byzantine", "tiwanaku", "edo-japan", "gaul", "lapita", "nubian", "inuit", "dvaravati"];
  for (const id of profiles) {
    await page.goto(`/culture-profile/cp-${id}/report`);
    const pills = page.getByTestId("culture-profile-report").locator(".pill-list li");
    await expect(pills.first()).toBeVisible();
    const names = await pills.allTextContents();
    expect(names.filter((name) => /^[a-z0-9]+([-_][a-z0-9]+)*$/.test(name)), id).toEqual([]);
    // Nor a language code with its first letter raised. (Ur is a city.)
    const languages = await page.locator("h3:text-is('Languages') + .pill-list li").allTextContents();
    expect(languages.filter((name) => /^[A-Z][a-z]{1,2}$/.test(name)), id).toEqual([]);
  }
});

test("a timeline tooltip stays on the screen", async ({ page }) => {
  await page.goto("/civilization-timeline");
  const tooltip = page.getByRole("status").filter({ hasText: "Capital: " });
  for (const name of [/^Sumer, /, /^Ottoman Empire, /]) {
    await page.getByRole("link", { name }).hover();
    await expect(tooltip).toBeVisible();
    const box = (await tooltip.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
});

test("the embed shows the families served", async ({ page, request }) => {
  const families = await json(request, "/api/language-families/tree");
  await page.goto("/embed");
  for (const { name } of families.slice(0, 5)) {
    await expect(page.locator("svg text", { hasText: name }).first()).toBeAttached({ timeout: 20_000 });
  }
});

test("the research console opens with a query", async ({ page }) => {
  await page.goto("/advanced-tools");
  await expect(page.getByText("Query editor")).toBeVisible();
});

test("hypotheses are all on the map when it opens", async ({ page, request }) => {
  const { sitePredictions } = await json(request, "/api/hypotheses");
  await page.goto("/hypotheses");
  const map = page.getByTestId("prediction-map");
  const dots = map.locator("path.leaflet-interactive");
  await expect(dots).toHaveCount(sitePredictions.length * 2, { timeout: 20_000 });
  const frame = (await map.boundingBox())!;
  const outside = await dots.evaluateAll((els, box) => els.filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width === 0 || b.right < box.x || b.left > box.x + box.width;
  }).length, frame);
  expect(outside).toBe(0);
});

test("scraper counts the languages with word lists", async ({ page, request }) => {
  const lists: any[] = await json(request, "/api/scraping/coverage");
  const filled = lists.filter((l) => l.wordCount > 0).length;
  await page.goto("/scraper");
  await expect(page.getByText(`${filled} / ${lists.length}`, { exact: true })).toBeVisible({ timeout: 20_000 });
});

test("living dataset dates each file by its sources and claims no release", async ({ page, request }) => {
  const { freshness, currentRelease } = await json(request, "/api/living-dataset/status");
  await page.goto("/living-dataset");
  await expect(page.getByText(new RegExp(`records across ${freshness.datasets.length} files`))).toBeVisible({ timeout: 20_000 });
  for (const grade of ["fresh", "aging", "stale", "undated"]) {
    await expect(page.getByText(`${freshness[`${grade}Count`]} ${grade}`, { exact: true })).toBeVisible();
  }
  expect(freshness.undatedCount).toBeLessThan(freshness.totalDatasets);
  const { file, datedRecords } = freshness.datasets.find((d: any) => d.file === "languages.tsv");
  expect([file, datedRecords > 0]).toEqual(["languages.tsv", true]);
  await expect(page.getByRole("row", { name: /^Languages / })).toContainText(datedRecords.toLocaleString("en-US"));
  await expect(page.getByTestId("licences")).toContainText(`unknown ${freshness.licences.unknown.toLocaleString("en-US")}`);
  await expect(page.getByText("Nothing released yet")).toHaveCount(currentRelease.released ? 0 : 1);
});

test("the nearest languages are at the distance the pair view gives", async ({ page, request }) => {
  await pickTwo(page, "distance");
  await page.getByRole("tab", { name: /Nearest/ }).click();
  const answered = page.waitForResponse(/enhanced\/nearest/);
  await page.getByRole("button", { name: "Find Nearest" }).click();
  const { targetLanguage, nearestLanguages } = await (await answered).json();
  const { language, distance } = nearestLanguages[0];
  const data = { language1Id: targetLanguage.id, language2Id: language.id, mode: "combined", phoneticMode: "asjp" };
  const pair = await (await request.post("/api/linguistic-distance/enhanced/pairwise", { data, maxRetries: 2 })).json();
  expect(distance).toBeCloseTo(pair.distances.combined, 9);
  await expect(page.getByText(distance.toFixed(3)).first()).toBeVisible();
  await expect(page.getByText("Insufficient Data")).toHaveCount(0);
});

test("no page asks another site for anything but map tiles", async ({ page, baseURL }) => {
  const foreign = new Set<string>();
  page.context().on("request", (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith("http") || url.origin === baseURL) return;
    if (/(^|\.)(tile\.openstreetmap\.org|cartocdn\.com)$/.test(url.hostname) && /\/\d+\/\d+\/\d+(@2x)?\.png$/.test(url.pathname)) return;
    if (url.pathname.startsWith("/elevation-tiles-prod/")) return;
    foreign.add(url.href);
  });
  for (const path of ["/", "/?view=map&layers=civilizations", "/?view=map-3d&layers=civilizations", "/explore", "/stories", "/quiz", "/immersive", "/culture-profile/cp-roman/report"]) {
    await page.goto(path);
    await expect(page.locator("#root")).not.toBeEmpty();
    await page.waitForTimeout(1_500);
  }
  expect([...foreign]).toEqual([]);
});

test("a group keeps its colour in the Explorer when others are filtered out", async ({ page }) => {
  const colour = async (query: string) => {
    await page.goto(`/?panel=explore&ds=deities&viz=network${query}`);
    const swatch = page.locator("div:has(> span:text-is('greek')) > span").first();
    await expect(swatch).toBeVisible({ timeout: 20_000 });
    return swatch.evaluate((el) => getComputedStyle(el).backgroundColor);
  };
  expect(await colour("&dsq=th")).toBe(await colour(""));
});

for (const [name, path, api] of [
  ["AI review", "/ai-review", "**/api/ai-review*"],
  ["Mesopotamia", "/mesopotamia", "**/api/settlements*"],
  ["a culture report", "/culture-profile/cp-roman/report", "**/api/music-traditions*"],
]) {
  test(`${name} says when its records do not load`, async ({ page }) => {
    await page.route(api, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.goto(path);
    await expect(page.getByText(/could not|couldn't|failed|unable/i).first()).toBeVisible({ timeout: 30_000 });
  });
}

test("each timeline row has room for its name, and the years stay in sight", async ({ page }) => {
  await page.goto("/?view=timeline");
  const names = page.locator(".y-axis text");
  await expect(names.nth(20)).toBeAttached({ timeout: 20_000 });
  const tops = await names.evaluateAll((els) => els.slice(0, 200).map((el) => el.getBoundingClientRect().top).sort((a, b) => a - b));
  expect(Math.min(...tops.slice(1).map((top, i) => top - tops[i]))).toBeGreaterThan(11);
  await page.getByLabel("Timeline rows").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(page.locator(".x-axis text").first()).toBeInViewport();
});

test("what goes together fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?panel=correlation");
  await expect(page.getByTestId("matches")).toBeVisible({ timeout: 20_000 });
  const wide = await page.getByTestId("what-goes-together").evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth);
  expect(wide).toBe(0);
});

test("a language with no family is in the tree", async ({ page }) => {
  await page.goto("/?view=tree");
  const group = page.locator("svg text").filter({ hasText: /^No family recorded$/ });
  await expect(group).toBeAttached({ timeout: 20_000 });
  await group.dispatchEvent("click");
  await expect(page.locator("svg text").filter({ hasText: /^Basque$/ })).toBeAttached();
});

test("a language keeps its colour when another is taken away", async ({ page }) => {
  await page.goto("/?panel=phonology");
  const boxes = page.getByRole("checkbox");
  await expect(boxes.nth(1)).toBeVisible({ timeout: 20_000 });
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  const pills = page.locator("div.mb-3 > .text-white.cursor-pointer");
  await expect(pills).toHaveCount(2);
  const look = (el: Element) => [el.textContent, getComputedStyle(el).backgroundColor];
  const before = await pills.nth(1).evaluate(look);
  await boxes.nth(0).click();
  await expect(pills).toHaveCount(1);
  expect(await pills.evaluate(look)).toEqual(before);
});

test("no two names in the network print over each other", async ({ page }) => {
  await page.goto("/?view=network");
  // Fewer than 500 dots are drawn as shapes, whose names can be read here
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page.getByRole("checkbox", { name: "Extinct" }).click();
  const names = page.locator(".ng-label");
  await expect(names.nth(5)).toBeAttached({ timeout: 20_000 });
  const crossing = () => names.evaluateAll((els) => {
    const boxes = els.filter((el) => getComputedStyle(el).visibility === "visible").map((el) => el.getBoundingClientRect());
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3)).length;
  });
  await expect.poll(crossing, { timeout: 30_000 }).toBe(0);
  expect(await names.evaluateAll((els) => els.filter((el) => getComputedStyle(el).visibility === "visible").length)).toBeGreaterThan(5);
});

test("the network keeps its shape when a dot is clicked", async ({ page }) => {
  await page.goto("/?view=network&status=extinct");
  const dots = page.locator(".ng-node");
  await expect(dots.first()).toBeAttached({ timeout: 20_000 });
  const spread = () => dots.evaluateAll((els) => new Set(els.map((el) => `${el.getAttribute("cx")},${el.getAttribute("cy")}`)).size);
  await expect.poll(spread).toBe(await dots.count());
  // Only once the layout has settled does nothing else put the dots in their places
  const at = () => dots.last().getAttribute("cx");
  await expect(async () => { const before = await at(); await page.waitForTimeout(400); expect(await at()).toBe(before); }).toPass({ timeout: 40_000 });
  await dots.last().dispatchEvent("click");
  await expect(page.getByRole("heading", { name: "Basic Information" })).toBeVisible();
  expect(await spread()).toBe(await dots.count());
});

test("no two names in the whole network print over each other", async ({ page }) => {
  // Thousands of dots are painted on a canvas, so the names are read as they are painted
  await page.addInitScript(() => {
    const names: DOMRect[] = [];
    Object.assign(window, { paintedNames: names });
    const proto = CanvasRenderingContext2D.prototype;
    const { clearRect, fillText } = proto;
    proto.clearRect = function (...box) { names.length = 0; clearRect.apply(this, box); };
    proto.fillText = function (text, x, y, max) {
      const { a, d, e, f } = this.getTransform();
      const { width } = this.measureText(text);
      const left = this.textAlign === "center" ? x - width / 2 : x;
      names.push(new DOMRect(left * a + e, (y - 9) * d + f, width * a, 9 * d));
      fillText.call(this, text, x, y, ...(max === undefined ? [] : [max]) as [number]);
    };
  });
  await page.goto("/?view=network");
  const painted = () => page.evaluate(() => {
    const boxes = [...(window as unknown as { paintedNames: DOMRect[] }).paintedNames];
    const crossing = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2));
    return { names: boxes.length, crossing: crossing.length };
  });
  await expect.poll(async () => (await painted()).names, { timeout: 40_000 }).toBeGreaterThan(5);
  expect((await painted()).crossing).toBe(0);
  const box = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);
    expect((await painted()).crossing).toBe(0);
  }
});

test("the timeline reaches back before year 1", async ({ page }) => {
  await page.goto("/?view=timeline");
  await expect(page.locator(".x-axis text").filter({ hasText: "BCE" }).first()).toBeAttached({ timeout: 20_000 });
});

test("a language with a place but no mapped area is on the map and opens", async ({ page, request }) => {
  const get = async (path: string) => (await request.get(path, { maxRetries: 2 })).json();
  const mapped = new Set((await get("/api/map/language-range-polygons")).features.map((f: any) => f.properties.languageId));
  const language = (await get("/api/languages")).find((l: any) => l.coordinates && !l.timeOrigin && !mapped.has(l.id));
  await page.goto(`/?view=map&layers=language-points&year=2020&feature=language-range:${language.id}`);
  await expect(page.getByRole("dialog")).toContainText(language.name, { timeout: 30_000 });
  await expect(page.getByRole("dialog")).toContainText("No area has been published");
  await expect(page.getByText(/[1-9]\d{3} markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
});
