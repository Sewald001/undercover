import { formatMoney, type ClaimLine } from "./api";

export interface InsightClaim extends ClaimLine {
  paid_amount: number | null;
}

export interface Snapshot {
  approval_limit: number;
  claims: InsightClaim[];
}

export function cents(amount: number) {
  return Math.round(amount * 100);
}

export function money(value: number) {
  return formatMoney(value / 100);
}

export function ledger(claims: InsightClaim[]) {
  return claims.map((claim) => {
    const approved =
      claim.decision === "approve" ? cents(claim.payout ?? 0) : 0;
    const paid = cents(claim.paid_amount ?? 0);
    const claimed = cents(claim.amount_claimed);
    const held = claim.status === "awaiting_signoff" ? approved - paid : 0;
    return {
      claim,
      claimed,
      pending: claim.decision === null ? -claimed : 0,
      declined: claim.decision === "decline" ? -claimed : 0,
      referred: claim.decision === "refer" ? -claimed : 0,
      adjusted: claim.decision === "approve" ? approved - claimed : 0,
      outstanding: paid + held - approved,
      approved,
      paid,
      held,
      withheld: -held,
    };
  });
}
export type Ledger = ReturnType<typeof ledger>;
export function total(
  rows: Ledger,
  key: Exclude<keyof Ledger[number], "claim">,
) {
  return rows.reduce((sum, row) => sum + row[key], 0);
}

const stages = [
  ["claimed", "Total claimed", "All amounts requested by customers.", "total"],
  [
    "pending",
    "Awaiting a decision",
    "Waiting or in progress. These amounts are unresolved.",
    "open",
  ],
  ["declined", "Declined", "Requests declined in full.", "change"],
  ["referred", "Referred", "These requests still need human judgment.", "open"],
  [
    "adjusted",
    "Approval adjustments",
    "Approved payouts minus amounts requested on those claims.",
    "change",
  ],
  [
    "approved",
    "Total approved",
    "All approved payouts, including unpaid amounts.",
    "total",
  ],
  [
    "withheld",
    "Awaiting sign-off",
    "Approved payouts waiting for a handler.",
    "open",
  ],
  [
    "outstanding",
    "Other unpaid approvals",
    "Approved amounts with no payment or sign-off hold.",
    "open",
  ],
  ["paid", "Total paid", "Payments recorded in the pilot.", "total"],
] as const;

export function waterfall(rows: Ledger) {
  let balance = 0;
  return stages.map(([key, label, description, kind]) => {
    const amount = total(rows, key);
    const start = kind === "total" ? 0 : balance;
    balance = start + amount;
    const contributors = rows.filter(
      (row) => key === "claimed" || row[key] !== 0,
    );
    return {
      key,
      label,
      description,
      kind,
      amount,
      contributors,
      left: Math.min(start, balance),
      right: Math.max(start, balance),
    };
  });
}
