import { DECISION_LABELS, formatDate, formatMoney, type Claim } from "./api";
import { SignOff } from "./SignOff";

function paymentText(claim: Claim): string {
  if (claim.payment) {
    const paid = `Paid ${formatMoney(claim.payment.amount)} on ${formatDate(claim.payment.paid_at)}`;
    return claim.sign_off
      ? `${paid}, signed off by ${claim.sign_off.handler_name}.`
      : `${paid}.`;
  }
  if (claim.status === "awaiting_signoff") {
    return "Payment held until a handler signs off.";
  }
  return "Not paid yet.";
}

export function DecisionPanel({
  claim,
  onChange,
}: Readonly<{ claim: Claim; onChange: () => void }>) {
  const { decision } = claim;

  if (!decision) {
    return (
      <section className="panel">
        <h2>Decision</h2>
        <p className="muted">
          {claim.status === "in_progress"
            ? "The agent is working on this claim."
            : "Not decided yet."}
        </p>
      </section>
    );
  }

  const approved = decision.decision === "approve";
  return (
    <section className="panel">
      <h2>Decision</h2>
      <p className={`decision-${decision.decision}`}>
        <strong>{DECISION_LABELS[decision.decision]}</strong>
      </p>
      {approved && <p className="payout">{formatMoney(decision.payout)}</p>}
      <p>{decision.reason}</p>
      <p className="muted">Policy section: {decision.policy_section}</p>
      {approved && (
        <p className={claim.payment ? undefined : "held"}>
          {paymentText(claim)}
        </p>
      )}
      {claim.status === "awaiting_signoff" && (
        <SignOff claimId={claim.claim_id} onSignedOff={onChange} />
      )}
    </section>
  );
}
