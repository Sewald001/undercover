import { useState } from "react";
import { STATUS_LABELS } from "./api";
import { money, waterfall, type Ledger } from "./insights";

type Stage = ReturnType<typeof waterfall>[number];

function StageRow({
  stage,
  scale,
  selected,
  choose,
}: Readonly<{
  stage: Stage;
  scale: number;
  selected: boolean;
  choose: () => void;
}>) {
  const { label, description, kind, left, right, amount, contributors } = stage;
  return (
    <tr>
      <th scope="row">
        <button
          type="button"
          className={"stage " + kind}
          aria-pressed={selected}
          onClick={choose}
        >
          <span>{label}</span>
          <span className="track" aria-hidden="true">
            <span
              style={{
                marginLeft: String((100 * left) / scale) + "%",
                width: String((100 * (right - left)) / scale) + "%",
              }}
            />
          </span>
          <span className="stage-note">{description}</span>
        </button>
      </th>
      <td className="amount">{contributors.length}</td>
      <td className="amount">
        {amount > 0 && kind !== "total" ? "+" : ""}
        {money(amount)}
      </td>
    </tr>
  );
}

export function Waterfall({ rows }: Readonly<{ rows: Ledger }>) {
  const stages = waterfall(rows);
  const [selection, setSelection] = useState<string>();
  const active = stages.find((stage) => stage.key === selection);
  const scale = Math.max(1, ...stages.map((stage) => stage.right));
  const entries = active?.contributors ?? rows;
  return (
    <section className="panel flow">
      <h2>From claim to payment</h2>
      <p className="muted">
        Select a row to inspect the claims below. Pending decisions, referrals
        and unpaid amounts remain open.
      </p>
      <table aria-label="Financial waterfall">
        <thead>
          <tr>
            <th scope="col">Stage</th>
            <th scope="col" className="amount">
              Claims
            </th>
            <th scope="col" className="amount">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {stages.map((stage) => (
            <StageRow
              key={stage.key}
              stage={stage}
              scale={scale}
              selected={active === stage}
              choose={() => {
                setSelection(stage.key);
              }}
            />
          ))}
        </tbody>
      </table>
      <div className="filter-title">
        <h3 aria-live="polite">
          {active?.label ?? "All claims"} · {entries.length}
        </h3>
        {active && (
          <button
            type="button"
            onClick={() => {
              setSelection(undefined);
            }}
          >
            Clear filter
          </button>
        )}
      </div>
      {entries.length === 0 ? (
        <p>No matching claims.</p>
      ) : (
        <div className="claim-list">
          <table aria-label="Contributing claims">
            <thead>
              <tr>
                <th scope="col">Claim</th>
                <th scope="col">Status</th>
                <th scope="col" className="amount">
                  {active ? "Contribution" : "Claimed"}
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((row) => (
                <tr key={row.claim.claim_id}>
                  <td>
                    <a href={"#/claims/" + row.claim.claim_id}>
                      {row.claim.claim_id}
                    </a>
                  </td>
                  <td>{STATUS_LABELS[row.claim.status]}</td>
                  <td className="amount">
                    {money(row[active?.key ?? "claimed"])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
