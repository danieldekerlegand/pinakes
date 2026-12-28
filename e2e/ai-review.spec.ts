import { expect, test } from "@playwright/test";

test("a draft is approved only once every field has a decision", async ({ page }) => {
  const draft = {
    id: "draft-1", entityType: "civilization", status: "pending", aiSource: "text-extractor", overallConfidence: 60,
    submittedAt: "2026-01-01T00:00:00Z", relationships: [], promotable: true,
    fields: [
      { field: "name", value: "Example", confidence: 0.9, lowConfidence: false },
      { field: "description", value: "A draft", confidence: 0.3, lowConfidence: true },
      { field: "timePeriodStart", value: -10500, confidence: 0.4, lowConfidence: true },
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
  await expect(page.getByText("Decide on 3 more parts. Give your name above.")).toBeVisible();
  await page.getByLabel("Your name").fill("curator");
  await page.getByTestId("field-name").getByText("Keep", { exact: true }).click();
  await expect(approve).toBeDisabled();
  await page.getByTestId("field-description").getByText("Leave out", { exact: true }).click();
  const began = page.getByTestId("field-timePeriodStart");
  await expect(began).toContainText("Began");
  await began.getByText("Change", { exact: true }).click();
  // Written so that the service reads it back as the same year
  await expect(began.getByRole("textbox")).toHaveValue("10500 BCE");
  await approve.click();
  await expect.poll(() => sent).toEqual({
    decision: "approved", reviewer: "curator",
    fields: { name: { decision: "accept" }, description: { decision: "reject" }, timePeriodStart: { decision: "edit", value: "10500 BCE" } },
  });
});

test("a decision carries the reviewer's key, and says so when one is needed", async ({ page }) => {
  const draft = { id: "draft-1", entityType: "civilization", status: "pending", aiSource: "text-extractor", submittedAt: "2026-01-01T00:00:00Z", promotable: true, fields: [{ field: "name", value: "Example", confidence: 0.9, lowConfidence: false }] };
  await page.route("**/api/ai-review*", (route) => route.fulfill({ json: { drafts: [draft], total: 1 } }));
  const keys: (string | undefined)[] = [];
  await page.route("**/api/ai-review/draft-1", (route) => {
    const key = route.request().headers()["x-api-key"];
    keys.push(key);
    return route.fulfill(key === "right" ? { json: draft } : { status: key ? 403 : 401, json: { message: "no" } });
  });
  await page.goto("/ai-review");
  await page.getByLabel("Your name").fill("curator");
  const away = page.getByTestId("reject-draft");
  await away.click();
  await expect(page.getByRole("alert")).toContainText("asks reviewers for a key");
  await page.getByLabel(/^Your key/).fill("wrong");
  await away.click();
  await expect(page.getByRole("alert")).toContainText("not one this atlas knows");
  await page.getByLabel(/^Your key/).fill("right");
  await away.click();
  await expect(page.getByText("The draft of Example is gone").first()).toBeVisible();
  expect(keys).toEqual([undefined, "wrong", "right"]);
});
