"""Astera Studio command line.

  python studio.py run "<one-line idea>"   -> out/last_run.json
  python studio.py eval                    -> out/eval_results.json, exit 1 on any FAIL

Expected failures (bad config, invalid model output, rate limits, bad
rules.json or cases.json) exit 1 with a one-line message, never a traceback.
"""
import json
import os
import sys
from datetime import datetime, timezone

import agents
import evals
import gate
from contracts import ContractError

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(ROOT, "out")
RULES_PATH = os.path.join(ROOT, "rules.json")
CASES_PATH = os.path.join(ROOT, "cases.json")
USAGE = 'usage: python studio.py run "<one-line idea>"\n       python studio.py eval'


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def write_out(name, data):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    temp = path + ".tmp"
    with open(temp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False)
    os.replace(temp, path)
    return path


def cmd_run(idea):
    rules = gate.load_rules(RULES_PATH)
    mode = agents.mode()
    agents.reset_usage()
    result = gate.run_pipeline(idea, rules, agents)
    doc = {"mode": mode, "at": now_iso(), "input": result["input"],
           "brief": result["brief"], "results": result["results"]}
    path = write_out("last_run.json", doc)

    brief = result["brief"]
    print(f"mode: {mode}")
    print(f"brief: {brief['product']} | audience: {brief['audience']} | angle: {brief['angle']}")
    for i, r in enumerate(result["results"], 1):
        shown = r["final"] or r["history"][-1]["variant"]
        headline = shown.get("headline", "<missing>") if isinstance(shown, dict) else "<invalid>"
        print(f"\n[{i}] {r['decision']:9} score={r['score']} edits={r['loops']} "
              f"caught={r['caught'] or '-'} soft={r['soft'] or '-'}")
        print(f"    headline: {headline}")
        print(f"    reason:   {r['reason']}")
    use = agents.usage()
    print(f"\nusage: {use['calls']} calls, {use['tokens']} tokens")
    print(f"wrote {os.path.relpath(path, ROOT)}")
    return 0


def cmd_eval():
    rules = gate.load_rules(RULES_PATH)
    mode = agents.mode()
    agents.reset_usage()
    print(f"mode: {mode}", flush=True)
    rows = evals.run_evals(rules, CASES_PATH, agents)
    use = agents.usage()
    doc = {"mode": mode, "at": now_iso(), "usage": use, "rows": rows}
    path = write_out("eval_results.json", doc)

    failed = [r["key"] for r in rows if r["status"] == "FAIL"]
    leaked = [r["key"] for r in rows if r["leaks"]]
    untripped = evals.untripped_rules(rows, rules)
    print(f"\nrows: {len(rows)}  failed: {len(failed)}{' ' + str(failed) if failed else ''}  "
          f"leaked: {len(leaked)}{' ' + str(leaked) if leaked else ''}")
    print(f"usage: {use['calls']} calls, {use['tokens']} tokens")
    print(f"rules no row tripped: {', '.join(untripped) if untripped else 'none'}")
    print(f"wrote {os.path.relpath(path, ROOT)}")
    if failed:
        print(f"error: {len(failed)} of {len(rows)} rows failed", file=sys.stderr)
        return 1
    return 0


def main(argv):
    if len(argv) == 2 and argv[0] == "run":
        return cmd_run(argv[1])
    if len(argv) == 1 and argv[0] == "eval":
        return cmd_eval()
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    # Model output often contains U+2011 etc.; never crash on a cp1252 console.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    try:
        sys.exit(main(sys.argv[1:]))
    except agents.DailyLimitError as exc:
        print(f"stopped: {exc}", file=sys.stderr)
        sys.exit(1)
    except (agents.LLMError, ContractError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("interrupted", file=sys.stderr)
        sys.exit(130)
