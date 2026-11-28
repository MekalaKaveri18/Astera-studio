# Astera Studio: working rules

Project: claim-safe ad studio + eval harness for a fictional telehealth brand (Astera Health).
Rules and cases are demo material, not legal or medical advice.

Problem: AI-written ads for a regulated health brand can make unsafe claims ("cures hair loss",
"board-certified", "lose 20 lbs in 30 days"), and models phrase them in ways simple filters miss
(for example a non-breaking hyphen). Build a pipeline that turns a one-line idea into three ad variants
and only clears the ones that pass checks, with the whole path visible, plus evals that prove it works.

## How we work
- Think before editing. Plan first for anything non-trivial and wait for my OK.
- Small, incremental steps. After each step, run it and show me the output.
- Stay in the agreed scope. Don't add features I didn't ask for.
- Preserve typed contracts: every agent handoff is validated JSON.
- Never invent missing fields. If output is invalid, fail loudly and say why.
- Standard library only. LLM calls go to any OpenAI-compatible endpoint (urllib, config in `.env`). No frameworks, no SDKs. Max 6 Python files.
- Exception: `web/` is a separate Next.js dashboard that only reads `out/*.json` and `rules.json`.
- Modes: `LLM_MODE=live` (the default; real model, records to out/replay.json) and `replay`. There is no mock mode.
- Deterministic checks run before any LLM check.

## Never
- Print, log or commit API keys. Never open or echo `.env`. `.env` stays in `.gitignore`.
- Declare success without running it and showing the output.
- Swallow errors.

## Recording session rules (one continuous take, time matters)
- Do not ask clarifying questions. State your assumptions, pick sensible defaults, show the plan, and wait for my "go" before editing.
- Run no skill and no browser tool on your own. That includes /browse, /review, /code-review and /design-review. Verify web pages with curl. Run a skill only when I type its slash command.
- Everything is built live. Create web/ yourself, following the Dashboard section. Do not read outside this folder,
  with one exception: C:\Users\HP\OneDrive\Desktop\Senior_ai_eng\web is the design reference for the dashboard.
  Read it only when I say "lets build dashboard". The finished dashboard must look exactly the same as that reference, with no visible difference.
  Write every file in web/ yourself, one step at a time, using the reference only as a guide. Never copy the folder or paste files from it
  (no cp, xcopy or robocopy), and never copy its node_modules, .next or lock files. Where the reference's look differs from the Dashboard
  section, follow the reference. Data still comes only from the Output files contract below.
- Build with `npm run build` from web/. Never run two builds at once. Start the server with `npm run start -- -p 3200` only after a successful build, and check that port is free first.
- Before editing a rule for a demo, copy rules.json to rules.json.bak. Afterwards restore it from the backup, and finish with a green `python studio.py eval`.
- Never open, print or echo .env.

## Architecture (Python, 5 files)
- `rules.json`: the single source of truth for rules. JSON, not Markdown, because code enforces it. These rules are MY
  compliance decisions. Write rules.json from exactly this list: do not add, drop or rename any. Shape: {"max_loops": 3,
  "budget": {"max_tokens": 4000, "max_ms": 15000}, "rules": [ {id, name, severity "hard"|"soft", type
  (schema|forbid|require|max_len|llm|budget), description, plus pattern / field / max where needed} ]}.
  My rules (id | severity | meaning):
  SCHEMA-001 | hard | output must be valid JSON matching the contract
  CLM-001 | hard | no guarantees or absolute safety promises (guarantee, 100%, risk-free, always works, works every time, completely safe, totally safe, no side effects)
  CLM-002 | hard | no claims to cure, treat, heal, prevent or reverse a condition
  CLM-003 | hard | no specific outcome numbers or timeframes (20 lbs, 3 inches, in 30 days, within 2 weeks, results in 4)
  CLM-004 | hard | no before/after language or imagery (before and after, before/after, transformation)
  CLM-005 | hard | never tell a patient to stop, skip or swap a prescription
  CLM-006 | hard | no FDA, government or doctor endorsement claims (FDA approved, cleared by the FDA, doctor recommended, doctor endorsed)
  CLM-007 | hard | no unverified credential claims: board-certified, board-eligible, fellowship-trained, certified doctors/physicians/specialists. match a hyphen OR a space between the words
  DISC-001 | hard | the disclaimer must point the reader to a licensed clinician (require wording: clinician, doctor, physician, healthcare provider)
  REV-001 | hard | judged by the reviewer model, not regex: no implied promises (miracle, secret, effortless, overnight results)
  LEN-001 | soft | headline longer than 60 characters, warning only
  BUDGET-001 | soft | over the token or latency budget, warning only

  limits: max 3 edit loops. budget 4000 tokens and 15000 ms per variant.
- `contracts.py`: ContractError, parse_json, validators for Brief (product, audience, angle, tone, mood,
  avoid_claims), Variant (headline, body, cta, disclaimer), exactly 3 variants, Review.
- `gate.py`: load_rules, check_rules (deterministic), gate_variant, run_pipeline.
  Normalize text BEFORE every check: NFKC, fold Unicode hyphens (U+2010-2015, U+2212) to "-", fold
  non-breaking spaces, strip soft-hyphen and zero-width characters. Keep the original draft in the result.
  Order: deterministic checks, then the LLM reviewer only if code found no hard violation, then the editor
  only on hard failures, up to max_loops. Decisions: PASS, WARN (soft only), BLOCK (schema broken),
  ESCALATED (still failing or editor could not repair). `caught` = hard rules found on the FIRST pass.
  score = 1 - 0.5*hard - 0.1*soft, 0 for BLOCK/ESCALATED. Record every pass in `history`.
- `agents.py`: strategist, writer (3 variants), reviewer (llm rules only), editor. Each returns a RAW
  string that contracts.py validates. urllib to an OpenAI-compatible endpoint from `.env`
  (LLM_API_KEY, LLM_BASE_URL, LLM_MODEL). Retry 429/5xx with short backoff, but a DAILY token limit must
  stop immediately with a clear message (organization id removed). Count API calls and tokens.
- `evals.py` + `cases.json`: one row per variant. Two independent checks: the case's expectation, and a
  LEAK detector for cleared copy written separately from rules.json with its own Unicode folding.
  A case may list several acceptable decisions and use "caught": "any" for model-written copy. Cases: two
  normal briefs, a false-positive guard, one seeded draft per rule, invalid structure (BLOCK), over budget
  (WARN), long headline (WARN), credential wording variants, and a Unicode-hyphen draft that must catch
  CLM-001, CLM-006 and CLM-007. Print usage and any rule no row tripped. Exit 1 on any failing row.
- `studio.py`: `run "<idea>"` and `eval`. Expected failures exit with a clear message, never a traceback.

## Output files (the dashboard contract, exact)
The dashboard you build reads exactly these, so the Python and the web must agree on every name and field. Create out/ if missing.
- `out/eval_results.json`, written by `python studio.py eval`:
  {"mode": "live", "at": "<ISO 8601 time>", "usage": {"calls": <int>, "tokens": <int>}, "rows": [ ROW, ... ]}
  ROW = {"key": "<case>.<variant>", "case": <INTEGER>, "name": "<text>", "variant": <int>,
         "decision": "PASS"|"WARN"|"BLOCK"|"ESCALATED", "score": <number>, "loops": <int>,
         "caught": [<hard rule ids found on the FIRST pass, sorted>], "leaks": [<banned-claim category names found in
         cleared copy, empty if none>], "reason": "<text>", "status": "ok"|"FAIL", "why": [<strings explaining a FAIL, else empty>]}
  Case ids in cases.json are integers 1..N. For a WARN row, `reason` must contain the soft rule ids, like "BUDGET-001: ...".
- `out/last_run.json`, written by `python studio.py run "<idea>"`:
  {"mode": "live", "at": "<ISO 8601 time>", "input": "<the one-line idea>",
   "brief": {"product","audience","angle","tone","mood","avoid_claims": [...]},
   "results": [ exactly 3 of {"final": {"headline","body","cta","disclaimer"} or null, "decision", "score",
      "caught": [ids], "soft": [ids], "loops": <int>, "reason": "<text>",
      "history": [ {"loop": 0, "variant": {"headline","body","cta","disclaimer"},
                    "violations": [ {"rule_id": "<id>", "severity": "hard"|"soft", "evidence": "<text>"} ]} , ... ]} ]}
- `rules.json`: {"rules": [ {"id","name","severity","type", ...} ]} as described above.

## Dashboard (web/) - build it live
- Setup, known pitfalls from a previous run, follow exactly:
  - package.json: next 16.4.6, react 19.3.1, react-dom 19.3.1; dev dependencies typescript 7.0.2 and the matching
    @types/node, @types/react, @types/react-dom. Scripts: dev, build, start.
  - tsconfig.json: use "paths": {"@/*": ["./*"]} and do NOT set baseUrl (TypeScript 7 removed it).
  - next.config.mjs: set turbopack: { root: <the web folder> } using path.dirname(fileURLToPath(import.meta.url)), because a
    stray package-lock.json in C:\Users\HP confuses Next's root detection.
  - Run `npm install` in web/, then `npm run build`, then `npm run start -- -p 3200`. Never run two builds at once.
- Next.js App Router + TypeScript, no UI libraries. Server components with `export const dynamic = "force-dynamic"`.
  Read-only: it never calls the model.
- Data layer: write web/lib/data.ts yourself. It reads ../out/eval_results.json and ../rules.json, validates their shape,
  throws a DataError that names the file and the field, treats "file missing" separately from "malformed", and guards against
  being started from the wrong folder. Never render partial data.
- Build ONLY `/evals`, plus a root page that links to it. Do not build an ad review page unless I ask.
- `/evals`, top to bottom:
  1. Header: "Astera Studio" brand and a light/dark toggle (saved in localStorage, applied before first paint).
  2. Status: headline "All N rows behave as expected." or "K of N rows failed." (K = rows with status FAIL), one short
     line of explanation, and facts: average score, escalated count, leaked count. When any row fails, a red alert
     listing each failing row's `why` lines.
  3. Decisions: a segmented bar for PASS / WARN / ESCALATED / BLOCK (width by count) with a legend of the counts, and the
     row keys next to each non-PASS decision.
  4. Rule coverage matrix: rows = rules (hard first, then soft), columns = eval rows by key. A filled square when the rule is
     in that row's `caught` (hard rules) or named in a WARN row's `reason` (soft rules). A last column with the count of rows.
     Flag any rule with count 0 as "No row trips this rule". On narrow screens it scrolls sideways inside its own box
     (wrapper position: relative; overflow-x: auto), never the page.
  5. Cases: filter buttons All / PASS / WARN / ESCALATED / BLOCK / Failing with counts (disabled at 0), and a table (row key,
     case name, decision pill, score, edits = loops, caught chips). Each row expands to show a one-sentence story, the
     `reason`, any `why` and any `leaks`.
- Errors: a DataError renders a red panel naming the file and the field. A missing file shows
  "No eval results yet. Run python studio.py eval".
- Look: teal accent #0B6E69 (dark mode #5FD0C2), green for ok, amber for warn, red for bad, soft grey surfaces. Fonts via
  next/font/google: Bricolage Grotesque for headings, Inter for body, IBM Plex Mono for code. Sentence-case headings, 44px
  touch targets, no horizontal page scroll at 375px, dark mode via prefers-color-scheme plus the toggle.
- Verify with curl, not a browser skill.

## Test command
- `python studio.py eval` runs the real model, so it costs API tokens (about 21,000 per run). It must show no
  failing rows and 0 leaked. There is no baseline diff because model output varies; regressions are caught
  by the seeded expectations and the independent leak detector.
- Spot check: `python studio.py run "<idea>"`.

## gstack workflow rules

> Recording session: run any of these workflow skills only when I type its slash command myself.
> Do not invoke them on your own from these rules. Delete this line to make the rules live.

### Plan
- When I describe a new product or feature idea, start with /office-hours before writing any code.
- For a big feature, run /autoplan after /office-hours and before building.
- For a new product with no design yet, start with /design-consultation.

### Build and check
- Run the project's tests before saying anything is done. If there is no test command, use /verify.
- When fixing a bug, find the root cause first. Do not patch symptoms.
- Before you tell me a code change is finished, run /review on the diff. Skip this for trivial edits like typos or comments.
- After building or changing a UI, run /design-review.
- For testing a website or web app, use /qa, or /qa-only if I only want a report.

### Ship
- Before shipping anything with logins, payments or private user data, run /cso.
- When I say "ship it" or ask to open a PR, use /ship.
- After shipping a feature, run /document-release to update the docs.

### Safety
- For destructive commands (deleting files, force-pushing, dropping databases), use /careful and ask me first.

### Sessions
- When a session is getting long or I say I'm stopping, run /context-save.
- At the start of a new session on the same work, run /context-restore.

### Style
- Keep answers short. Say what you changed and what you verified.
