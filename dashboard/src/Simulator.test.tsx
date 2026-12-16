import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Simulator } from "./Simulator";
import { scenario, summary } from "./scenario";
import { ledger } from "./insights";

afterEach(cleanup);

it("uses the strict boundary and reconciles every cent", () => {
  const payouts = [100000, 100001];
  expect(scenario(payouts, 100000)).toEqual({
    reviews: 1,
    rate: 50,
    limit: 100000,
    eligible: 100000,
    oversight: 100001,
  });
  expect(scenario(payouts, 0).reviews).toBe(2);
  expect(scenario([], 100000).rate).toBeNull();
});
it("compares all 16 approvals in both directions", () => {
  const payouts = [
    115000,
    224000,
    375000,
    ...Array.from({ length: 12 }, () => 40000),
    13600,
  ];
  const baseline = scenario(payouts, 100000);
  const higher = scenario(payouts, 250000);
  expect(baseline).toMatchObject({
    reviews: 3,
    oversight: 714000,
    eligible: 493600,
    rate: 18.75,
  });
  expect(higher).toMatchObject({
    reviews: 1,
    oversight: 375000,
    eligible: 832600,
    rate: 6.25,
  });
  expect(summary(baseline, higher)).toContain(
    "2 fewer reviews would be required. $3,390.00 more",
  );
  expect(summary(higher, baseline)).toContain(
    "2 more reviews would be required. $3,390.00 less",
  );
  expect(summary(baseline, baseline)).toContain("stay the same");
});
it("supports exact input, range changes, validation and reset", () => {
  const rows = ledger([
    {
      claim_id: "A",
      customer_name: "Test",
      summary: "Trip",
      claim_type: "delay",
      submitted_on: "2026-06-01",
      amount_claimed: 6000,
      status: "decided",
      decision: "approve",
      payout: 5500.01,
      paid_amount: 5500.01,
    },
  ]);
  render(<Simulator limit={5500} rows={rows} />);
  const slider = screen.getByRole("slider");
  const input = screen.getByRole("spinbutton");
  expect(slider.getAttribute("max")).toBe("5500.01");
  fireEvent.change(input, { target: { value: "5500.01" } });
  expect(screen.getByText(/1 fewer review would/)).toBeTruthy();
  fireEvent.change(slider, { target: { value: "0" } });
  expect(screen.getByText(/stay the same/)).toBeTruthy();
  fireEvent.change(input, { target: { value: "0.001" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(input.getAttribute("value")).toBe("5500");
});
