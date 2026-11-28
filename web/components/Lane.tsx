import type { CSSProperties } from "react";
import type { Decision, GateResult } from "@/lib/data";
import { CLS, paletteFor, story } from "@/lib/ui";
import AdCard from "./AdCard";
import { Chips, Pill } from "./bits";

const ENDINGS: Record<Decision, ["ok" | "warn" | "bad", string]> = {
  PASS: ["ok", "Cleared to run"],
  WARN: ["warn", "Cleared with a warning"],
  ESCALATED: ["bad", "Held for review"],
  BLOCK: ["bad", "Held for review"],
};

function Ring({ score, cls }: { score: number; cls: string }) {
  const c = 2 * Math.PI * 26;
  return (
    <svg className={`ring ${cls}`} viewBox="0 0 64 64" role="img" aria-label={`First-pass score ${score.toFixed(2)}`}>
      <circle className="trk" cx="32" cy="32" r="26" />
      {score > 0 && (
        <circle className="val" cx="32" cy="32" r="26" strokeDasharray={`${score * c} ${c}`} transform="rotate(-90 32 32)" />
      )}
      <text x="32" y="37" textAnchor="middle">{score.toFixed(2)}</text>
    </svg>
  );
}

/** Every pass through the gate, then where the variant ended up. */
function Flow({ r }: { r: GateResult }) {
  const [endCls, endTitle] = ENDINGS[r.decision];
  return (
    <ol className="flow">
      {r.history.map((h) => {
        const hard = h.violations.some((v) => v.severity === "hard");
        const node = hard ? "bad" : h.violations.length > 0 ? "warn" : "ok";
        return (
          <li className="step" key={h.loop}>
            <span className={`node ${node}`} />
            <div className="step-title">Pass {h.loop + 1}</div>
            <div className="found">
              {h.violations.length === 0 ? <span className="pill ok">CLEAN</span> : h.violations.map((v, i) => (
                <span key={i} style={{ display: "contents" }}>
                  <span className={`chip ${v.severity === "hard" ? "bad" : "warn"}`}>{v.rule_id}</span>
                  <span className="ev">{v.evidence}</span>
                </span>
              ))}
            </div>
            <div className="copy">&ldquo;{h.variant.headline}&rdquo;</div>
          </li>
        );
      })}
      <li className="step">
        <span className={`node ${endCls}`} />
        <div className="step-title">{endTitle}</div>
        <div className="copy">{r.reason}</div>
      </li>
    </ol>
  );
}

/** One variant: the ad card next to the path it took through the gate. */
export default function Lane({ index, r, mood }: { index: number; r: GateResult; mood: string }) {
  const cls = CLS[r.decision];
  const glow = cls !== "bad" ? paletteFor(mood).bg : "#3A4046";
  const held = r.decision === "BLOCK" || r.decision === "ESCALATED" ? { decision: r.decision, rules: r.caught } : null;
  return (
    <article className="lane">
      <div className="lane-card" style={{ "--glow": glow } as CSSProperties}>
        <AdCard variant={r.final} mood={mood} held={held} />
      </div>
      <div className="lane-body">
        <div className="lane-head"><span className="vnum">Variant {index}</span><Pill decision={r.decision} /></div>
        <div className="verdict">
          <Ring score={r.score} cls={cls} />
          <div><div className="cap">First-pass score</div><p className="story">{story(r)}</p></div>
        </div>
        {r.caught.length > 0 && <div><div className="cap">Caught on the first pass</div><Chips ids={r.caught} /></div>}
        <div><div className="cap">Path through the gate</div><Flow r={r} /></div>
      </div>
    </article>
  );
}
