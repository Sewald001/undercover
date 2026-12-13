import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ClaimLine } from "./api";
import { App } from "./App";
import { stubApi } from "./testApi";

const claims: ClaimLine[] = [
  {
    claim_id: "CLM-1001",
    customer_name: "Maya Patel",
    claim_type: "trip_delay",
    summary: "Flight canceled",
    amount_claimed: 420,
    submitted_on: "2026-06-24",
    status: "decided",
    decision: "approve",
    payout: 420,
  },
  {
    claim_id: "CLM-1002",
    customer_name: "Tom Becker",
    claim_type: "baggage",
    summary: "Suitcase lost",
    amount_claimed: 1500,
    submitted_on: "2026-07-20",
    status: "awaiting_signoff",
    decision: "approve",
    payout: 1250,
  },
  {
    claim_id: "CLM-1003",
    customer_name: "Ana Lima",
    claim_type: "passport",
    summary: "Passport stolen",
    amount_claimed: 180,
    submitted_on: "2026-08-02",
    status: "waiting",
    decision: null,
    payout: null,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

it("shows the queue in order, with a count for each status", async () => {
  stubApi({ "GET /api/claims": claims });
  render(<App />);
  expect(await screen.findByText("CLM-1001")).toBeDefined();

  const counts = screen.getByRole("list", { name: "Claims by status" });
  expect(
    within(counts)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["1Waiting", "0In progress", "1Waiting for sign-off", "1Decided"]);

  const rows = screen.getAllByRole("row").slice(1);
  expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual([
    "CLM-1001",
    "CLM-1002",
    "CLM-1003",
  ]);
  expect(rows[1]?.textContent).toContain("$1,500.00");
  expect(rows[1]?.textContent).toContain("Approved $1,250.00");
  expect(rows[2]?.textContent).toContain("Passport");
  expect(
    screen.getByRole("link", { name: "CLM-1002" }).getAttribute("href"),
  ).toBe("#/claims/CLM-1002");
});

it("shows the agent's instructions, read only", async () => {
  window.location.hash = "#/instructions";
  stubApi({
    "GET /api/instructions": { text: "You are the UnderCover Agent." },
  });
  render(<App />);
  expect(
    await screen.findByText("You are the UnderCover Agent."),
  ).toBeDefined();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(
    screen
      .getByRole("link", { name: "Agent instructions" })
      .getAttribute("aria-current"),
  ).toBe("page");
});

it("follows links between pages", async () => {
  stubApi({
    "GET /api/claims": claims,
    "GET /api/instructions": { text: "You are the UnderCover Agent." },
  });
  render(<App />);
  await screen.findByText("CLM-1001");
  act(() => {
    window.location.hash = "#/instructions";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(
    await screen.findByText("You are the UnderCover Agent."),
  ).toBeDefined();
});

it("says when the backend can't be reached", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<App />);
  expect(
    await screen.findByText("The backend can't be reached."),
  ).toBeDefined();
});
