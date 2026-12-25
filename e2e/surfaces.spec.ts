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

test("text analyzer traces a sentence", async ({ page, request }) => {
  const text = "mother and water";
  const analysis = await (await request.post("/api/text-analysis/origins", { data: { text, language: "eng" } })).json();
  await page.goto("/?panel=text-analyzer");
  await page.getByPlaceholder("Paste your text here...").fill(text);
  await page.getByRole("button", { name: "Analyze", exact: true }).last().click();
  await expect(page.getByText(`${analysis.analyzedWords} of ${analysis.totalWords} words analyzed`)).toBeVisible({ timeout: 20_000 });
  for (const { languageName, percentage } of analysis.origins) {
    await expect(page.getByRole("button", { name: new RegExp(`${languageName}.*${percentage}%`) })).toBeVisible();
  }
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

test("writing systems open, with and without a type", async ({ page, request }) => {
  const { systems } = await json(request, "/api/writing-systems");
  await page.goto("/?panel=writing");
  await expect(page.getByText(`${systems.length} of ${systems.length} systems`, { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(systems[0].name, { exact: true }).first()).toBeAttached();
  await page.getByRole("combobox").filter({ hasText: "All Types" }).click();
  await expect(page.getByRole("option", { name: "Abjad" })).toBeVisible();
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

test("Mesopotamia places every city by its founding", async ({ page, request }) => {
  const { settlements } = await json(request, "/api/settlements?region=Mesopotamia");
  const founded = new Map<string, number>(settlements.map((s: any) => [s.name, s.foundedYear]));
  await page.goto("/mesopotamia");
  const bars = page.getByTitle(/ — founded/);
  await expect(bars.first()).toBeVisible({ timeout: 20_000 });
  const drawn = await bars.evaluateAll((els) =>
    els.map((el) => ({ city: el.getAttribute("title")!.split(" — ")[0], x: el.getBoundingClientRect().x })));
  expect(drawn.length).toBeGreaterThan(20);
  const years = drawn.sort((a, b) => a.x - b.x).map(({ city }) => founded.get(city)!);
  expect(years).toEqual([...years].sort((a, b) => a - b));
});

test("a civilization's tooltip gives the record served", async ({ page, request }) => {
  const { features } = await json(request, "/api/map/civilizations");
  await page.goto("/civilization-timeline");
  await expect(page.locator("svg rect").nth(3)).toBeAttached({ timeout: 20_000 });
  await page.locator("svg rect").nth(3).hover({ force: true });
  const tooltip = page.getByRole("tooltip");
  const name = await tooltip.getByRole("heading").textContent();
  const { properties: record } = features.find((f: any) => f.properties.name === name);
  await expect(tooltip).toContainText("Type:Civilization", { ignoreCase: true });
  await expect(tooltip).toContainText(`Political structure:${record.politicalStructure}`);
  await expect(tooltip).toContainText(`Capital:${record.capital}`);
  const shown = await tooltip.getByText("Population:").locator("+ span").textContent();
  const units: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };
  const people = parseFloat(shown!) * (units[shown!.slice(-1)] ?? 1);
  expect(Math.abs(people - record.population) / record.population).toBeLessThan(0.05);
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

test("a language's own address names it", async ({ page }) => {
  await page.goto("/entity/language/lat");
  await expect(page.getByText("Latin", { exact: true })).toBeVisible();
  await expect(page.getByText("cs:language:lat")).toBeVisible();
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
  await expect(page.locator("svg rect").nth(3)).toBeAttached({ timeout: 20_000 });
  const tooltip = page.getByRole("tooltip");
  for (const x of [540, 1200]) {
    await page.mouse.move(x, 138);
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
    await page.goto(`/?panel=explore&ds=civilizations&viz=timeline${query}`);
    const swatch = page.locator("span:text-is('Kingdom')").first().locator("span");
    await expect(swatch).toBeVisible({ timeout: 20_000 });
    return swatch.evaluate((el) => getComputedStyle(el).backgroundColor);
  };
  expect(await colour("&dsq=kingdom")).toBe(await colour(""));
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

test("the correlation explorer fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?panel=correlation");
  const card = page.getByText("Faiths and the music that shares their languages");
  await expect(card).toBeVisible({ timeout: 20_000 });
  const spill = await page.locator("[class*=cursor-pointer] p, [class*=cursor-pointer] span").evaluateAll((els) =>
    els.filter((el) => el.getBoundingClientRect().right > el.closest("[class*=cursor-pointer]")!.getBoundingClientRect().right).length);
  expect(spill).toBe(0);
  await card.click();
  const diagram = page.getByTestId("correlation-sankey-svg");
  await expect(diagram).toBeVisible({ timeout: 20_000 });
  expect((await diagram.boundingBox())!.width).toBeGreaterThanOrEqual(640);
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
