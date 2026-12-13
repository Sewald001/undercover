import {
  DECISION_LABELS,
  STATUS_LABELS,
  STATUSES,
  formatMoney,
  formatType,
  type ClaimLine,
} from "./api";
import { StatusBadge } from "./StatusBadge";
import { useJson } from "./useJson";

function outcome(claim: ClaimLine): string {
  if (claim.decision === null) return "";
  const label = DECISION_LABELS[claim.decision];
  return claim.payout ? `${label} ${formatMoney(claim.payout)}` : label;
}

function StatusCounts({ claims }: Readonly<{ claims: ClaimLine[] }>) {
  return (
    <ul className="counts" aria-label="Claims by status">
      {STATUSES.map((status) => (
        <li key={status} className={`count count-${status}`}>
          <span className="count-number">
            {claims.filter((claim) => claim.status === status).length}
          </span>
          <span className="count-label">{STATUS_LABELS[status]}</span>
        </li>
      ))}
    </ul>
  );
}

export function QueuePage() {
  const { data: claims, failed } = useJson<ClaimLine[]>("/api/claims", 3000);

  if (!claims) {
    return failed ? (
      <p className="problem">The backend can't be reached.</p>
    ) : (
      <p className="muted">Loading the queue</p>
    );
  }

  return (
    <>
      <h1>Claims queue</h1>
      <StatusCounts claims={claims} />
      <section className="panel">
        <table className="queue">
          <thead>
            <tr>
              <th scope="col">Claim</th>
              <th scope="col">Customer</th>
              <th scope="col">Type</th>
              <th scope="col">Summary</th>
              <th scope="col" className="amount">
                Claimed
              </th>
              <th scope="col">Status</th>
              <th scope="col">Decision</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => (
              <tr key={claim.claim_id}>
                <td className="mono">
                  <a href={`#/claims/${claim.claim_id}`}>{claim.claim_id}</a>
                </td>
                <td>{claim.customer_name}</td>
                <td>{formatType(claim.claim_type)}</td>
                <td>{claim.summary}</td>
                <td className="amount mono">
                  {formatMoney(claim.amount_claimed)}
                </td>
                <td>
                  <StatusBadge status={claim.status} />
                </td>
                <td>{outcome(claim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
