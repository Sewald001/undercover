import {
  formatDate,
  formatMoney,
  formatType,
  type History,
  type Policy,
} from "./api";
import { useJson } from "./useJson";

export function PolicyPanel({ policyId }: Readonly<{ policyId: string }>) {
  const { data: policy } = useJson<Policy>(`/api/policies/${policyId}`);
  if (!policy) return null;

  const addOns = policy.add_on_details.map((addOn) => addOn.name).join(", ");
  return (
    <section className="panel">
      <h2>Policy</h2>
      <dl className="facts">
        <dt>Policy</dt>
        <dd className="mono">{policy.policy_id}</dd>
        <dt>Plan</dt>
        <dd>{policy.plan_details.name}</dd>
        <dt>Add-ons</dt>
        <dd>{addOns || "None"}</dd>
        <dt>Deductible</dt>
        <dd className="mono">{formatMoney(policy.plan_details.deductible)}</dd>
        <dt>Trip</dt>
        <dd>{policy.trip.destination}</dd>
        <dt>Dates</dt>
        <dd>
          {formatDate(policy.trip.departs_on)} to{" "}
          {formatDate(policy.trip.returns_on)}
        </dd>
        <dt>Trip cost</dt>
        <dd className="mono">{formatMoney(policy.trip.trip_cost)}</dd>
        <dt>Travelers</dt>
        <dd>{policy.travelers.join(", ")}</dd>
        <dt>Bought</dt>
        <dd>{formatDate(policy.purchased_on)}</dd>
      </dl>
    </section>
  );
}

export function HistoryPanel({ customerId }: Readonly<{ customerId: string }>) {
  const { data: history } = useJson<History>(
    `/api/customers/${customerId}/claims`,
  );
  if (!history) return null;

  return (
    <section className="panel">
      <h2>Claim history</h2>
      <p className="muted">
        Customer since {formatDate(history.customer_since)}
      </p>
      {history.previous_claims.length === 0 ? (
        <p>No previous claims.</p>
      ) : (
        <ul className="steps">
          {history.previous_claims.map((previous) => (
            <li key={previous.claim_id} className="step">
              <span className="step-kind">
                {previous.claim_id}, {formatDate(previous.filed_on)}
              </span>
              <p>
                {formatType(previous.claim_type)}: {previous.summary}.{" "}
                {formatType(previous.outcome)},{" "}
                {formatMoney(previous.amount_paid)} paid.
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
