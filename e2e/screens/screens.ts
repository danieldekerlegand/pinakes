import type { Page } from "@playwright/test";
import { encodeQuizResult } from "../../web/src/lib/quiz-share";

/** Every screen of the app, by the address that opens it with real data. */
export const SCREENS: Record<string, string> = {
  tree: "/?view=tree",
  network: "/?view=network",
  timeline: "/?view=timeline",
  map: "/?view=map",
  "map-civilizations": "/?view=map&layers=civilizations,routes&year=1000",
  "map-3d": "/?view=map-3d&layers=civilizations&year=1000",
  lineage: "/?view=lineage",
  contribute: "/contribute",
  explorer: "/?view=explorer",
  discover: "/?panel=discover",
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
  "word-etymology": "/word-etymology?word=sugar",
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
  "collections-list": "/collections",
  "shared-quiz": `/shared/quiz/${encodeQuizResult({ category: "mixed", difficulty: "medium", correct: 7, total: 10 })}`,
  "ai-review": "/ai-review",
  ancestry: "/ancestry",
  hypotheses: "/hypotheses",
  around: "/around",
  immersive: "/immersive",
  "endangered-languages": "/endangered-languages",
  "living-dataset": "/living-dataset",
  "not-found": "/no-such-page",
};

const field = (name: string, value: unknown, confidence: number) =>
  ({ field: name, value, confidence, lowConfidence: confidence < 0.5, decision: null });
const DRAFT = {
  id: "draft-nabataea", entityType: "civilization", entityId: null, action: "add", status: "pending",
  aiGenerated: true, aiSource: "text-extractor", overallConfidence: 72, submittedAt: "2026-12-01T09:30:00.000Z",
  fields: [
    field("name", "Nabataean Kingdom", 0.96),
    field("timePeriodStart", -300, 0.41),
    field("timePeriodEnd", 106, 0.88),
    field("description", "Arab kingdom of the southern Levant, grown rich on the incense trade and known for its rock-cut capital, Petra.", 0.79),
  ],
  relationships: [], promotable: true,
};

const QUESTION = {
  id: "first", type: "map_click", category: "cuisine", difficulty: "medium", question: "Where does the dish Mollejitas come from?",
  answer: { lat: -9.19, lng: -75.02 }, hint: "The region is South America.",
  explanation: "Mollejitas is a dish of Peruvian cooking (South America). The mark is the middle of that cuisine's area.",
};

/** What a visitor does first on a screen that opens empty, so that its picture holds real data. */
export const FIRST_STEP: Record<string, (page: Page) => Promise<unknown>> = {
  // A draft is answered here, not saved: these pictures leave no data behind.
  "ai-review": async (page) => {
    await page.route("**/api/ai-review*", (route) => route.fulfill({ json: { drafts: [DRAFT], total: 1 } }));
    await page.reload();
  },
  // The questions are drawn at random, and two pictures of the same screen should differ by its design alone
  quiz: async (page) => {
    await page.route(/\/api\/quiz\?/, (route) => route.fulfill({ json: { questions: [QUESTION, { ...QUESTION, id: "second" }], category: "mixed", difficulty: "medium" } }));
    await page.getByRole("button", { name: "Start the quiz" }).click();
  },
  // Taken any earlier, the picture would show an empty world
  map: (page) => page.getByText(/\d,?\d{3} markers and shapes drawn/).waitFor({ state: "attached", timeout: 40_000 }),
  collections: async (page) => {
    const made = page.getByRole("link", { name: /^The first scripts/ });
    const start = page.getByRole("button", { name: /^The first scripts/ });
    await made.or(start).first().click();
    await page.getByRole("heading", { name: "Writing systems" }).waitFor();
    await page.getByText("used to write").first().waitFor();
  },
};

/** What a picture leaves behind in the service, taken away again. */
export const LAST_STEP: Record<string, (page: Page) => Promise<unknown>> = {
  collections: (page) => page.evaluate(async () => {
    const owner = localStorage.getItem("pinakes.collections.ownerId");
    await fetch(`/api/collections/${location.pathname.split("/").pop()}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner }) });
  }),
};

/** Routes with no screen of their own here, and why. */
export const LEFT_OUT: Record<string, string> = {
  "/ar-history": "goes to /around",
  "/explorer": "goes to /explore",
  "/collections/:id": "needs a collection someone has made",
  "/shared/collection/:token": "needs a shared collection",
};

export const SIZES = [[1440, 900], [1100, 720], [390, 844]] as const;
export const THEMES = ["light", "dark"] as const;
