import { expect, test, type Page } from "@playwright/test";

/** Pages that had only unit tests: each must show what the service serves. */
const json = async (request: any, path: string) => (await request.get(path, { maxRetries: 2 })).json();

test.beforeEach(({ page }) => {
  // The basemap and terrain hosts can be unreachable; nothing of ours may throw.
  page.on("pageerror", (error) => {
    if (!/WebGL/.test(error.message)) throw error;
  });
});

test("the family tree counts every language served, and finds one by name", async ({ page, request }) => {
  const languages: any[] = await json(request, "/api/languages");
  await page.goto("/?view=tree");
  const tree = page.getByTestId("family-tree");
  const top = tree.locator(":scope > div > ul > li > button, section > ul > li > button");
  await expect(top.first()).toBeVisible({ timeout: 20_000 });
  const counts = await top.locator("> span:last-child").allTextContents();
  expect(counts.reduce((sum, text) => sum + Number(text.replace(/\D/g, "")), 0)).toBe(languages.length);
  await tree.getByRole("textbox").fill("Finnish");
  await expect(tree.getByRole("button", { name: /^Finnish\s*Uralic › / })).toBeVisible();
});

test("the network draws every language of a family, and a branch on its own", async ({ page, request }) => {
  const families: any[] = await json(request, "/api/language-families/tree");
  const size = (family: any): number => family.languages.length + family.children.reduce((sum: number, child: any) => sum + size(child), 0);
  const family = families.find(({ id }) => id === "indo_european");
  await page.goto("/?view=network");
  const network = page.getByTestId("family-network");
  const dots = network.locator('[data-dot="language"]');
  await expect.poll(() => dots.count(), { timeout: 30_000 }).toBe(size(family));
  await network.getByRole("button", { name: /^Anatolian/ }).click();
  await expect.poll(() => dots.count()).toBe(size(family.children.find(({ name }: any) => name === "Anatolian")));
  await network.getByRole("navigation").getByRole("button", { name: "Indo-European" }).click();
  await expect.poll(() => dots.count()).toBe(size(family));
});

test("the timeline puts each dated language under the family served", async ({ page, request }) => {
  const families: any[] = await json(request, "/api/language-families/tree");
  // A large family is parted into its branches, each named after it
  const branches = ({ name, children }: any): string[] => [name, ...(children ?? []).flatMap(branches)];
  const names = new Set(["No family recorded", ...families.flatMap((family) => [family.name, `${family.name}: smaller branches`, ...branches(family).map((branch) => `${family.name}: ${branch}`)])]);
  await page.goto("/?view=timeline");
  const timeline = page.getByRole("region", { name: "Timeline of languages" });
  await expect.poll(() => timeline.locator("li").count(), { timeout: 30_000 }).toBeGreaterThan(50);
  const headings = await timeline.locator("h2").evaluateAll((els) => els.map((el) => el.firstChild!.textContent!));
  expect(headings.length).toBeGreaterThan(5);
  expect(headings.filter((name) => !names.has(name))).toEqual([]);
});

test("a visitor corrects a record from its page, and the correction waits to be checked", async ({ page, request }) => {
  await page.goto("/entity/deity/zeus");
  await page.getByRole("link", { name: "Correct it" }).click();
  await expect(page.getByText("Zeus", { exact: true })).toBeVisible();
  await page.getByLabel("What is wrong with it?").click();
  await page.getByRole("option", { name: "Name: Zeus" }).click();
  const value = `Zeus Olympios ${Date.now()}`;
  await page.getByLabel("What should it say?").fill(value);
  await page.getByLabel("Title of the source").fill("Pausanias, Description of Greece");
  await page.getByRole("button", { name: "Send it in" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await page.getByRole("tab", { name: /^Review/ }).click();
  const mine = page.getByRole("listitem").filter({ hasText: value });
  await expect(mine).toContainText("Pausanias");
  await mine.getByRole("button", { name: "Turn it down" }).click();
  await expect(mine).toHaveCount(0);
  const { contributions } = await json(request, "/api/contributions?status=rejected");
  expect(contributions.some((each: any) => each.suggestedValue === value)).toBe(true);
});

test("every kind of new record the form offers can be sent", async ({ page }) => {
  await page.route("**/api/contributions", (route) => route.request().method() === "POST" ? route.continue({ postData: { ...route.request().postDataJSON(), sources: [] } }) : route.continue());
  await page.goto("/contribute");
  const kind = page.getByLabel("What is it?");
  await kind.click();
  const kinds = await page.getByRole("option").allTextContents();
  await page.keyboard.press("Escape");
  for (const name of kinds) {
    await kind.click();
    await page.getByRole("option", { name, exact: true }).click();
    for (const field of await page.locator("input[required]").all()) {
      const example = await field.getAttribute("placeholder");
      await field.fill(example || "A name");
    }
    // Without its source it is turned down, and for that alone: the form asked for all the rest
    const [answer] = await Promise.all([page.waitForResponse("**/api/contributions"), page.getByRole("button", { name: "Send it in" }).click()]);
    expect((await answer.json()).errors, name).toEqual(["At least one source citation is required"]);
  }
});

test("data overview gives the served counts and coverage", async ({ page, request }) => {
  const stats = await json(request, "/api/data/stats");
  await page.goto("/?panel=data-overview");
  const { temporal, writingSystem } = stats.datasets.find((d: any) => d.name === "Languages").coverage;
  for (const count of [temporal, writingSystem]) {
    expect(count).toBeGreaterThan(0);
    await expect(page.getByRole("definition").filter({ hasText: count.toLocaleString("en") })).toBeVisible({ timeout: 20_000 });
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
test("comparison sets the words served side by side", async ({ page, request }) => {
  const words: any[] = await json(request, "/api/word-comparisons?languages=deu&languages=nld&languages=swe&languages=fra");
  await page.goto("/?panel=comparison");
  await page.getByRole("button", { name: "Take away English" }).click();
  await page.getByRole("button", { name: "Add a language" }).click();
  await page.getByPlaceholder("Find a language").fill("French");
  await page.getByRole("option", { name: "French", exact: true }).click();
  await expect(page.getByText(`${words.length.toLocaleString("en")} meanings`)).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveText(["Meaning, and how alike", "German", "Dutch", "Swedish", "French"]);
  for (const word of words.slice(0, 5)) {
    await page.getByRole("textbox", { name: "Find a meaning or a word" }).fill(word.baseWord);
    const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${word.baseWord}( \\d+% alike)?$`) }) });
    for (const language of ["deu", "nld", "swe", "fra"]) {
      const form = word.translations[language]?.form;
      if (form) await expect(row).toContainText(form);
    }
  }
});

test("distance gives the figures served, turned so that 100 is the same", async ({ page, request }) => {
  const languageIds = ["eng", "deu", "nld", "swe", "fra", "ita", "spa", "rus"];
  const data = { languageIds, metric: "ldnd", phoneticMode: "asjp" };
  const { matrix } = await (await request.post("/api/linguistic-distance/matrix", { data, maxRetries: 2 })).json();
  await page.goto("/?panel=distance");
  const cells = page.getByTestId("distance-grid").locator("tbody td");
  await expect(cells).toHaveText(matrix.flatMap((row: number[], i: number) => row.map((d, j) => (i === j ? "the same" : String(Math.max(0, Math.round((1 - d) * 100)))))));
});

/** Choose a language in one of the two pickers of a comparison. */
async function choose(page: Page, which: "First" | "Second", name: string) {
  await page.getByRole("button", { name: `${which} language` }).click();
  await page.getByPlaceholder("Find a language").fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

test("phonology sorts the sounds served into shared and not", async ({ page, request }) => {
  const { inventories } = await json(request, "/api/phonological-inventories");
  await page.goto("/?panel=phonology");
  await choose(page, "Second", "Spanish");
  const [eng, spa] = ["eng", "spa"].map((id) => inventories.find((i: any) => i.languageId === id));
  for (const [label, key] of [["Consonants", "consonants"], ["Vowels", "vowels"]]) {
    await expect(page.getByRole("row", { name: label }).getByRole("cell")).toHaveText([String(eng[key].length), String(spa[key].length)]);
  }
  const shared = eng.consonants.filter((sound: string) => spa.consonants.includes(sound));
  expect(shared.length).toBeGreaterThan(5);
  await expect(page.getByText(`${shared.length} consonants`)).toBeVisible();
  // Every sound of either is there once
  const sounds = new Set([...eng.consonants, ...eng.vowels, ...spa.consonants, ...spa.vowels]);
  await expect(page.locator("button[data-owner]")).toHaveCount(sounds.size);
});

test("a chosen pair cannot be one language twice", async ({ page }) => {
  await page.goto("/?panel=phonology");
  await choose(page, "First", "Japanese");
  await expect(page.getByRole("button", { name: "First language" })).toContainText("Japanese");
  await expect(page.getByRole("button", { name: "Second language" })).toContainText("English");
});

test("grammar counts every profile served", async ({ page, request }) => {
  const { features } = await json(request, "/api/grammar-features");
  await page.goto("/?panel=grammar");
  // One of them has two profiles, and counts once
  const each: any[] = [...new Map(features.map((f: any) => [f.languageId, f])).values()];
  await expect(page.getByText(`${each.length.toLocaleString("en")} languages on record`)).toBeVisible({ timeout: 20_000 });
  const svo = each.filter((f: any) => f.wordOrder === "SVO").length;
  const spread = page.getByTestId("grammar-spread");
  await spread.getByRole("button", { name: `SVO ${svo}` }).click();
  await spread.getByRole("button", { name: "Show all" }).click();
  await expect(spread.locator("p a")).toHaveCount(svo);
  await expect(page.getByTestId("grammar-pair").getByText("SVO", { exact: true })).toBeVisible();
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
  const [eng, lat] = ["eng", "lat"].map((id) => paradigms.find((p: any) => p.languageId === id).conjugationTable);
  await page.goto("/?panel=verbs");
  await choose(page, "Second", "English");
  for (const [person, label] of [["1sg", "I"], ["2pl", "You all"]]) {
    for (const tense of ["present", "future"]) {
      const row = page.getByRole("table", { name: new RegExp(`^${tense}`, "i") }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });
      await expect(row.getByRole("cell")).toHaveText([lat[tense][person], eng[tense][person]]);
    }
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
  await expect(page.getByText(`of the ${spoken} spoken languages with a recorded status are endangered.`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`${n.unknown.toLocaleString("en-US")} with no status recorded`)).toBeVisible();
  expect(endangermentRate).toBeCloseTo(n.endangered / (n.living + n.endangered), 6);
  await expect(page.getByText(new RegExp(`^${Math.round(endangermentRate * 100)}(\\.\\d+)?%$`)).first()).toBeVisible();
});

test("a collection can be made, shared and opened by its link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/collections");
  const title = `Rivers ${Date.now()}`;
  await page.getByLabel("Name of the new collection").fill(title);
  await page.getByRole("button", { name: "Start it" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByLabel("Find something to add").fill("Sumerian");
  await page.getByRole("button", { name: /^Sumerian Languages/ }).first().click();
  await page.getByLabel("Note on Sumerian").fill("The oldest language we can read");
  await page.getByLabel("Note on Sumerian").press("Enter");
  await page.getByRole("switch", { name: "Share by link" }).click();
  await page.getByRole("button", { name: "Copy the link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const mine = page.url();
  await page.goto(await page.evaluate(() => navigator.clipboard.readText()));
  await expect(page.getByText("A collection shared with you")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("The oldest language we can read")).toBeVisible();
  await page.getByRole("link", { name: "Sumerian" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sumerian" })).toBeVisible();
  // Taken away again, so that a run leaves nothing behind
  await page.goto(mine);
  await page.getByRole("button", { name: "Change it" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
});

test("the search finds a record by name and a place by a question", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("input-search").first().click();
  const input = page.getByPlaceholder(/Search or ask/);
  await input.fill("petra");
  await expect(page.getByRole("option", { name: /^Petra/ }).first()).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText(/LTR| — |curated/i);
  await input.fill("Battles near Rome");
  await expect(page.getByRole("option", { name: /km away/ }).first()).toBeVisible();
  await input.fill("petra");
  await page.getByRole("option", { name: /^Petra/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Petra" })).toBeVisible();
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

test("the embed shows the families served, and a language opens on its own page", async ({ page, request }) => {
  const families = await json(request, "/api/language-families/tree");
  const uralic = families.find(({ name }: any) => name === "Uralic");
  expect(uralic).toBeTruthy();
  await page.goto("/embed");
  await expect(page.getByRole("button", { name: /^Uralic/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("textbox").fill("Hungarian");
  const opened = page.waitForEvent("popup");
  await page.getByRole("button", { name: /^Hungarian/ }).first().click();
  await expect(await opened).toHaveURL(/\/entity\/language\/hun/);
});

test("every example of the research console finds something", async ({ page }) => {
  await page.goto("/advanced-tools");
  const examples = page.getByRole("list", { name: "Start from an example" }).getByRole("button");
  const cells = page.getByRole("region", { name: "Rows of the answer" }).getByRole("cell");
  await expect(examples.first()).toBeVisible();
  // The first is answered on opening. The graph's own engine is not on every machine, and then the page says so.
  const none = page.getByText(/not available|offline|not installed|did not run/i).first();
  await expect(cells.first().or(none)).toBeVisible({ timeout: 30_000 });
  test.skip(await none.isVisible(), "no Datalog engine here");
  for (const example of await examples.all()) {
    await example.click();
    await expect(cells.first()).toBeVisible({ timeout: 30_000 });
  }
});

test("hypotheses are all on the map when it opens", async ({ page, request }) => {
  const { sitePredictions } = await json(request, "/api/hypotheses");
  await page.goto("/hypotheses");
  const map = page.getByTestId("prediction-map");
  const dots = map.locator("path.leaflet-interactive:not([stroke-dasharray])");
  await expect(dots).toHaveCount(sitePredictions.length, { timeout: 20_000 });
  const frame = (await map.boundingBox())!;
  const outside = await dots.evaluateAll((els, box) => els.filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width === 0 || b.right < box.x || b.left > box.x + box.width;
  }).length, frame);
  expect(outside).toBe(0);
  // A route picked out has a ring about each of its gaps
  const rings = map.locator("path.leaflet-interactive[stroke-dasharray]");
  for (const { id, count } of [...Map.groupBy(sitePredictions as any[], ({ basedOn }) => basedOn.corridorName)].map(([id, { length: count }]) => ({ id, count })).slice(0, 3)) {
    const route = page.getByRole("button", { name: id });
    if ((await route.getAttribute("aria-pressed")) !== "true") await route.click();
    await expect(rings).toHaveCount(count);
  }
});

test("the fetching page counts the languages with word lists and links each to its record", async ({ page, request }) => {
  const lists: any[] = await json(request, "/api/scraping/coverage");
  const filled = lists.filter((l) => l.wordCount > 0).length;
  await page.goto("/scraper");
  await expect(page.getByText(`${filled} of ${lists.length.toLocaleString("en-US")} languages have words on record.`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "Basque", exact: true })).toHaveAttribute("href", "/entity/language/eus");
  await expect(page.getByRole("button", { name: "Fetch" }).first()).toBeDisabled();
});

test("the data page dates each set by its sources, counts the licences and releases nothing unasked", async ({ page, request }) => {
  const { freshness, currentRelease } = await json(request, "/api/living-dataset/status");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST") sent.push(r.url()); });
  await page.goto("/living-dataset");
  await expect(page.getByText(`${freshness.totalRecords.toLocaleString("en-US")} records`, { exact: true })).toBeVisible({ timeout: 20_000 });
  expect(freshness.undatedCount).toBeLessThan(freshness.totalDatasets);
  const { datedRecords } = freshness.datasets.find((d: any) => d.file === "languages.tsv");
  expect(datedRecords).toBeGreaterThan(0);
  await expect(page.getByRole("row", { name: /^Languages / })).toContainText(datedRecords.toLocaleString("en-US"));
  await expect(page.getByTestId("licences").getByRole("listitem").filter({ hasText: "Not recorded" })).toContainText(freshness.licences.unknown.toLocaleString("en-US"));
  await expect(page.getByText("Nothing released yet")).toHaveCount(currentRelease.released ? 0 : 1);
  await page.getByRole("button", { name: "Release a version" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("cannot be taken back");
  await page.getByRole("button", { name: "Not now" }).click();
  expect(sent.filter((url) => url.includes("living-dataset"))).toEqual([]);
});

test("the cultures show where they lay, are found by name, and lead to their profile", async ({ page }) => {
  await page.goto("/?panel=discover");
  await expect(page.getByTestId("collection-mesoamerican").getByTestId("culture-card-cp-olmec")).toContainText("1500 BCE to 400 BCE", { timeout: 20_000 });
  await expect(page.getByTestId("culture-card-cp-olmec").locator("svg path").first()).toBeAttached();
  await page.getByRole("searchbox", { name: "Find a culture" }).fill("roman");
  await expect(page.getByRole("heading", { name: /for “roman”/ })).toBeVisible();
  await page.getByTestId("culture-card-cp-roman").click();
  await expect(page.getByRole("heading", { name: "Roman Culture" }).first()).toBeVisible();
});

test("the nearest languages are at the distance the pair view gives", async ({ page, request }) => {
  await page.goto("/?panel=distance");
  const answered = page.waitForResponse(/enhanced\/nearest\/eng\?mode=combined/);
  await page.getByRole("button", { name: "All together" }).click();
  const { targetLanguage, nearestLanguages } = await (await answered).json();
  const { language, distance } = nearestLanguages[0];
  const data = { language1Id: targetLanguage.id, language2Id: language.id, mode: "combined", phoneticMode: "asjp" };
  const pair = await (await request.post("/api/linguistic-distance/enhanced/pairwise", { data, maxRetries: 2 })).json();
  expect(distance).toBeCloseTo(pair.distances.combined, 9);
  await expect(page.getByTestId("nearest").getByRole("listitem").first()).toHaveText(new RegExp(`${Math.round((1 - distance) * 100)}$`));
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
    const swatch = page.locator("div:has(> span:text-is('Greek')) > span").first();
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

test("no two names on the timeline of languages overlap, and the years stay in sight", async ({ page }) => {
  await page.goto("/?view=timeline");
  const timeline = page.getByRole("region", { name: "Timeline of languages" });
  const names = timeline.locator("li button > span:last-child");
  await expect(names.nth(50)).toBeAttached({ timeout: 20_000 });
  const overlaps = await names.evaluateAll((els) => {
    const boxes = els.map((el) => el.getBoundingClientRect());
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length;
  });
  expect(overlaps).toBe(0);
  await timeline.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(timeline.getByText("2000 BCE", { exact: true })).toBeInViewport();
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
  await page.getByRole("button", { name: /^No family recorded/ }).click();
  await expect(page.getByRole("button", { name: "Basque", exact: true })).toBeAttached();
});


for (const [width, height] of [[1440, 900], [1100, 720], [390, 844]]) {
  test(`no branch name in the network lies over a language's, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=network");
    const network = page.getByTestId("family-network");
    // Where the letters of the names on the rim are, looked for inside each branch name's box
    const covered = () => network.locator("svg[role=img]").evaluate((svg) => {
      const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el.parentElement!).display !== "none" && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";
      const spots = [...svg.querySelectorAll<SVGTextElement>("g > g text")].filter((el) => shown(el)).flatMap((el) => {
        const [from, to] = [el.getStartPositionOfChar(0), el.getEndPositionOfChar(el.getNumberOfChars() - 1)];
        return [0, 0.25, 0.5, 0.75, 1].map((part) => {
          const at = new DOMPoint(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part - 3).matrixTransform(el.getScreenCTM()!);
          return { name: el.textContent, x: at.x, y: at.y };
        });
      });
      return [...svg.querySelectorAll<SVGTextElement>("[data-branch]")].filter((el) => shown(el)).flatMap((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return spots.filter(({ x, y }) => x > left && x < right && y > top && y < bottom).map(({ name }) => `${el.textContent} over ${name}`);
      });
    });
    for (const branch of ["Germanic", "Italic", "Celtic"]) {
      await network.getByRole("button", { name: new RegExp(`^${branch}\\b`) }).first().click();
      for (let closer = 0; closer < 4; closer++) {
        expect(await covered(), `${branch}, ${closer} times closer`).toEqual([]);
        await network.getByRole("button", { name: "Closer" }).click();
      }
      expect(await network.locator("svg[role=img] g > g text").evaluateAll((names) => names.filter((el) => {
        const { x, y } = el.getBoundingClientRect();
        return getComputedStyle(el.parentElement!).display !== "none" && x > 0 && y > 0 && x < innerWidth && y < innerHeight;
      }).length), `${branch}: names in view`).toBeGreaterThan(2);
      await network.getByRole("navigation").getByRole("button", { name: "Indo-European", exact: true }).click();
    }
  });
}

test("a dot in the network opens its language, and the way back leads to the network", async ({ page }) => {
  await page.goto("/?view=network");
  const network = page.getByTestId("family-network");
  await network.getByRole("button", { name: /^Anatolian/ }).click();
  const dot = network.locator('[data-dot="language"]').first();
  await expect(network.locator('[data-dot="language"]')).toHaveCount(10);
  await network.getByRole("button", { name: "Closer" }).click();
  await dot.click({ force: true });
  await expect(page).toHaveURL(/\/entity\/language\//);
  await page.goBack();
  await expect(network).toBeVisible();
});

test("no two names of branches in the network print over each other, near or far", async ({ page }) => {
  await page.goto("/?view=network");
  const network = page.getByTestId("family-network");
  const names = network.locator("text[data-branch]");
  await expect(names.nth(5)).toBeAttached({ timeout: 20_000 });
  for (let i = 0; i < 4; i++) {
    const { shown, crossing } = await names.evaluateAll((els) => {
      const boxes = els.filter((el) => getComputedStyle(el).display !== "none").map((el) => el.getBoundingClientRect());
      return {
        shown: boxes.length,
        crossing: boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3)).length,
      };
    });
    expect(shown).toBeGreaterThan(2);
    expect(crossing).toBe(0);
    await network.getByRole("button", { name: "Closer" }).click();
  }
});

test("the timeline reaches back before year 1", async ({ page }) => {
  await page.goto("/?view=timeline");
  await expect(page.getByRole("region", { name: "Timeline of languages" }).getByText(/BCE$/).first()).toBeAttached({ timeout: 20_000 });
});

test("a language with a place but no mapped area is on the map and opens", async ({ page, request }) => {
  const get = async (path: string) => (await request.get(path, { maxRetries: 2 })).json();
  const mapped = new Set((await get("/api/map/language-range-polygons")).features.map((f: any) => f.properties.languageId));
  const language = (await get("/api/languages")).find((l: any) => l.coordinates && !l.timeOrigin && !mapped.has(l.id));
  await page.goto(`/?view=map&layers=language-points&year=2020&feature=language-range:${language.id}`);
  await expect(page.getByRole("dialog")).toContainText(language.name, { timeout: 30_000 });
  await expect(page.getByRole("dialog")).toContainText("Nobody has published an area");
  await expect(page.getByText(/[1-9]\d{3} markers and shapes drawn/)).toBeAttached({ timeout: 30_000 });
});

test("a question's answer says what it could not use", async ({ page }) => {
  await page.goto("/stories");
  await page.getByRole("button", { name: "Search" }).first().click();
  const box = page.getByPlaceholder("Search or ask a question");
  const answers = page.getByRole("dialog", { name: "Search" });
  await box.fill("Religions in India");
  await expect(answers.getByRole("option", { name: /^Hinduism/ })).toBeVisible();
  await expect(answers.getByRole("option", { name: /^Memphis/ })).toHaveCount(0);
  await box.fill("battles");
  await expect(answers.getByText("These are the first 50 of 53.")).toBeVisible();
  await box.fill("Greek gods");
  await expect(answers.getByRole("option", { name: /^Zeus/ })).toBeVisible();
  await box.fill("religions in the Bronze Age");
  await expect(answers.getByRole("status")).toHaveText("The atlas has no years for “the Bronze Age”. Try a year or a century.");
  await box.fill("languages near Zagreb");
  await expect(answers.getByRole("status")).toContainText("does not know where “Zagreb” is");
  await box.fill("wars in 1939 CE");
  await expect(answers.getByRole("status")).toContainText("within 50 years of it");
  await expect(answers.getByRole("option").first()).toHaveAccessibleName(/^Battle of Midway/);
});

for (const view of ["map", "map-3d"]) {
  test(`the code for another page keeps the layers and the year of ${view}`, async ({ page }) => {
    await page.goto(`/?view=${view}&layers=civilizations&year=1000`);
    await page.getByRole("button", { name: "Export", exact: true }).click();
    // A map of civilizations has no table of languages to save
    await expect(page.getByRole("menuitem")).toHaveText(["Put it on your own page"]);
    await page.getByRole("menuitem").click();
    const code = await page.getByRole("dialog").locator("pre").innerText();
    await page.setContent(code);
    const inside = page.frameLocator("iframe");
    await expect(inside.getByRole("heading", { level: 1 })).toHaveText("Map");
    await expect(inside.getByText("1000 CE").first()).toBeVisible({ timeout: 30_000 });
  });
}
