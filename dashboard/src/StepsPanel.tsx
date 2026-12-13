import type { Step } from "./api";
import { useJson } from "./useJson";

const KIND_LABELS: Record<Step["kind"], string> = {
  tool_call: "Tool call",
  tool_result: "Result",
  reply: "Agent",
  note: "Note",
};

const LONG = 280;

function StepText({ text }: Readonly<{ text: string }>) {
  if (text.length <= LONG) return <pre className="step-text">{text}</pre>;
  return (
    <details>
      <summary>{text.slice(0, 120)}…</summary>
      <pre className="step-text">{text}</pre>
    </details>
  );
}

export function StepsPanel({ claimId }: Readonly<{ claimId: string }>) {
  const { data: steps } = useJson<Step[]>(`/api/claims/${claimId}/steps`, 2000);

  return (
    <section className="panel">
      <h2>The agent's steps</h2>
      {steps?.length === 0 && (
        <p className="muted">
          No steps yet. Each step appears here while the agent works.
        </p>
      )}
      <ol className="steps">
        {steps?.map((step) => (
          <li key={step.step_id} className={`step step-${step.kind}`}>
            <span className="step-kind">{KIND_LABELS[step.kind]}</span>
            <StepText text={step.text} />
          </li>
        ))}
      </ol>
    </section>
  );
}
