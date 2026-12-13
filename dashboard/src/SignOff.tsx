import { useState } from "react";
import { postJson, type Handler } from "./api";
import { useJson } from "./useJson";

export function SignOff({
  claimId,
  onSignedOff,
}: Readonly<{ claimId: string; onSignedOff: () => void }>) {
  const { data: handlers } = useJson<Handler[]>("/api/handlers");
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const handlerId = picked || (handlers?.[0]?.handler_id ?? "");

  const signOff = () => {
    setBusy(true);
    setFailed(false);
    postJson(`/api/claims/${claimId}/sign-off`, { handler_id: handlerId }).then(
      () => {
        setBusy(false);
        onSignedOff();
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  };

  return (
    <div className="signoff">
      <label>
        Handler
        <select
          value={handlerId}
          onChange={(event) => {
            setPicked(event.target.value);
          }}
        >
          {handlers?.map((handler) => (
            <option key={handler.handler_id} value={handler.handler_id}>
              {handler.name}, {handler.role}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={signOff}
        disabled={busy || handlerId === ""}
      >
        Sign off and release payment
      </button>
      {failed && (
        <p className="problem">The sign-off didn't go through. Try again.</p>
      )}
    </div>
  );
}
