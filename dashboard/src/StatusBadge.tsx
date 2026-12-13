import { STATUS_LABELS, type Status } from "./api";

export function StatusBadge({ status }: Readonly<{ status: Status }>) {
  return (
    <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>
  );
}
