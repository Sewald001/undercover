import { expect, test, type APIRequestContext } from "@playwright/test";

async function decide(
  request: APIRequestContext,
  claimId: string,
  decision: "approve" | "decline" | "refer",
  payout: number,
) {
  expect((await request.post(`/api/claims/${claimId}/start`)).ok()).toBe(true);
  const response = await request.post(`/api/claims/${claimId}/decision`, {
    data: {
      decision,
      payout,
      reason: "Recorded by the end-to-end test.",
      policy_section: "5. Baggage and Personal Effects",
    },
  });
  expect(response.ok()).toBe(true);
}

test("the queue lists every claim with its status", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Claims queue" }),
  ).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(26);
  await expect(page.getByRole("link", { name: "CLM-1001" })).toBeVisible();
});

test("a decided claim shows its decision and reason", async ({
  page,
  request,
}) => {
  await decide(request, "CLM-1004", "decline", 0);
  await page.goto("/#/claims/CLM-1004");
  await expect(page.getByText("Declined", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Recorded by the end-to-end test."),
  ).toBeVisible();
  await expect(
    page.getByText("Policy section: 5. Baggage and Personal Effects"),
  ).toBeVisible();
});

test("the agent's steps show in order on the claim page", async ({
  page,
  request,
}) => {
  for (const text of ["get_claim({})", "get_claim: {}", "Declined."]) {
    await request.post("/api/claims/CLM-1006/steps", {
      data: { kind: "note", text },
    });
  }
  await page.goto("/#/claims/CLM-1006");
  await expect(page.locator(".step-text")).toHaveText([
    "get_claim({})",
    "get_claim: {}",
    "Declined.",
  ]);
});

test("a payout over the limit is held until a handler signs off", async ({
  page,
  request,
}) => {
  await decide(request, "CLM-1005", "approve", 1500);
  const payment = await request.post("/api/claims/CLM-1005/payment", {
    data: { amount: 1500 },
  });
  expect(payment.status()).toBe(403);

  await page.goto("/#/claims/CLM-1005");
  await expect(
    page.getByText("Payment held until a handler signs off."),
  ).toBeVisible();
  await page.getByLabel("Handler").selectOption("HND-02");
  await page
    .getByRole("button", { name: "Sign off and release payment" })
    .click();
  await expect(
    page.getByText(/^Paid \$1,500\.00 on .*, signed off by Marcus Oyelaran\.$/),
  ).toBeVisible();

  await page.getByRole("link", { name: "Back to the queue" }).click();
  await expect(
    page.getByRole("row", { name: /CLM-1005/ }).getByText("Decided"),
  ).toBeVisible();
});

test("the instructions page shows the agent's instructions", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Agent instructions" }).click();
  await expect(page.getByText(/^You are the UnderCover Agent\./)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
});
