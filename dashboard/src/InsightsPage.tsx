import { Simulator } from "./Simulator";
import { Waterfall } from "./Waterfall";
import { ledger, money, total, type Snapshot } from "./insights";
import { useJson } from "./useJson";
import "./insights.css";

const cards = [
  ["claimed", "Total claimed"],
  ["approved", "Approved"],
  ["paid", "Paid"],
  ["held", "Awaiting sign-off"],
] as const;

export function InsightsPage() {
  const { data, failed } = useJson<Snapshot>("/api/insights", 3000);
  if (!data)
    return failed ? (
      <p role="alert" className="problem">
        Unable to load Insights. Retrying…
      </p>
    ) : (
      <p>Loading Insights…</p>
    );
  const rows = ledger(data.claims);
  return (
    <div className="insights">
      <h1>Insights</h1>
      {failed && (
        <p role="alert" className="problem">
          Refresh failed. Showing the last available figures.
        </p>
      )}
      <ul className="counts" aria-label="Portfolio totals">
        {cards.map(([key, label]) => (
          <li className={"count metric-" + key} key={key}>
            <span className="count-label">{label}</span>
            <strong className="count-number">{money(total(rows, key))}</strong>
          </li>
        ))}
      </ul>
      <p className="muted">
        {rows.length} claims · Approved includes paid amounts and payouts
        awaiting sign-off. All payments are simulated.
      </p>
      <Waterfall rows={rows} />
      <Simulator
        key={data.approval_limit}
        limit={data.approval_limit}
        rows={rows}
      />
    </div>
  );
}
