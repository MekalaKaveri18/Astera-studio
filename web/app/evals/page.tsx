import type { Decision, EvalResults, EvalRow, Rule } from "@/lib/data";
import { loadEval, loadRules } from "@/lib/data";
import { attempt } from "@/lib/load";
import { CLS, when } from "@/lib/ui";
import CasesTable from "@/components/CasesTable";
import { Empty, ErrorPanel, ModeBadge } from "@/components/bits";

export const dynamic = "force-dynamic"; // read the latest eval_results.json on every request
export const metadata = { title: "Evals · Astera Studio" };

const ORDER: Decision[] = ["PASS", "WARN", "ESCALATED", "BLOCK"];

/** Rules a row tripped on its first pass: the hard rules it caught, plus soft rules named in a WARN reason. */
function tripped(r: EvalRow, softIds: string[]): Set<string> {
  const soft = r.decision === "WARN" ? softIds.filter((id) => r.reason.includes(id)) : [];
  return new Set([...r.caught, ...soft]);
}

function Status({ ev }: { ev: EvalResults }) {
  const rows = ev.rows, total = rows.length;
  const failing = rows.filter((r) => r.status !== "ok");
  const leaked = rows.filter((r) => r.leaks.length > 0).length;
  const avg = rows.reduce((sum, r) => sum + r.score, 0) / total;
  const by = Object.fromEntries(ORDER.map((d) => [d, rows.filter((r) => r.decision === d)])) as Record<Decision, EvalRow[]>;
  const headline = failing.length === 0 ? `All ${total} rows behave as expected.` : `${failing.length} of ${total} rows failed.`;
  const problems = failing.flatMap((r) => r.why.map((w) => `${r.key} (${r.name}): ${w}`));
  const facts: [string, string, boolean][] = [
    ["Average score", avg.toFixed(2), false],
    ["Escalated", String(by.ESCALATED.length), false],
    ["Leaked", String(leaked), leaked > 0],
  ];
  const present = ORDER.filter((d) => by[d].length > 0);
  return (
    <section id="status" aria-labelledby="h1" style={{ marginTop: 0 }}>
      <div className="status">
        <div>
          <h1 id="h1">{headline}</h1>
          <p className="lede">Each row is one case sent through the gate.</p>
          <dl className="facts">
            {facts.map(([label, value, isBad]) => (
              <div className="fact" key={label}><dt>{label}</dt><dd className={isBad ? "bad" : ""}>{value}</dd></div>
            ))}
          </dl>
        </div>
        <div className="panel">
          <h2>Decisions</h2>
          <div className="seg-bar" role="img" aria-label={present.map((d) => `${by[d].length} ${d}`).join(", ")}>
            {present.map((d) => <div key={d} className={`seg ${CLS[d]}`} style={{ flex: by[d].length }} />)}
          </div>
          <ul className="legend">
            {ORDER.map((d) => (
              <li key={d}>
                <span className={`dot ${CLS[d]}`} aria-hidden="true" />
                <span>{d}</span>
                <b>{by[d].length}</b>
                {d !== "PASS" && by[d].length > 0 && <span className="which">{by[d].map((r) => r.key).join(" ")}</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {problems.length > 0 && (
        <div className="alert" role="alert">
          <h2>{problems.length} thing{problems.length === 1 ? "" : "s"} to look at</h2>
          <ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

function Coverage({ rows, rules }: { rows: EvalRow[]; rules: Rule[] }) {
  const softIds = rules.filter((r) => r.severity === "soft").map((r) => r.id);
  const hits = rows.map((r) => tripped(r, softIds));
  const ordered = [...rules.filter((r) => r.severity === "hard"), ...rules.filter((r) => r.severity === "soft")];
  return (
    <div className="matrix-wrap" tabIndex={0} role="region" aria-label="Rule coverage matrix, scrolls sideways on small screens">
      <table className="matrix">
        <caption className="sr">Rules by eval row. Filled squares mark rules tripped on the first pass.</caption>
        <thead>
          <tr>
            <th className="corner" scope="col">Rule</th>
            {rows.map((r) => <th key={r.key} scope="col" title={`${r.key} ${r.name}`}>{r.key}</th>)}
            <th className="col-end" scope="col">Rows</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((rule) => {
            const count = hits.filter((h) => h.has(rule.id)).length;
            return (
              <tr key={rule.id}>
                <th scope="row">
                  {rule.name}<span className="rid">{rule.id} · {rule.severity}</span>
                  {count === 0 && <span className="none">No row trips this rule</span>}
                </th>
                {rows.map((r, i) => {
                  const hit = hits[i].has(rule.id);
                  const state = !hit ? "clear" : rule.severity === "hard" ? "hard" : "soft";
                  return (
                    <td key={r.key} className={i === 0 ? "edge" : ""}>
                      <span className={`hit ${state}`} title={`${r.key} ${r.name}`} />
                      <span className="sr">{r.key}: {hit ? "tripped" : "not tripped"}</span>
                    </td>
                  );
                })}
                <td className="col-end">{count}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function EvalsPage() {
  const ev = attempt(loadEval), rules = attempt(loadRules);
  if (ev.error !== null) return <ErrorPanel title="Could not read the eval results" message={ev.error} />;
  if (rules.error !== null) return <ErrorPanel title="Could not read the rules" message={rules.error} />;
  if (ev.data === null || ev.data.rows.length === 0) {
    return <section><h1>No eval results yet.</h1><Empty what="eval run" command="python studio.py eval" /></section>;
  }
  const e = ev.data;
  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -8 }}>
        <ModeBadge label={`${e.mode} mode`} live={e.mode === "live"} />
      </div>
      <Status ev={e} />
      <section id="coverage" aria-labelledby="h-cov">
        <div className="sec-head">
          <h2 className="sec" id="h-cov">Rule coverage</h2>
          <p className="sec-note">Which rules each row’s first pass tripped. A rule no row trips is untested: the suite cannot tell you if it breaks.</p>
        </div>
        <Coverage rows={e.rows} rules={rules.data} />
      </section>
      <section id="cases" aria-labelledby="h-cases">
        <div className="sec-head">
          <h2 className="sec" id="h-cases">Cases</h2>
          <p className="sec-note">{e.rows.length} rows · {when(e.at)}</p>
          <p className="sec-note" style={{ flexBasis: "100%" }}>A row is ok when its decision and first-pass catches match the case, and no cleared copy leaks a banned claim.</p>
        </div>
        <CasesTable rows={e.rows} />
      </section>
    </>
  );
}
