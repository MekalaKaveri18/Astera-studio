import Link from "next/link";
import { loadEval, loadRun } from "@/lib/data";
import { attempt } from "@/lib/load";
import { paletteFor, when } from "@/lib/ui";
import Lane from "@/components/Lane";
import { Empty, ErrorPanel, ModeBadge } from "@/components/bits";

export const dynamic = "force-dynamic"; // read the latest last_run.json and eval_results.json on every request

export default function AdReviewPage() {
  const run = attempt(loadRun), ev = attempt(loadEval);
  if (run.error !== null) return <ErrorPanel title="Could not read the latest run" message={run.error} />;
  if (ev.error !== null) return <ErrorPanel title="Could not read the eval results" message={ev.error} />;
  const r = run.data;
  const e = ev.data && ev.data.rows.length > 0 ? ev.data : null; // no rows: empty state, never NaN

  const rows = e?.rows ?? [];
  const bad = rows.filter((x) => x.status !== "ok").length;
  const modeLabel = r && e && r.mode !== e.mode ? `run: ${r.mode} · eval: ${e.mode}` : `${(r ?? e)?.mode ?? "live"} mode`;
  const live = (r ?? e)?.mode === "live";

  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -8 }}>
        <ModeBadge label={modeLabel} live={live} />
      </div>

      <section style={{ marginTop: 0 }}>
        <div className="status">
          <div>
            <h1>Nothing runs until it is checked.</h1>
            <p className="lede">Every ad is checked by code and a second model first.</p>
          </div>
          <div className="panel">
            {!e ? <Empty what="eval run" command="python studio.py eval" /> : (
              <>
                <div className="health-top">
                  <span className={`big${bad ? " bad" : ""}`}>{rows.length - bad}<small>/ {rows.length}</small></span>
                  <span className="lede">eval cases behaving as expected</span>
                </div>
                <div className="tiles">
                  {rows.map((x) => (
                    <span key={x.key} className={`tile${x.status !== "ok" ? " bad" : ""}`}
                      title={`${x.key} ${x.name}: ${x.decision}, score ${x.score.toFixed(2)}`} />
                  ))}
                </div>
                <div className="health-foot">
                  <span>Average score <b>{(rows.reduce((s, x) => s + x.score, 0) / rows.length).toFixed(2)}</b></span>
                  <span>Escalated <b>{rows.filter((x) => x.decision === "ESCALATED").length}</b></span>
                  <span>Leaked <b>{rows.filter((x) => x.leaks.length > 0).length}</b></span>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      <section>
        <div className="sec-head">
          <h2 className="sec">Latest run</h2>
          {r && <div><span className="input">{r.input}</span> <span className="sec-note">{when(r.at)}</span></div>}
        </div>
        {!r ? <Empty what="run" command={'python studio.py run "<idea>"'} /> : (
          <>
            <dl className="brief">
              <div><dt>Product</dt><dd>{r.brief.product}</dd></div>
              <div><dt>Audience</dt><dd>{r.brief.audience}</dd></div>
              <div><dt>Angle</dt><dd>{r.brief.angle}</dd></div>
              <div>
                <dt>Mood</dt>
                <dd><span className="swatch" style={{ background: paletteFor(r.brief.mood).bg }} />{r.brief.mood}</dd>
              </div>
            </dl>
            {r.results.map((x, i) => <Lane key={i} index={i + 1} r={x} mood={r.brief.mood} />)}
          </>
        )}
      </section>

      {e && (
        <section>
          <div className="sec-head"><h2 className="sec">Eval suite</h2><span className="sec-note">{when(e.at)}</span></div>
          <p className="lede">
            {bad === 0 ? `${rows.length} rows, all behaving as expected.` : `${bad} of ${rows.length} rows are not behaving as expected.`}
          </p>
          <Link className="more" href="/evals">See every eval row</Link>
        </section>
      )}
    </>
  );
}
