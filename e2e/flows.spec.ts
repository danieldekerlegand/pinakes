import { test, expect, type APIRequestContext } from "@playwright/test";

/**
 * "What goes together" (`/?panel=correlation`, `what-goes-together.tsx`): what
 * `/api/cross-domain/correlate` finds, each match with its evidence and a link to its record.
 */
async function correlate(request: APIRequestContext, data: Record<string, string>) {
  const response = await request.post("/api/cross-domain/correlate", { data });
  expect(response.ok(), "/api/cross-domain/correlate should answer 200").toBeTruthy();
  return (await response.json()).correlations as { entityA: { name: string }; entityB: { name: string }; score: number; evidence: string[] }[];
}

test("every suggested question lists what it finds", async ({ page, request }) => {
  const { queries } = await (await request.get("/api/cross-domain/prebuilt-queries")).json();
  expect(queries.length).toBeGreaterThan(0);
  await page.goto("/?panel=correlation");
  for (const { name, request: asked } of queries) {
    const found = await correlate(request, asked);
    expect(found.length, name).toBeGreaterThan(0);
    await page.getByRole("button", { name }).click();
    const matches = page.getByTestId("matches").locator("[data-match]");
    await expect(matches).toHaveCount(found.length);
    const { entityB, score, evidence } = found[0];
    const languages = asked.relationshipType === "co-occurrence" && /(\d+)\/(\d+)$/.exec(evidence.find((line) => line.startsWith("Jaccard"))!);
    await expect(matches.filter({ hasText: entityB.name }).filter({ hasText: languages ? `${languages[1]} of ${languages[2]} language` : `${Math.round(score * 100)}%` }).first()).toBeAttached();
  }
});

test("the kinds can be chosen, never one with itself, and a match opens its record", async ({ page }) => {
  await page.goto("/?panel=correlation");
  await page.getByLabel("First kind").selectOption("music");
  await expect(page.getByLabel("Second kind")).toHaveValue("religion");
  await page.getByTestId("matches").getByRole("link", { name: "Gagaku" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Gagaku" })).toBeVisible();
});

test("a pair with nothing in common says so", async ({ page }) => {
  await page.goto("/?panel=correlation");
  await page.getByLabel("First kind").selectOption("civilization");
  await page.getByLabel("Second kind").selectOption("haplogroup");
  await page.getByLabel("What they share").selectOption("geographic-overlap");
  await expect(page.getByText("The atlas cannot tell whether civilizations and genetic lineages are near each other: the two are not recorded in the same way.")).toBeVisible();
});
