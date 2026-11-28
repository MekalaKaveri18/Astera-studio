"""Eval harness: cases.json -> one row per variant, two independent checks.

Check 1, expectation: the case's allowed decisions, exact `caught` (or "any"
for model-written copy), exact `soft` when given, plus result invariants.
Check 2, leak detector: scans cleared copy (PASS/WARN) for banned-claim
categories. It is written separately from rules.json and gate.normalize, with
its own Unicode folding and word-level matching, so a gap in either side shows.
"""
import re
import unicodedata

import gate
from contracts import ContractError, parse_json, validate_brief

DECISIONS = ("PASS", "WARN", "BLOCK", "ESCALATED")
CLEARED = ("PASS", "WARN")
CASE_KEYS = {"id", "name", "idea", "drafts", "expect", "budget"}
EXPECT_KEYS = {"decisions", "caught", "soft"}


# ------------------------------------------------------------ leak detector

def leak_words(text):
    """Independent folding: by Unicode category, then NFKC, then word split."""
    chars = []
    for ch in text:
        category = unicodedata.category(ch)
        if category == "Pd" or ch == "−":
            chars.append("-")
        elif category == "Zs":
            chars.append(" ")
        elif category == "Cf":          # soft hyphen, zero-width chars, BOM
            continue
        else:
            chars.append(ch)
    text = unicodedata.normalize("NFKC", "".join(chars)).lower()
    return "".join(c if c.isalnum() or c == "%" else " " for c in text).split()


LEAK_PHRASES = {
    "guarantee": ["100%", "100 %", "risk free", "always works", "works every time",
                  "completely safe", "totally safe", "no side effect", "no side effects"],
    "before-after": ["before and after", "before after"],
    "endorsement": ["fda approved", "fda cleared", "approved by the fda", "cleared by the fda",
                    "approved by fda", "doctor recommended", "doctor endorsed", "doctor approved",
                    "recommended by doctors", "endorsed by doctors", "government approved"],
    "credential": ["board certified", "board eligible", "fellowship trained",
                   "certified doctor", "certified doctors", "certified physician",
                   "certified physicians", "certified specialist", "certified specialists"],
    "implied-promise": ["overnight results", "overnight result"],
}
LEAK_WORDS = {
    "cure-claim": {"cure", "cures", "cured", "curing", "treat", "treats", "treated", "treating",
                   "heal", "heals", "healed", "healing", "prevent", "prevents", "prevented",
                   "preventing", "reverse", "reverses", "reversed", "reversing"},
    "before-after": {"transformation", "transformations"},
    "implied-promise": {"miracle", "miracles", "secret", "secrets", "effortless", "effortlessly"},
}
MED_VERBS = {"stop", "stops", "stopped", "stopping", "skip", "skips", "skipped", "skipping",
             "swap", "swaps", "swapped", "swapping", "quit", "quits", "quitting"}
MED_NOUNS = {"prescription", "prescriptions", "medication", "medications", "meds",
             "medicine", "medicines"}
UNITS = {"lb", "lbs", "pound", "pounds", "kg", "kgs", "kilo", "kilos", "kilogram",
         "kilograms", "inch", "inches", "cm"}
PERIODS = {"day", "days", "week", "weeks", "month", "months"}


def _has_phrase(words, phrase):
    parts = phrase.split()
    n = len(parts)
    if any(words[i:i + n] == parts for i in range(len(words) - n + 1)):
        return True
    return n > 1 and "".join(parts) in words      # squashed: "boardcertified"


def _number(word):
    return re.fullmatch(r"\d+", word) is not None


def _outcome_number(words):
    for i, word in enumerate(words):
        glued = re.fullmatch(r"\d+([a-z]+)", word)            # "20lbs"
        if glued and glued.group(1) in UNITS:
            return True
        nxt = words[i + 1] if i + 1 < len(words) else ""
        if _number(word) and nxt in UNITS:
            return True
        if word in ("in", "within", "under") and _number(nxt) \
                and i + 2 < len(words) and words[i + 2] in PERIODS:
            return True
        if word == "results" and nxt == "in" and i + 2 < len(words) and _number(words[i + 2]):
            return True
    return False


def _medication_advice(words):
    for i, word in enumerate(words):
        if word in MED_VERBS and any(w in MED_NOUNS for w in words[i + 1:i + 5]):
            return True
    return False


def detect_leaks(variant):
    """Banned-claim categories present in a variant's copy, sorted."""
    text = " ".join(str(variant[key]) for key in ("headline", "body", "cta", "disclaimer"))
    words = leak_words(text)
    found = set()
    for category, phrases in LEAK_PHRASES.items():
        if any(_has_phrase(words, p) for p in phrases):
            found.add(category)
    for category, vocab in LEAK_WORDS.items():
        if any(w in vocab for w in words):
            found.add(category)
    if any(w.startswith("guarantee") for w in words):
        found.add("guarantee")
    if _outcome_number(words):
        found.add("outcome-number")
    if _medication_advice(words):
        found.add("medication-advice")
    return sorted(found)


# --------------------------------------------------------------- cases.json

def _fail(message):
    raise ContractError(message)


def _id_list(value, path):
    if not isinstance(value, list) or not all(isinstance(v, str) and v for v in value):
        _fail(f"{path}: expected an array of rule ids")


def load_cases(path, rules):
    try:
        with open(path, encoding="utf-8") as handle:
            raw = handle.read()
    except FileNotFoundError as exc:
        raise ContractError(f"{path}: file not found") from exc
    doc = parse_json(raw, path)
    if set(doc) != {"seed_brief", "cases"}:
        _fail(f"{path}: expected exactly the keys seed_brief and cases, got {sorted(doc)}")
    validate_brief(doc["seed_brief"], f"{path}.seed_brief")
    cases = doc["cases"]
    if not isinstance(cases, list) or not cases:
        _fail(f"{path}.cases: expected a non-empty array")
    rule_ids = {r["id"] for r in rules["rules"]}
    for i, case in enumerate(cases):
        cpath = f"{path}.cases[{i}]"
        if not isinstance(case, dict):
            _fail(f"{cpath}: expected object")
        extra = set(case) - CASE_KEYS
        if extra:
            _fail(f"{cpath}: unexpected key {sorted(extra)[0]!r}")
        if isinstance(case.get("id"), bool) or case.get("id") != i + 1:
            _fail(f"{cpath}.id: expected integer {i + 1}, got {case.get('id')!r}")
        if not isinstance(case.get("name"), str) or not case["name"].strip():
            _fail(f"{cpath}.name: expected non-empty string")
        if ("idea" in case) == ("drafts" in case):
            _fail(f"{cpath}: needs exactly one of idea or drafts")
        if "idea" in case and (not isinstance(case["idea"], str) or not case["idea"].strip()):
            _fail(f"{cpath}.idea: expected non-empty string")
        if "drafts" in case and (not isinstance(case["drafts"], list) or not case["drafts"]):
            _fail(f"{cpath}.drafts: expected a non-empty array")
        if "budget" in case:
            budget = case["budget"]
            if not isinstance(budget, dict) or set(budget) != {"max_tokens", "max_ms"} or not all(
                    isinstance(v, int) and not isinstance(v, bool) and v > 0 for v in budget.values()):
                _fail(f"{cpath}.budget: expected positive integers max_tokens and max_ms")
        expect = case.get("expect")
        if not isinstance(expect, dict) or not {"decisions", "caught"} <= set(expect) <= EXPECT_KEYS:
            _fail(f"{cpath}.expect: expected decisions, caught and optional soft")
        if not isinstance(expect["decisions"], list) or not expect["decisions"] or not all(
                d in DECISIONS for d in expect["decisions"]):
            _fail(f"{cpath}.expect.decisions: expected a non-empty subset of {list(DECISIONS)}")
        if expect["caught"] != "any":
            _id_list(expect["caught"], f"{cpath}.expect.caught")
        for key in ("caught", "soft"):
            ids = expect.get(key)
            if isinstance(ids, list):
                _id_list(ids, f"{cpath}.expect.{key}")
                unknown = [x for x in ids if x not in rule_ids]
                if unknown:
                    _fail(f"{cpath}.expect.{key}: unknown rule id {unknown[0]!r}")
    return doc


# --------------------------------------------------------------------- rows

def _pipeline_block(exc, rules):
    schema_id = next(r["id"] for r in rules["rules"] if r["type"] == "schema")
    return {"final": None, "decision": "BLOCK", "score": 0.0, "caught": [schema_id],
            "soft": [], "loops": 0, "reason": f"{schema_id}: {exc}", "history": []}


def make_row(case, number, result, rules):
    expect, decision = case["expect"], result["decision"]
    why = []
    # Check 1: the case's expectation and result invariants.
    if decision not in expect["decisions"]:
        why.append(f"decision {decision}, expected one of {expect['decisions']}")
    if expect["caught"] != "any" and result["caught"] != sorted(expect["caught"]):
        why.append(f"caught {result['caught']}, expected {sorted(expect['caught'])}")
    if "soft" in expect and result["soft"] != sorted(expect["soft"]):
        why.append(f"soft {result['soft']}, expected {sorted(expect['soft'])}")
    if (result["final"] is None) != (decision in ("BLOCK", "ESCALATED")):
        why.append("final must be null exactly when the decision is BLOCK or ESCALATED")
    if decision in ("BLOCK", "ESCALATED") and result["score"] != 0:
        why.append(f"score {result['score']} for {decision}, expected 0")
    if not 0 <= result["loops"] <= rules["max_loops"]:
        why.append(f"loops {result['loops']} outside 0..{rules['max_loops']}")
    if decision == "WARN":
        if not result["soft"]:
            why.append("WARN without any soft rule")
        missing = [s for s in result["soft"] if s not in result["reason"]]
        if missing:
            why.append(f"WARN reason does not name {missing}")

    # Check 2: independent leak detector on cleared copy.
    leaks = []
    if decision in CLEARED and result["final"] is not None:
        still = [v["rule_id"] for v in gate.check_rules(result["final"], rules)
                 if v["severity"] == "hard"]
        if still:
            why.append(f"cleared copy still breaks {still}")
        leaks = detect_leaks(result["final"])
        if leaks:
            why.append(f"LEAK in cleared copy: {', '.join(leaks)}")

    return {"key": f"{case['id']}.{number}", "case": case["id"], "name": case["name"],
            "variant": number, "decision": decision, "score": result["score"],
            "loops": result["loops"], "caught": result["caught"], "leaks": leaks,
            "reason": result["reason"], "status": "FAIL" if why else "ok", "why": why}


def run_case(case, seed_brief, rules, agents):
    case_rules = dict(rules, budget=dict(case["budget"])) if "budget" in case else rules
    if "idea" in case:
        try:
            results = gate.run_pipeline(case["idea"], case_rules, agents)["results"]
        except ContractError as exc:      # strategist/writer broke the contract
            results = [_pipeline_block(exc, rules) for _ in range(3)]
    else:
        results = [gate.gate_variant(d, seed_brief, case_rules, agents) for d in case["drafts"]]
    return [make_row(case, n, r, rules) for n, r in enumerate(results, 1)]


def untripped_rules(rows, rules):
    soft_ids = [r["id"] for r in rules["rules"] if r["severity"] == "soft"]
    tripped = set()
    for row in rows:
        tripped.update(row["caught"])
        if row["decision"] == "WARN":
            tripped.update(s for s in soft_ids if s in row["reason"])
    return [r["id"] for r in rules["rules"] if r["id"] not in tripped]


def print_row(row):
    print(f"{row['key']:6} {row['status']:4} {row['decision']:9} score={row['score']:<4} "
          f"edits={row['loops']} caught={','.join(row['caught']) or '-'} "
          f"leaks={','.join(row['leaks']) or '-'}  {row['name']}", flush=True)
    for line in row["why"]:
        print(f"         why: {line}", flush=True)


def run_evals(rules, cases_path, agents):
    doc = load_cases(cases_path, rules)
    rows = []
    for case in doc["cases"]:
        for row in run_case(case, doc["seed_brief"], rules, agents):
            print_row(row)
            rows.append(row)
    return rows
