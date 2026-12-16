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
    return {
      claim,
      claimed: cents(claim.amount_claimed),
      approved,
      paid,
      held: claim.status === "awaiting_signoff" ? approved - paid : 0,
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
