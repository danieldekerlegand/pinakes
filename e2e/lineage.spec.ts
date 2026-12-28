import { test, expect, type Page } from "@playwright/test";

/**
 * Cultural-lineage explorer + DNA ancestry mapper browser verification
 * (pinakes:100 US-3).
 *
 * Two ancestry-shaped surfaces that had no browser coverage:
 *
 *  - **`CulturalLineageExplorer`** (`/?view=lineage`): `cultural-lineages.tsv` as lines of
 *    descent on a scale of years, asserted against `/api/cultural-lineages`.
 *  - **`/ancestry`** — the DNA-to-culture mapper. The raw file is parsed IN THE
 *    BROWSER (`web/src/lib/dna`) and only the haplogroup id reaches
 *    `/api/ancestry/map`, so the only way to verify the whole chain is to hand a
 *    real browser a real file. The synthetic file below carries the full R1b
 *    lineage; its rsids come from `Y_MARKERS` in
 *    `web/src/lib/dna/haplogroup-inference.ts` (a marker change is meant to
 *    break this).
 */

interface Lineage {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  description: string;
}

const chart = (page: Page) => page.getByTestId("descent-chart");

test.describe("cultural lineage explorer", () => {
  let lineages: Lineage[];
  test.beforeEach(async ({ page, request }) => {
    lineages = await (await request.get("/api/cultural-lineages")).json();
    await page.goto("/?view=lineage");
    await expect(chart(page).getByRole("button").first()).toBeVisible();
  });

  test("every culture has a row of its own, under a scale that stays in view", async ({ page }) => {
    const names = new Set(lineages.flatMap((l) => [l.sourceName, l.targetName]));
    const ids = new Set(lineages.flatMap((l) => [l.sourceId, l.targetId]));
    const rows = chart(page).getByRole("button");
    await expect(rows).toHaveCount(ids.size);
    const drawn = await rows.evaluateAll((els) => els.map((el) => ({ name: el.textContent!, top: el.getBoundingClientRect().top })));
    expect(new Set(drawn.map(({ name }) => name))).toEqual(names);
    expect(new Set(drawn.map(({ top }) => Math.round(top))).size).toBe(ids.size);
    await expect(chart(page).locator("path")).toHaveCount(lineages.length);
    await rows.last().scrollIntoViewIfNeeded();
    await expect(chart(page).getByText("1 CE", { exact: true })).toBeInViewport();
  });

  test("a search leaves the families it has to do with", async ({ page }) => {
    await page.getByPlaceholder("Find a culture or language").fill("latin");
    const rows = chart(page).getByRole("button");
    await expect(rows.filter({ hasText: /^Latin$/ })).toBeVisible();
    await expect(rows.filter({ hasText: /^Proto-Indo-European$/ })).toHaveCount(1);
    await expect(rows.filter({ hasText: /^Proto-Afroasiatic$/ })).toHaveCount(0);
    await page.getByPlaceholder("Find a culture or language").fill("zzzz");
    await expect(page.getByText("Nothing on record matches")).toBeVisible();
  });

  for (const width of [1440, 390]) {
    test(`choosing one tells where it came from and leads on, at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.reload();
      const latin = lineages.find((l) => l.targetName === "Latin")!;
      // On a phone the year stands beside the name
      await chart(page).getByRole("button", { name: /^Latin( \d+ BCE)?$/ }).click();
      const detail = page.getByTestId("lineage-detail");
      await expect(detail).toContainText(latin.sourceName);
      await expect(detail).toContainText(latin.description);
      await detail.getByRole("button", { name: latin.sourceName }).click();
      await expect(detail.getByRole("heading", { name: latin.sourceName })).toBeVisible();
      await expect(detail.getByRole("button", { name: "Latin", exact: true })).toBeVisible();
      await detail.getByRole("button", { name: "Close" }).click();
      await expect(detail).toHaveCount(0);
    });
  }
});

// ---------------------------------------------------------------------------
// DNA ancestry mapper
// ---------------------------------------------------------------------------

/**
 * The full R1b lineage (CT → F → K → P → R → R1b) as a 23andMe export. rsids +
 * derived alleles mirror `Y_MARKERS`; a full path scores confidence 1.
 */
const R1B_CALLS: [string, string][] = [
  ["rs2032658", "TT"], // CT / M168
  ["rs2032652", "TT"], // F  / M89
  ["rs3900", "CC"], //    K  / M9
  ["rs2032631", "AA"], // P  / M45
  ["rs2032658b", "GG"], // R / M207
  ["rs9786153", "CC"], // R1b / M269
];

function raw23andMe(calls: [string, string][]): string {
  const rows = ["# rsid\tchromosome\tposition\tgenotype"];
  calls.forEach(([rsid, genotype], i) => {
    rows.push(`${rsid}\tY\t${1000 + i}\t${genotype}`);
  });
  return rows.join("\n");
}

test.describe("DNA ancestry mapper", () => {
  test("an R1b profile maps to the corpus' real associations", async ({
    page,
    request,
  }) => {
    // What the server will answer for the haplogroup the browser is about to
    // infer — read first, so the DOM assertions track the corpus.
    const res = await request.post("/api/ancestry/map", {
      data: { haplogroupIds: ["r1b"] },
    });
    expect(res.ok(), "/api/ancestry/map should answer 200").toBeTruthy();
    const mapping = (await res.json()) as {
      matchedHaplogroups: { name: string }[];
      spoke: { familyName: string; sampleLanguages: string[] }[];
      caveats: string[];
    };
    expect(
      mapping.matchedHaplogroups.length,
      "r1b should match a corpus haplogroup",
    ).toBeGreaterThan(0);
    expect(
      mapping.spoke.length,
      "r1b should associate with at least one language family",
    ).toBeGreaterThan(0);

    await page.goto("/ancestry");
    await expect(page.getByTestId("ancestry-page")).toBeVisible();

    await page.getByTestId("ancestry-file-input").setInputFiles({
      name: "genome.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(raw23andMe(R1B_CALLS), "utf8"),
    });

    // Parsed in-browser: the format detection and the SNP count are local work.
    await expect(page.getByTestId("ancestry-file-meta")).toContainText("23andMe");
    await expect(page.getByTestId("ancestry-file-meta")).toContainText(
      `${R1B_CALLS.length} markers read`,
    );

    // The inferred line, with every marker on the way to it
    await expect(page.getByTestId("ancestry-reading")).toContainText("Your line is R1b. 100%");

    // …and the server enrichment, asserted against what the API really returned.
    const results = page.getByTestId("ancestry-results");
    await expect(results).toBeVisible();
    for (const spoke of mapping.spoke) {
      await expect(results.getByText(spoke.familyName, { exact: true })).toBeVisible();
    }
    const [firstFamily] = mapping.spoke;
    if (firstFamily.sampleLanguages.length > 0) {
      await expect(
        results.getByText(`Such as ${[...new Set(firstFamily.sampleLanguages)].join(", ")}`),
      ).toBeVisible();
    }

    // Speculative results always ship their caveats.
    const caveats = page.getByTestId("ancestry-caveats");
    await page.getByText("What this can and cannot tell you").click();
    await expect(caveats.locator("li")).toHaveCount(mapping.caveats.length);
    await expect(caveats).toContainText("never uploaded or stored");
  });

  test("a file with no Y calls explains itself instead of failing", async ({ page }) => {
    await page.goto("/ancestry");
    await page.getByTestId("ancestry-file-input").setInputFiles({
      name: "autosomal-only.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        ["# rsid\tchromosome\tposition\tgenotype", "rs4477212\t1\t82154\tAA"].join("\n"),
        "utf8",
      ),
    });
    await expect(page.getByText("No Y-chromosome data was found in this file")).toBeVisible();
  });

  test("any line on record can be followed without a file", async ({ page }) => {
    await page.goto("/ancestry");
    await page.getByRole("button", { name: "Line" }).click();
    await page.getByPlaceholder("Find a line").fill("J1");
    await page.getByRole("option", { name: /^J1(, from .+)?$/ }).click();
    await expect(page.getByTestId("ancestry-results").getByRole("heading", { level: 2 })).toHaveText("J1");
  });
});
