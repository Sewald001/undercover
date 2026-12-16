import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InsightsPage } from "./InsightsPage";
import { stubApi } from "./testApi";
import type { InsightClaim } from "./insights";

const claim: InsightClaim = {
  claim_id: "A",
  customer_name: "Test",
  summary: "Trip",
  claim_type: "delay",
  submitted_on: "2026-06-01",
  amount_claimed: 420.01,
  status: "decided",
  decision: "approve",
  payout: 420,
  paid_amount: null,
};
const route = "GET /api/insights";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("distinguishes failure from loading", async () => {
  stubApi({});
  render(<InsightsPage />);
  expect(screen.getByText(/Loading Insights/)).toBeTruthy();
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("$0.00")).toBeNull();
});
it("shows an empty snapshot", async () => {
  stubApi({ [route]: { approval_limit: 1000, claims: [] } });
  render(<InsightsPage />);
  const cards = await screen.findByLabelText("Portfolio totals");
  expect(within(cards).getAllByText("$0.00")).toHaveLength(4);
});
it("refreshes the paid and held cards after sign-off", async () => {
  vi.useFakeTimers();
  const held: InsightClaim = {
    ...claim,
    claim_id: "B",
    amount_claimed: 1500.02,
    payout: 1500,
    status: "awaiting_signoff",
  };
  const fetchMock = stubApi({
    [route]: { approval_limit: 1000, claims: [claim, held] },
  });
  render(<InsightsPage />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  const cards = screen.getByLabelText("Portfolio totals");
  expect(cards.textContent).toContain(
    "$1,920.03Approved$1,920.00Paid$0.00Awaiting sign-off$1,500.00",
  );
  held.status = "decided";
  held.paid_amount = 1500;
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(cards.textContent).toContain(
    "Approved$1,920.00Paid$1,500.00Awaiting sign-off$0.00",
  );
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
