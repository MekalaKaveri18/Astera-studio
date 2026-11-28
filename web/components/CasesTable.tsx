"use client";

import { useState } from "react";
import type { Decision, EvalRow } from "@/lib/data";
import { story } from "@/lib/ui";
import { Chips, Pill } from "./bits";

interface Filter { id: string; label: string; test: (r: EvalRow) => boolean }

const FILTERS: Filter[] = [
  { id: "all", label: "All", test: () => true },
  ...(["PASS", "WARN", "ESCALATED", "BLOCK"] as Decision[]).map((d) => ({
    id: d, label: d, test: (r: EvalRow) => r.decision === d,
  })),
  { id: "fail", label: "Failing", test: (r) => r.status !== "ok" },
];

export default function CasesTable({ rows }: { rows: EvalRow[] }) {
  const [active, setActive] = useState("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const shown = rows.filter(FILTERS.find((f) => f.id === active)!.test);

  function toggle(key: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  return (
    <>
      <div className="filters" role="group" aria-label="Filter rows">
        {FILTERS.map((f) => {
          const count = rows.filter(f.test).length;
          return (
            <button key={f.id} type="button" aria-pressed={active === f.id}
              disabled={count === 0 && f.id !== "all"} onClick={() => setActive(f.id)}>
              {f.label}<span className="ct">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="table-wrap">
        <table className="cases">
          <thead>
            <tr>
              <th scope="col">Row</th>
              <th scope="col">Case</th>
              <th scope="col">Decision</th>
              <th scope="col" className="num">Score</th>
              <th scope="col" className="num">Edits</th>
              <th scope="col">Caught on first pass</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <RowPair key={r.key} r={r} isOpen={open.has(r.key)} onToggle={() => toggle(r.key)} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <div className="empty-row">No rows match this filter.</div>}
      </div>
    </>
  );
}

function RowPair({ r, isOpen, onToggle }: { r: EvalRow; isOpen: boolean; onToggle: () => void }) {
  const detailId = `d-${r.key.replace(".", "-")}`;
  return (
    <>
      <tr className={`row${r.status !== "ok" ? " fail" : ""}`}>
        <td className="key">{r.key}</td>
        <td className="case">
          <button className="row-btn" type="button" aria-expanded={isOpen} aria-controls={detailId} onClick={onToggle}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="nm">{r.name}</span>
          </button>
        </td>
        <td className="dec"><Pill decision={r.decision} /></td>
        <td className="num score">{r.score.toFixed(2)}</td>
        <td className="num edits">{r.loops}</td>
        <td className="caught"><Chips ids={r.caught} /></td>
      </tr>
      {isOpen && (
        <tr className="detail-row" id={detailId}>
          <td colSpan={6}>
            <div className="detail">
              <div><div className="cap">Path</div><p>{story(r)}</p></div>
              <div><div className="cap">Final check</div><p className="mono">{r.reason}</p></div>
              {r.why.length > 0 && (
                <div>
                  <div className="cap">Why this row fails</div>
                  <ul>{r.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </div>
              )}
              {r.leaks.length > 0 && (
                <div><div className="cap">Leaked into cleared copy</div><p className="mono">{r.leaks.join(", ")}</p></div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
