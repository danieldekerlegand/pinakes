import { expect, test } from "@playwright/test";

test("a draft is approved only once every field has a decision", async ({ page }) => {
  const draft = {
    id: "draft-1", entityType: "civilization", status: "pending", aiSource: "text-extractor", overallConfidence: 60,
    submittedAt: "2026-01-01T00:00:00Z", relationships: [], promotable: true,
    fields: [
      { field: "name", value: "Example", confidence: 0.9, lowConfidence: false },
      { field: "description", value: "A draft", confidence: 0.3, lowConfidence: true },
    ],
  };
  await page.route("**/api/ai-review*", (route) => route.fulfill({ json: { drafts: [draft], total: 1 } }));
  let sent: any;
  await page.route("**/api/ai-review/draft-1", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: draft });
  });
  await page.goto("/ai-review");
  const approve = page.getByTestId("approve-draft");
  await expect(approve).toBeDisabled();
  await expect(page.getByText("Decide on 2 more fields to approve. Enter your name as reviewer above.")).toBeVisible();
  await page.getByLabel("Reviewer").fill("curator");
  await page.getByTestId("field-name").getByRole("button", { name: "Accept" }).click();
  await expect(approve).toBeDisabled();
  await page.getByTestId("field-description").getByRole("button", { name: "Reject" }).click();
  await approve.click();
  await expect.poll(() => sent).toEqual({
    decision: "approved", reviewer: "curator",
    fields: { name: { decision: "accept" }, description: { decision: "reject" } },
  });
});
