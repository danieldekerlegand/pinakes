import { test, expect, type APIRequestContext } from "@playwright/test";

/**
 * Flow-diagram browser verification — the Sankey surface (pinakes:100 US-3).
 *
 * The only flow diagram a user can actually reach is the **correlation
 * explorer's** Sankey (`/?panel=correlation`, `correlation-explorer-panel.tsx`),
 * which draws `/api/cross-domain/correlate` results as a two-column d3 flow. It
 * had no browser coverage; the spec re-derives the exact node/link join the
 * component builds from the real payload and asserts the drawn SVG matches.
 */

type DomainType = string;

interface CorrelationEntity {
  id: string;
  name: string;
  domain: DomainType;
}
interface Correlation {
  entityA: CorrelationEntity;
  entityB: CorrelationEntity;
  score: number;
}
interface CorrelationResult {
  domainA: DomainType;
  correlations: Correlation[];
  summary: string;
}

interface CorrelationProbe {
  summary: string;
  correlationCount: number;
  correlations: Correlation[];
}

interface SankeyJoin {
  /** One `<rect>` each — the component's deduped node set. */
  nodeCount: number;
  /** One `<path>` each — deduped, self-links dropped. */
  linkCount: number;
  /** Node labels as the component prints them (truncated past 24 chars). */
  labels: string[];
}

/** Run the correlation the panel is about to run. Says nothing about emptiness. */
async function correlate(
  request: APIRequestContext,
  domainA: string,
  domainB: string,
  relationshipType: string,
): Promise<CorrelationProbe> {
  const res = await request.post("/api/cross-domain/correlate", {
    data: { domainA, domainB, relationshipType },
  });
  expect(res.ok(), "/api/cross-domain/correlate should answer 200").toBeTruthy();
  const result = (await res.json()) as CorrelationResult;
  return {
    summary: result.summary,
    correlationCount: result.correlations.length,
    correlations: result.correlations,
  };
}

/** Mirrors the `sankeyData` useMemo in correlation-explorer-panel.tsx. */
function sankeyJoin(probe: CorrelationProbe): SankeyJoin {
  const nodes = new Map<string, CorrelationEntity>();
  const links = new Set<string>();
  for (const c of probe.correlations.slice(0, 30)) {
    const a = `${c.entityA.domain}:${c.entityA.id}`;
    const b = `${c.entityB.domain}:${c.entityB.id}`;
    nodes.set(a, c.entityA);
    nodes.set(b, c.entityB);
    links.add(`${a}|${b}`);
  }
  const keys = [...nodes.keys()];
  // The component drops a link whose two ends resolve to the same node INDEX.
  const drawnLinks = [...links].filter((key) => {
    const [source, target] = key.split("|");
    return keys.indexOf(source) !== keys.indexOf(target);
  });
  return {
    nodeCount: nodes.size,
    linkCount: drawnLinks.length,
    labels: [...nodes.values()].map((n) =>
      n.name.length > 24 ? `${n.name.slice(0, 22)}…` : n.name,
    ),
  };
}

/** A correlation that MUST be non-empty, plus the join the SVG should draw. */
async function realSankey(
  request: APIRequestContext,
  domainA: string,
  domainB: string,
  relationshipType: string,
): Promise<CorrelationProbe & SankeyJoin> {
  const probe = await correlate(request, domainA, domainB, relationshipType);
  expect(
    probe.correlationCount,
    `${domainA}×${domainB} should correlate to something in a populated corpus`,
  ).toBeGreaterThan(0);
  return { ...probe, ...sankeyJoin(probe) };
}

test.describe("correlation flow diagram", () => {
  test("draws a Sankey of the corpus' real cross-domain correlations", async ({
    page,
    request,
  }) => {
    // The panel's defaults, so "Analyze" runs exactly this query.
    const probe = await realSankey(request, "language", "civilization", "co-occurrence");

    await page.goto("/?panel=correlation");
    await expect(page.getByRole("heading", { name: "Query Builder" })).toBeVisible();
    await page.getByRole("button", { name: "Analyze", exact: true }).click();

    // The service's own summary sentence, rendered verbatim.
    await expect(page.getByText(probe.summary)).toBeVisible();
    await expect(
      page.getByText(`Top Correlations (${probe.correlationCount})`),
    ).toBeVisible();

    // The d3 join: one rect per entity, one path per surviving link.
    const sankey = page.getByTestId("correlation-sankey-svg");
    await expect(sankey).toBeVisible();
    await expect(sankey.locator("rect")).toHaveCount(probe.nodeCount);
    await expect(sankey.locator("path")).toHaveCount(probe.linkCount);

    // …labelled with the real entity names the correlation returned.
    for (const label of probe.labels.slice(0, 8)) {
      await expect(sankey.getByText(label, { exact: true }).first()).toBeVisible();
    }
  });

  test("the scatter view is the same result, drawn differently", async ({
    page,
    request,
  }) => {
    const probe = await realSankey(request, "language", "civilization", "co-occurrence");
    await page.goto("/?panel=correlation");
    await page.getByRole("button", { name: "Analyze", exact: true }).click();
    await expect(page.getByTestId("correlation-sankey-svg")).toBeVisible();

    await page.getByRole("button", { name: "Scatter" }).click();
    await expect(page.getByTestId("correlation-scatter-svg")).toBeVisible();
    await expect(page.getByTestId("correlation-sankey-svg")).toHaveCount(0);
    // The underlying result is unchanged — the list below still holds it.
    await expect(
      page.getByText(`Top Correlations (${probe.correlationCount})`),
    ).toBeVisible();

    await page.getByRole("button", { name: "Sankey" }).click();
    await expect(page.getByTestId("correlation-sankey-svg")).toBeVisible();
    await expect(page.getByTestId("correlation-scatter-svg")).toHaveCount(0);
  });

  test("every suggested query draws what it finds", async ({ page, request }) => {
    const { queries } = (await (await request.get("/api/cross-domain/prebuilt-queries")).json()) as {
      queries: { name: string; request: { domainA: string; domainB: string; relationshipType: string } }[];
    };
    expect(queries.length).toBeGreaterThan(0);
    await page.goto("/?panel=correlation");
    for (const { name, request: asked } of queries) {
      const probe = await correlate(request, asked.domainA, asked.domainB, asked.relationshipType);
      expect(probe.correlationCount, name).toBeGreaterThan(0);
      await page.getByText(name, { exact: true }).click();
      await expect(page.getByText(probe.summary)).toBeVisible();
      await expect(page.getByTestId("correlation-sankey-svg").locator("rect")).toHaveCount(sankeyJoin(probe).nodeCount);
    }
  });
});
