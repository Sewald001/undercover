import { useJson } from "./useJson";

export function InstructionsPage() {
  const { data, failed } = useJson<{ text: string }>("/api/instructions");

  return (
    <>
      <h1>Agent instructions</h1>
      <p className="muted">
        What the UnderCover Agent is told before it works a claim. Read only.
      </p>
      <section className="panel">
        {data && <pre className="instructions">{data.text}</pre>}
        {failed && <p className="problem">The backend can't be reached.</p>}
      </section>
    </>
  );
}
