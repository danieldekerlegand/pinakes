import type { Page } from "@playwright/test";

/** Every screen of the app, by the address that opens it with real data. */
export const SCREENS: Record<string, string> = {
  tree: "/?view=tree",
  network: "/?view=network",
  timeline: "/?view=timeline",
  map: "/?view=map",
  "map-civilizations": "/?view=map&layers=civilizations,routes&year=1000",
  "map-3d": "/?view=map-3d&layers=civilizations&year=1000",
  lineage: "/?view=lineage",
  contribute: "/?view=contribute",
  explorer: "/?view=explorer",
  "explore-panel": "/?panel=explore",
  "explorer-timeline": "/?panel=explore&ds=civilizations&viz=timeline",
  "data-overview": "/?panel=data-overview",
  "text-analyzer-panel": "/?panel=text-analyzer",
  "word-comparison": "/?panel=comparison",
  "word-etymology-panel": "/?panel=word-etymology",
  "mesopotamia-panel": "/?panel=mesopotamia",
  distance: "/?panel=distance",
  correlation: "/?panel=correlation",
  phonology: "/?panel=phonology",
  grammar: "/?panel=grammar",
  writing: "/?panel=writing",
  verbs: "/?panel=verbs",
  explore: "/explore?ds=civilizations&viz=timeline",
  embed: "/embed",
  "text-analyzer": "/text-analyzer",
  "word-etymology": "/word-etymology?word=water",
  stories: "/stories",
  story: "/stories/sugar_journey",
  quiz: "/quiz",
  scraper: "/scraper",
  "civilization-timeline": "/civilization-timeline",
  mesopotamia: "/mesopotamia",
  "culture-report": "/culture-profile/cp-roman/report",
  entity: "/entity/language/lat",
  "advanced-tools": "/advanced-tools",
  collections: "/collections",
  "ai-review": "/ai-review",
  ancestry: "/ancestry",
  hypotheses: "/hypotheses",
  "ar-history": "/ar-history",
  immersive: "/immersive",
  "endangered-languages": "/endangered-languages",
  "living-dataset": "/living-dataset",
  "not-found": "/no-such-page",
};

const pickTwo = (button?: string) => async (page: Page) => {
  await page.getByRole("checkbox").nth(0).click();
  await page.getByRole("checkbox").nth(1).click();
  if (button) await page.getByRole("button", { name: button }).click();
};
const analyze = async (page: Page) => {
  await page.getByPlaceholder("Paste your text here...").fill("The night was cold and the water dark; my mother gave me bread and salt.");
  await page.getByRole("button", { name: "Analyze", exact: true }).last().click();
};

/** What a visitor does first on a screen that opens empty, so that its picture holds real data. */
export const FIRST_STEP: Record<string, (page: Page) => Promise<unknown>> = {
  phonology: pickTwo(),
  "word-comparison": pickTwo("Compare Languages"),
  distance: pickTwo("Analyze Distances"),
  verbs: async (page) => {
    await page.getByPlaceholder("Search languages...").fill("English");
    await page.getByText("(eng)").click();
  },
  correlation: (page) => page.getByText("Faiths and the music that shares their languages").click(),
  "text-analyzer": analyze,
  "text-analyzer-panel": analyze,
  "word-etymology-panel": async (page) => {
    await page.getByPlaceholder("Enter a word to trace...").fill("water");
    await page.getByRole("button", { name: "Trace" }).click();
  },
  quiz: (page) => page.getByRole("button", { name: "Start Quiz" }).click(),
  collections: async (page) => {
    await page.getByPlaceholder(/New collection title/).fill("Bronze Age trade");
    await page.getByRole("button", { name: "Create" }).click();
  },
};

/** Routes with no screen of their own here, and why. */
export const LEFT_OUT: Record<string, string> = {
  "/collections/:id": "needs a collection someone has made",
  "/shared/collection/:token": "needs a shared collection",
  "/shared/quiz/:token": "needs a played quiz",
};

export const SIZES = [[1440, 900], [1100, 720], [390, 844]] as const;
export const THEMES = ["light", "dark"] as const;
