import { formatDate, formatMoney, formatType, type Claim } from "./api";
import { HistoryPanel, PolicyPanel } from "./CustomerPanels";
import { DecisionPanel } from "./DecisionPanel";
import { StatusBadge } from "./StatusBadge";
import { StepsPanel } from "./StepsPanel";
import { useJson } from "./useJson";

function ClaimDetails({ claim }: Readonly<{ claim: Claim }>) {
  return (
    <section className="panel">
      <h2>{claim.summary}</h2>
      <dl className="facts">
        <dt>Type</dt>
        <dd>{formatType(claim.claim_type)}</dd>
        <dt>Incident</dt>
        <dd>
          {formatDate(claim.incident_date)}, {claim.incident_location}
        </dd>
        <dt>Submitted</dt>
        <dd>{formatDate(claim.submitted_on)}</dd>
        <dt>Claimed</dt>
        <dd className="mono">{formatMoney(claim.amount_claimed)}</dd>
      </dl>
      <h3>The customer's story</h3>
      <p>{claim.story}</p>
      <h3>Items claimed</h3>
      <table>
        <tbody>
          {claim.items.map((item) => (
            <tr key={item.description}>
              <td>{item.description}</td>
              <td className="muted">{formatType(item.category)}</td>
              <td className="amount mono">{formatMoney(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Documents</h3>
      {claim.documents.map((doc) => (
        <div key={doc.name} className="document">
          <strong>{doc.name}</strong>{" "}
          <span className="muted">{formatType(doc.type)}</span>
          <p>{doc.content}</p>
        </div>
      ))}
    </section>
  );
}

export function ClaimPage({ claimId }: Readonly<{ claimId: string }>) {
  const {
    data: claim,
    failed,
    reload,
  } = useJson<Claim>(`/api/claims/${claimId}`, 2000);

  if (!claim) {
    return failed ? (
      <p className="problem">Claim {claimId} can't be loaded.</p>
    ) : (
      <p className="muted">Loading {claimId}</p>
    );
  }

  return (
    <>
      <p>
        <a href="#/">Back to the queue</a>
      </p>
      <div className="claim-head">
        <h1>{claim.claim_id}</h1>
        <StatusBadge status={claim.status} />
        <span className="muted">{claim.customer_name}</span>
      </div>
      <div className="columns">
        <div>
          <ClaimDetails claim={claim} />
          <StepsPanel claimId={claim.claim_id} />
        </div>
        <div>
          <DecisionPanel claim={claim} onChange={reload} />
          <PolicyPanel policyId={claim.policy_id} />
          <HistoryPanel customerId={claim.customer_id} />
        </div>
      </div>
    </>
  );
}
