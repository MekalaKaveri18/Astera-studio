import type { Decision } from "@/lib/data";
import { CLS } from "@/lib/ui";

export function Pill({ decision }: { decision: Decision }) {
  return <span className={`pill ${CLS[decision]}`}>{decision}</span>;
}

export function Chips({ ids, tone = "bad" }: { ids: string[]; tone?: "bad" | "warn" | "" }) {
  if (ids.length === 0) return <span className="dash">–</span>;
  return (
    <div className="chips">
      {ids.map((id) => <span key={id} className={`chip ${tone}`}>{id}</span>)}
    </div>
  );
}

export function ModeBadge({ label, live }: { label: string; live: boolean }) {
  return <span className={`mode${live ? " live" : ""}`}>{label}</span>;
}

/** Shown when a data file is malformed: names the file and the field. Never renders partial data. */
export function ErrorPanel({ title, message }: { title: string; message: string }) {
  return (
    <div className="alert" role="alert" style={{ marginTop: 48 }}>
      <h2>{title}</h2>
      <ul><li>{message}</li></ul>
    </div>
  );
}

export function Empty({ what, command }: { what: string; command: string }) {
  return <div className="empty">No {what} yet. Run <code>{command}</code>, then reload this page.</div>;
}
