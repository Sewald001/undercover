import { useState } from "react";
import { cents, money, type Ledger } from "./insights";
import { scenario, summary, type Scenario } from "./scenario";

const metrics = [
  ["limit", "Sign-off threshold"],
  ["reviews", "Mandatory reviews"],
  ["oversight", "Value under review"],
  ["eligible", "Eligible for automatic payment"],
  ["rate", "Share requiring review"],
] as const;

function display(key: keyof Scenario, value: number | null, change = false) {
  if (value === null) return "N/A";
  const prefix = change && value > 0 ? "+" : "";
  if (key === "rate") return prefix + value.toFixed(2) + (change ? " pp" : "%");
  return prefix + (key === "reviews" ? String(value) : money(value));
}

function Comparison({
  current,
  proposed,
}: Readonly<{ current: Scenario; proposed: Scenario }>) {
  return (
    <>
      <p className="outlook" aria-live="polite">
        {summary(current, proposed)}
      </p>
      <div className="comparison">
        <table aria-label="Scenario comparison">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              {["Current", "Proposed", "Change"].map((name) => (
                <th key={name} scope="col" className="amount">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map(([key, label]) => {
              const before = current[key],
                after = proposed[key];
              const delta =
                before === null || after === null ? null : after - before;
              return (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td className="amount">{display(key, before)}</td>
                  <td className="amount">{display(key, after)}</td>
                  <td className="amount">{display(key, delta, true)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <small className="muted">
        pp = percentage points. Eligibility assumes the proposed rule applied to
        all approvals, including paid claims. It does not predict savings or
        accuracy.
      </small>
    </>
  );
}

export function Simulator({
  rows,
  limit,
}: Readonly<{ rows: Ledger; limit: number }>) {
  const payouts = rows.map((row) => row.approved).filter((value) => value > 0);
  const maximum = Math.max(500000, cents(limit), ...payouts) / 100;
  const [input, setInput] = useState(String(limit));
  const value = Number(input);
  const valid = /^\d+(\.\d{0,2})?$/.test(input) && value <= maximum;
  const update = (amount: string) => {
    setInput(amount);
  };
  return (
    <section className="panel simulator">
      <h2>Sign-off simulator</h2>
      <p>
        What if only payouts above your proposed threshold required review? This
        scenario leaves the actual rule and payments unchanged.
      </p>
      <div className="controls">
        <label>
          Proposed threshold ($)
          <input
            type="number"
            min="0"
            max={maximum}
            step="0.01"
            value={input}
            aria-invalid={!valid}
            onChange={(event) => {
              update(event.currentTarget.value);
            }}
          />
        </label>
        <input
          type="range"
          min="0"
          max={maximum}
          step="0.01"
          value={valid ? value : limit}
          aria-label="Adjust threshold"
          aria-valuetext={money(cents(valid ? value : limit))}
          onChange={(event) => {
            update(event.currentTarget.value);
          }}
        />
        <button
          type="button"
          onClick={() => {
            update(String(limit));
          }}
        >
          Reset
        </button>
      </div>
      {valid ? (
        <Comparison
          current={scenario(payouts, cents(limit))}
          proposed={scenario(payouts, cents(value))}
        />
      ) : (
        <p role="alert">
          Enter $0 to {money(cents(maximum))} with up to two decimal places.
        </p>
      )}
    </section>
  );
}
