import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Claim, Handler, History, Policy, Step } from "./api";
import { App } from "./App";
import { ClaimPage } from "./ClaimPage";
import { stubApi } from "./testApi";

const claim: Claim = {
  claim_id: "CLM-1001",
  policy_id: "POL-2001",
  customer_id: "CUS-3001",
  customer_name: "Maya Patel",
  claim_type: "trip_delay",
  submitted_on: "2026-06-24",
  incident_date: "2026-06-18",
  incident_location: "Rome, Italy",
  summary: "Flight home canceled",
  story: "My flight home from Rome was canceled.",
  items: [
    { description: "Airport hotel", category: "accommodation", amount: 245 },
  ],
  amount_claimed: 245,
  documents: [
    {
      name: "Hotel receipt",
      type: "receipt",
      content: "One night, $245.00.",
    },
  ],
  status: "decided",
  decision: {
    decision: "approve",
    payout: 245,
    reason: "The delay was over six hours and the hotel is covered.",
    policy_section: "3. Trip Delay",
    decided_at: "2026-12-13T16:27:55+00:00",
  },
  payment: { amount: 245, paid_at: "2026-12-13T16:27:56+00:00" },
  sign_off: null,
};

const awaiting: Claim = {
  ...claim,
  status: "awaiting_signoff",
  decision: {
    decision: "approve",
    payout: 1250,
    reason: "Covered.",
    policy_section: "7. Emergency Medical",
    decided_at: "2026-12-13T16:27:55+00:00",
  },
  payment: null,
};

const policy: Policy = {
  policy_id: "POL-2001",
  plan: "premium",
  add_ons: [],
  purchased_on: "2026-04-22",
  trip: {
    destination: "Rome, Italy",
    departs_on: "2026-06-10",
    returns_on: "2026-06-18",
    trip_cost: 3100,
  },
  travelers: ["Maya Patel"],
  plan_details: { name: "UnderCover Premium", deductible: 50 },
  add_on_details: [],
};

const history: History = {
  customer_id: "CUS-3001",
  customer_since: "2023-04-11",
  previous_claims: [
    {
      claim_id: "CLM-0412",
      filed_on: "2024-08-19",
      claim_type: "baggage_delay",
      summary: "Checked bag arrived 30 hours late",
      outcome: "approved",
      amount_paid: 140,
    },
  ],
};

const handlers: Handler[] = [
  {
    handler_id: "HND-01",
    name: "Dana Whitfield",
    role: "Senior Claims Handler",
  },
  { handler_id: "HND-02", name: "Marcus Oyelaran", role: "Claims Handler" },
];

const steps: Step[] = [
  {
    step_id: 1,
    kind: "tool_call",
    text: 'get_claim({"claim_id": "CLM-1001"})',
    created_at: "2026-12-13T16:27:50+00:00",
  },
  {
    step_id: 2,
    kind: "tool_result",
    text: `get_policy_wording: ${"wording ".repeat(60)}`,
    created_at: "2026-12-13T16:27:51+00:00",
  },
  {
    step_id: 3,
    kind: "reply",
    text: "Approved and paid $245.00.",
    created_at: "2026-12-13T16:27:57+00:00",
  },
];

function stubClaim(current: Claim, extra: Record<string, unknown> = {}) {
  return stubApi({
    "GET /api/claims/CLM-1001": current,
    "GET /api/claims/CLM-1001/steps": steps,
    "GET /api/policies/POL-2001": policy,
    "GET /api/customers/CUS-3001/claims": history,
    "GET /api/handlers": handlers,
    ...extra,
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

it("shows the claim, the decision and the payment", async () => {
  stubClaim(claim);
  render(<ClaimPage claimId="CLM-1001" />);
  expect(await screen.findByText("Approved")).toBeDefined();
  expect(
    screen.getByText("My flight home from Rome was canceled."),
  ).toBeDefined();
  expect(screen.getByText("Hotel receipt")).toBeDefined();
  expect(
    screen.getByText("The delay was over six hours and the hotel is covered."),
  ).toBeDefined();
  expect(screen.getByText("Policy section: 3. Trip Delay")).toBeDefined();
  expect(screen.getByText("Paid $245.00 on Dec 13, 2026.")).toBeDefined();
  expect(await screen.findByText("UnderCover Premium")).toBeDefined();
  expect(
    await screen.findByText(/Checked bag arrived 30 hours late/),
  ).toBeDefined();
  expect(screen.queryByRole("button")).toBeNull();
});

it("shows the agent's steps in order, with long results collapsed", async () => {
  stubClaim(claim);
  render(<ClaimPage claimId="CLM-1001" />);
  expect(await screen.findByText("Approved and paid $245.00.")).toBeDefined();
  const kinds = screen
    .getAllByText(/^(Tool call|Result|Agent)$/)
    .map((label) => label.textContent);
  expect(kinds).toEqual(["Tool call", "Result", "Agent"]);
  const details = document.querySelector("details");
  expect(details?.open).toBe(false);
  expect(details?.querySelector("summary")?.textContent).toMatch(
    /^get_policy_wording: wording/,
  );
});

it("says when the agent is still working", async () => {
  stubClaim({ ...claim, status: "in_progress", decision: null, payment: null });
  render(<ClaimPage claimId="CLM-1001" />);
  expect(
    await screen.findByText("The agent is working on this claim."),
  ).toBeDefined();
});

it("holds a payment over the limit until a handler signs off", async () => {
  const fetchMock = stubClaim(awaiting, {
    "POST /api/claims/CLM-1001/sign-off": claim,
  });
  render(<ClaimPage claimId="CLM-1001" />);
  expect(
    await screen.findByText("Payment held until a handler signs off."),
  ).toBeDefined();
  await screen.findByRole("option", {
    name: "Marcus Oyelaran, Claims Handler",
  });
  fireEvent.change(screen.getByLabelText("Handler"), {
    target: { value: "HND-02" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Sign off and release payment" }),
  );
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/claims/CLM-1001/sign-off",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ handler_id: "HND-02" }),
      }),
    );
  });
  const claimLoads = fetchMock.mock.calls.filter(
    ([path, init]) => path === "/api/claims/CLM-1001" && !init,
  );
  await waitFor(() => {
    expect(claimLoads.length).toBeGreaterThan(0);
  });
});

it("says when a sign-off fails", async () => {
  stubClaim(awaiting);
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByRole("option", {
    name: "Dana Whitfield, Senior Claims Handler",
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Sign off and release payment" }),
  );
  expect(
    await screen.findByText("The sign-off didn't go through. Try again."),
  ).toBeDefined();
});

it("names the handler who signed off", async () => {
  stubClaim({
    ...claim,
    sign_off: {
      handler_id: "HND-01",
      handler_name: "Dana Whitfield",
      signed_off_at: "2026-12-13T16:30:00+00:00",
    },
  });
  render(<ClaimPage claimId="CLM-1001" />);
  expect(
    await screen.findByText(
      "Paid $245.00 on Dec 13, 2026, signed off by Dana Whitfield.",
    ),
  ).toBeDefined();
});

it("opens a claim from its link", async () => {
  window.location.hash = "#/claims/CLM-1001";
  stubClaim(claim);
  render(<App />);
  expect(
    await screen.findByRole("heading", { name: "CLM-1001" }),
  ).toBeDefined();
});

it("says when a claim can't be loaded", async () => {
  stubApi({});
  render(<ClaimPage claimId="CLM-0000" />);
  expect(
    await screen.findByText("Claim CLM-0000 can't be loaded."),
  ).toBeDefined();
});
