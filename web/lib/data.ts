// Data layer for the dashboard. Reads only what the Python side writes:
//   ../out/eval_results.json, ../out/last_run.json, ../rules.json
// Every field is checked. A bad file throws a DataError naming the file and the field; a file that
// does not exist yet is flagged `missing` so pages can show an empty state. Partial data is never returned.
// No imports from the app, so a check script can run this file directly with `node`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type Decision = "PASS" | "WARN" | "BLOCK" | "ESCALATED";
export type Severity = "hard" | "soft";

export interface Rule { id: string; name: string; severity: Severity; type: string }
export interface Violation { rule_id: string; severity: Severity; evidence: string }
export interface Variant { headline: string; body: string; cta: string; disclaimer: string }
export interface HistoryStep { loop: number; variant: Variant; violations: Violation[] }
export interface GateResult {
  final: Variant | null; decision: Decision; score: number; caught: string[];
  soft: string[]; loops: number; reason: string; history: HistoryStep[];
}
export interface Brief {
  product: string; audience: string; angle: string; tone: string; mood: string; avoid_claims: string[];
}
export interface LastRun { mode: string; at: string; input: string; brief: Brief; results: GateResult[] }
export interface EvalRow {
  key: string; case: number; name: string; variant: number; decision: Decision; score: number;
  loops: number; caught: string[]; leaks: string[]; reason: string; status: "ok" | "FAIL"; why: string[];
}
export interface EvalResults { mode: string; at: string; usage: { calls: number; tokens: number }; rows: EvalRow[] }

export class DataError extends Error {
  /** True only when the file does not exist yet (the eval or run has not been executed). */
  readonly missing: boolean;
  constructor(message: string, missing = false) {
    super(message);
    this.name = "DataError";
    this.missing = missing;
  }
}

const ROOT = path.resolve(process.cwd(), "..");
const DECISIONS: readonly string[] = ["PASS", "WARN", "BLOCK", "ESCALATED"];

type Obj = Record<string, unknown>;

const fail = (where: string, msg: string): never => { throw new DataError(`${where}: ${msg}`); };

function asObj(v: unknown, where: string): Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(where, "expected an object");
  return v as Obj;
}
function str(o: Obj, k: string, where: string): string {
  if (typeof o[k] !== "string") fail(where, `"${k}" must be a string`);
  return o[k] as string;
}
function num(o: Obj, k: string, where: string): number {
  if (typeof o[k] !== "number" || !Number.isFinite(o[k])) fail(where, `"${k}" must be a number`);
  return o[k] as number;
}
function int(o: Obj, k: string, where: string): number {
  const n = num(o, k, where);
  if (!Number.isInteger(n)) fail(where, `"${k}" must be an integer`);
  return n;
}
function list(o: Obj, k: string, where: string): unknown[] {
  if (!Array.isArray(o[k])) fail(where, `"${k}" must be a list`);
  return o[k] as unknown[];
}
function strs(o: Obj, k: string, where: string): string[] {
  return list(o, k, where).map((x, i) => {
    if (typeof x !== "string") fail(where, `"${k}[${i}]" must be a string`);
    return x as string;
  });
}
function decision(o: Obj, where: string): Decision {
  const d = str(o, "decision", where);
  if (!DECISIONS.includes(d)) fail(where, `unknown decision "${d}"`);
  return d as Decision;
}
function severity(o: Obj, where: string): Severity {
  const s = str(o, "severity", where);
  if (s !== "hard" && s !== "soft") fail(where, `unknown severity "${s}"`);
  return s as Severity;
}

function readJson(file: string, hint: string): unknown {
  // Started from the wrong folder, every file would look "missing" and the page would show a misleading
  // empty state. Say so instead.
  if (!existsSync(path.join(ROOT, "rules.json"))) {
    throw new DataError(`Project root not found at ${ROOT} (no rules.json there). Start the app from the web/ folder.`);
  }
  const full = path.join(ROOT, file);
  if (!existsSync(full)) throw new DataError(`${file} not found. ${hint}`, true);
  let text: string;
  try {
    text = readFileSync(full, "utf-8");
  } catch (e) {
    throw new DataError(`${file} could not be read: ${(e as Error).message}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new DataError(`${file} is not valid JSON: ${(e as Error).message}`);
  }
}

function variant(v: unknown, where: string): Variant {
  const o = asObj(v, where);
  return {
    headline: str(o, "headline", where), body: str(o, "body", where),
    cta: str(o, "cta", where), disclaimer: str(o, "disclaimer", where),
  };
}

/** Missing-file errors become null so a page can show its empty state; anything malformed still throws. */
function optional<T>(read: () => T): T | null {
  try {
    return read();
  } catch (e) {
    if (e instanceof DataError && e.missing) return null;
    throw e;
  }
}

export function loadRules(): Rule[] {
  const w = "rules.json";
  const cfg = asObj(readJson(w, "It ships with the project."), w);
  return list(cfg, "rules", w).map((r, i) => {
    const rw = `${w} rules[${i}]`, o = asObj(r, rw);
    return { id: str(o, "id", rw), name: str(o, "name", rw), severity: severity(o, rw), type: str(o, "type", rw) };
  });
}

/** Null when `python studio.py eval` has never been run. */
export function loadEval(): EvalResults | null {
  const w = "out/eval_results.json";
  const raw = optional(() => readJson(w, "Run `python studio.py eval` first."));
  if (raw === null) return null;
  const o = asObj(raw, w), u = asObj(o.usage, `${w} usage`);
  const rows = list(o, "rows", w).map((r, i): EvalRow => {
    const rw = `${w} rows[${i}]`, ro = asObj(r, rw);
    const status = str(ro, "status", rw);
    if (status !== "ok" && status !== "FAIL") fail(rw, `unknown status "${status}"`);
    return {
      key: str(ro, "key", rw), case: int(ro, "case", rw), name: str(ro, "name", rw), variant: int(ro, "variant", rw),
      decision: decision(ro, rw), score: num(ro, "score", rw), loops: int(ro, "loops", rw),
      caught: strs(ro, "caught", rw), leaks: strs(ro, "leaks", rw), reason: str(ro, "reason", rw),
      status: status as "ok" | "FAIL", why: strs(ro, "why", rw),
    };
  });
  return {
    mode: str(o, "mode", w), at: str(o, "at", w),
    usage: { calls: int(u, "calls", `${w} usage`), tokens: int(u, "tokens", `${w} usage`) }, rows,
  };
}

/** Null when `python studio.py run "<idea>"` has never been run. */
export function loadRun(): LastRun | null {
  const w = "out/last_run.json";
  const raw = optional(() => readJson(w, 'Run `python studio.py run "<idea>"` first.'));
  if (raw === null) return null;
  const o = asObj(raw, w), bw = `${w} brief`, b = asObj(o.brief, bw);
  const results = list(o, "results", w).map((r, i): GateResult => {
    const rw = `${w} results[${i}]`, ro = asObj(r, rw);
    return {
      final: ro.final === null ? null : variant(ro.final, `${rw} final`),
      decision: decision(ro, rw), score: num(ro, "score", rw), caught: strs(ro, "caught", rw),
      soft: strs(ro, "soft", rw), loops: int(ro, "loops", rw), reason: str(ro, "reason", rw),
      history: list(ro, "history", rw).map((h, j): HistoryStep => {
        const hw = `${rw} history[${j}]`, ho = asObj(h, hw);
        return {
          loop: int(ho, "loop", hw), variant: variant(ho.variant, `${hw} variant`),
          violations: list(ho, "violations", hw).map((v, k): Violation => {
            const vw = `${hw} violations[${k}]`, vo = asObj(v, vw);
            return { rule_id: str(vo, "rule_id", vw), severity: severity(vo, vw), evidence: str(vo, "evidence", vw) };
          }),
        };
      }),
    };
  });
  if (results.length !== 3) fail(w, `"results" must hold exactly 3 variants, got ${results.length}`);
  return {
    mode: str(o, "mode", w), at: str(o, "at", w), input: str(o, "input", w), results,
    brief: {
      product: str(b, "product", bw), audience: str(b, "audience", bw), angle: str(b, "angle", bw),
      tone: str(b, "tone", bw), mood: str(b, "mood", bw), avoid_claims: strs(b, "avoid_claims", bw),
    },
  };
}
