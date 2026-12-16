import { ledger, waterfall } from "./insights";
import { Waterfall } from "./Waterfall";
import { fireEvent } from "@testing-library/react";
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

it("reconciles claimed, approved and paid balances", () => {
  const rows = ledger([
    { ...claim, amount_claimed: 13812, decision: "decline", payout: 0 },
    { ...claim, amount_claimed: 1295, decision: "refer", payout: 0 },
    {
      ...claim,
      amount_claimed: 8190,
      status: "awaiting_signoff",
      payout: 7140,
    },
    { ...claim, amount_claimed: 7253, payout: 4936, paid_amount: 4936 },
  ]);
  expect(waterfall(rows).map((stage) => stage.amount)).toEqual([
    3055000, 0, -1381200, -129500, -336700, 1207600, -714000, 0, 493600,
  ]);
});
it("handles open requests, upward adjustments, unpaid and signed claims", () => {
  const rows = ledger([
    {
      ...claim,
      status: "waiting",
      decision: null,
      payout: null,
      amount_claimed: 10,
    },
    {
      ...claim,
      status: "in_progress",
      decision: null,
      payout: null,
      amount_claimed: 20,
    },
    { ...claim, amount_claimed: 400 },
    { ...claim, amount_claimed: 1500, payout: 1500, paid_amount: 1500 },
  ]);
  expect(waterfall(rows).map((stage) => stage.amount)).toEqual([
    193000, -3000, 0, 0, 2000, 192000, 0, -42000, 150000,
  ]);
});
it("filters by contribution and clears the selection", () => {
  const rows = ledger([
    {
      ...claim,
      amount_claimed: 1950,
      payout: 1150,
      status: "awaiting_signoff",
    },
    { ...claim, claim_id: "B", amount_claimed: 420 },
  ]);
  render(<Waterfall rows={rows} />);
  fireEvent.click(screen.getByRole("button", { name: /Approval adjustments/ }));
  expect(
    within(screen.getByLabelText("Contributing claims")).getByText("-$800.00"),
  ).toBeTruthy();
  expect(screen.queryByText("B")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Awaiting sign-off/ }));
  expect(
    within(screen.getByLabelText("Contributing claims")).getByText(
      "-$1,150.00",
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Total paid/ }));
  expect(screen.getByText("No matching claims.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  expect(screen.getAllByRole("link")).toHaveLength(2);
});

it("simulates the full portfolio locally while a bar is filtered", async () => {
  const fetchMock = stubApi({
    [route]: {
      approval_limit: 1000,
      claims: [
        claim,
        { ...claim, claim_id: "B", payout: 1500, status: "awaiting_signoff" },
      ],
    },
  });
  render(<InsightsPage />);
  const input = await screen.findByRole("spinbutton");
  const chart = screen.getByLabelText("Financial waterfall");
  fireEvent.click(
    screen.getByRole("button", { name: /Other unpaid approvals/ }),
  );
  const before = chart.textContent;
  fireEvent.change(input, { target: { value: "2500" } });
  expect(screen.getByText(/1 fewer review would/)).toBeTruthy();
  expect(
    within(screen.getByLabelText("Scenario comparison")).getByText("$1,920.00"),
  ).toBeTruthy();
  expect(chart.textContent).toBe(before);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
