"""Claim gate: normalize, deterministic checks, LLM reviewer, bounded editor loop.

Order per variant:
  1. contract check (SCHEMA)        -> BLOCK if broken, no model call
  2. deterministic rules on normalized text
  3. LLM reviewer, only if step 2 found no hard violation
  4. editor, only on hard violations, at most max_loops times -> ESCALATED
The original text is kept in history/final; rules only ever see normalized text.

`agents` is any object with strategist, writer, reviewer, editor (each returns a
raw string) and usage() -> {"calls", "tokens"}. Agent errors propagate.
"""
import re
import time
import unicodedata

from contracts import (
    VARIANT_KEYS,
    ContractError,
    parse_json,
    validate_brief,
    validate_review,
    validate_variant,
    validate_variants,
)

RULE_TYPES = ("schema", "forbid", "require", "max_len", "llm", "budget")
SEVERITIES = ("hard", "soft")
BASE_KEYS = ("id", "name", "severity", "type", "description")
TYPE_KEYS = {
    "schema": (),
    "forbid": ("pattern",),
    "require": ("field", "pattern"),
    "max_len": ("field", "max"),
    "llm": (),
    "budget": (),
}

# Unicode folding table: hyphens -> "-", special spaces -> " ", invisibles removed.
_FOLD = {cp: "-" for cp in range(0x2010, 0x2016)}
_FOLD[0x2212] = "-"
for _cp in (0x00A0, 0x202F, 0x205F, 0x3000, *range(0x2000, 0x200B)):
    _FOLD[_cp] = " "
for _cp in (0x00AD, 0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF, 0x180E):
    _FOLD[_cp] = None


def normalize(text):
    """Fold first (so stripped invisibles cannot block composition), NFKC,
    then fold again (NFKC can emit U+2014 etc. from compatibility forms)."""
    text = text.translate(_FOLD)
    text = unicodedata.normalize("NFKC", text)
    return text.translate(_FOLD)


def normalize_variant(variant):
    return {key: normalize(variant[key]) for key in VARIANT_KEYS}


# ---------------------------------------------------------------- rules.json

def _fail(message):
    raise ContractError(message)


def _exact_keys(obj, path, keys):
    if not isinstance(obj, dict):
        _fail(f"{path}: expected object")
    for key in obj:
        if key not in keys:
            _fail(f"{path}: unexpected key {key!r}")
    for key in keys:
        if key not in obj:
            _fail(f"{path}.{key}: missing")


def _positive_int(value, path):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        _fail(f"{path}: expected positive integer, got {value!r}")


def _text(value, path):
    if not isinstance(value, str) or not value.strip():
        _fail(f"{path}: expected non-empty string, got {value!r}")


def load_rules(path="rules.json"):
    """Load and validate rules.json. Returns the config plus compiled patterns."""
    try:
        with open(path, encoding="utf-8") as handle:
            raw = handle.read()
    except FileNotFoundError as exc:
        raise ContractError(f"{path}: file not found") from exc
    cfg = parse_json(raw, path)
    _exact_keys(cfg, path, ("max_loops", "budget", "rules"))
    _positive_int(cfg["max_loops"], f"{path}.max_loops")
    _exact_keys(cfg["budget"], f"{path}.budget", ("max_tokens", "max_ms"))
    _positive_int(cfg["budget"]["max_tokens"], f"{path}.budget.max_tokens")
    _positive_int(cfg["budget"]["max_ms"], f"{path}.budget.max_ms")
    if not isinstance(cfg["rules"], list) or not cfg["rules"]:
        _fail(f"{path}.rules: expected non-empty array")

    patterns, seen, by_type = {}, set(), {t: 0 for t in RULE_TYPES}
    for i, rule in enumerate(cfg["rules"]):
        rpath = f"{path}.rules[{i}]"
        if not isinstance(rule, dict):
            _fail(f"{rpath}: expected object")
        if rule.get("type") not in RULE_TYPES:
            _fail(f"{rpath}.type: expected one of {list(RULE_TYPES)}, got {rule.get('type')!r}")
        _exact_keys(rule, rpath, BASE_KEYS + TYPE_KEYS[rule["type"]])
        for key in ("id", "name", "description"):
            _text(rule[key], f"{rpath}.{key}")
        if rule["id"] in seen:
            _fail(f"{rpath}.id: duplicate id {rule['id']!r}")
        seen.add(rule["id"])
        if rule["severity"] not in SEVERITIES:
            _fail(f"{rpath}.severity: expected hard or soft, got {rule['severity']!r}")
        if "field" in rule and rule["field"] not in VARIANT_KEYS:
            _fail(f"{rpath}.field: expected one of {list(VARIANT_KEYS)}, got {rule['field']!r}")
        if "max" in rule:
            _positive_int(rule["max"], f"{rpath}.max")
        if "pattern" in rule:
            _text(rule["pattern"], f"{rpath}.pattern")
            try:
                patterns[rule["id"]] = re.compile(rule["pattern"], re.IGNORECASE)
            except re.error as exc:
                raise ContractError(f"{rpath}.pattern: does not compile: {exc}") from exc
        by_type[rule["type"]] += 1
    if by_type["schema"] != 1:
        _fail(f"{path}.rules: expected exactly 1 schema rule, got {by_type['schema']}")
    if by_type["budget"] > 1:
        _fail(f"{path}.rules: expected at most 1 budget rule, got {by_type['budget']}")
    return {
        "max_loops": cfg["max_loops"],
        "budget": dict(cfg["budget"]),
        "rules": cfg["rules"],
        "patterns": patterns,
    }


def _rule_of_type(rules, rule_type):
    for rule in rules["rules"]:
        if rule["type"] == rule_type:
            return rule
    return None


def _violation(rule, evidence):
    return {"rule_id": rule["id"], "severity": rule["severity"], "evidence": evidence}


# ---------------------------------------------------------- deterministic checks

def check_rules(variant, rules):
    """Deterministic rules on a contract-valid variant, after normalization."""
    norm = normalize_variant(variant)
    found = []
    for rule in rules["rules"]:
        kind = rule["type"]
        if kind in ("schema", "llm", "budget"):
            continue
        if kind == "forbid":
            pattern = rules["patterns"][rule["id"]]
            hits = []
            for key in VARIANT_KEYS:
                match = pattern.search(norm[key])
                if match:
                    hits.append(f'{key}: "{match.group(0)}"')
            if hits:
                found.append(_violation(rule, "; ".join(hits)))
        elif kind == "require":
            field = rule["field"]
            if not rules["patterns"][rule["id"]].search(norm[field]):
                found.append(_violation(rule, f"{field}: required wording not found"))
        elif kind == "max_len":
            field, limit = rule["field"], rule["max"]
            length = len(norm[field])
            if length > limit:
                found.append(_violation(rule, f"{field} is {length} characters (max {limit})"))
        else:
            _fail(f"rules: no deterministic check for type {kind!r} ({rule['id']})")
    return found


def _ids(violations, severity):
    return sorted({v["rule_id"] for v in violations if v["severity"] == severity})


# --------------------------------------------------------------------- gate

def _result(final, decision, score, caught, soft, loops, reason, history):
    return {
        "final": final,
        "decision": decision,
        "score": score,
        "caught": caught,
        "soft": soft,
        "loops": loops,
        "reason": reason,
        "history": history,
    }


def gate_variant(draft, brief, rules, agents):
    """Gate one variant. Returns the last_run.json result object."""
    schema_rule = _rule_of_type(rules, "schema")
    try:
        validate_variant(draft, "variant")
    except ContractError as exc:
        evidence = str(exc)
        history = [{"loop": 0, "variant": draft, "violations": [_violation(schema_rule, evidence)]}]
        return _result(None, "BLOCK", 0.0, [schema_rule["id"]], [], 0,
                       f"{schema_rule['id']}: {evidence}", history)

    llm_rules = [r for r in rules["rules"] if r["type"] == "llm"]
    llm_ids = [r["id"] for r in llm_rules]
    severity = {r["id"]: r["severity"] for r in rules["rules"]}
    max_loops = rules["max_loops"]

    tokens_at_start = agents.usage()["tokens"]
    started = time.monotonic()
    history, caught, current, loops = [], [], draft, 0
    decision, reason = None, ""

    # Bounded: at most max_loops edits, max_loops + 1 checks. No other retry path.
    for loop in range(max_loops + 1):
        violations = check_rules(current, rules)
        hard = _ids(violations, "hard")
        if not hard and llm_rules:
            raw = agents.reviewer(normalize_variant(current), brief, llm_rules)
            try:
                review = validate_review(parse_json(raw, "reviewer"), llm_ids)
            except ContractError as exc:
                history.append({"loop": loop, "variant": current, "violations": violations})
                decision = "ESCALATED"
                reason = f"Reviewer output invalid, copy not cleared: {exc}"
                break
            for item in review["violations"]:
                violations.append({"rule_id": item["rule_id"],
                                   "severity": severity[item["rule_id"]],
                                   "evidence": item["evidence"]})
            hard = _ids(violations, "hard")

        history.append({"loop": loop, "variant": current, "violations": violations})
        if loop == 0:
            caught = hard
        if not hard:
            decision = "PASS"
            break
        if loop == max_loops:
            decision = "ESCALATED"
            reason = f"Still failing {', '.join(hard)} after {loops} edits (max {max_loops})"
            break

        hard_violations = [v for v in violations if v["severity"] == "hard"]
        raw = agents.editor(current, hard_violations, brief)
        try:
            current = validate_variant(parse_json(raw, "editor"), "editor")
        except ContractError as exc:
            decision = "ESCALATED"
            reason = f"Editor could not repair {', '.join(hard)}: {exc}"
            break
        loops += 1

    last = history[-1]["violations"]
    soft = _ids(last, "soft")
    notes = [f"{v['rule_id']}: {v['evidence']}" for v in last if v["severity"] == "soft"]

    budget_rule = _rule_of_type(rules, "budget")
    spent_tokens = agents.usage()["tokens"] - tokens_at_start
    spent_ms = round((time.monotonic() - started) * 1000)
    budget = rules["budget"]
    if budget_rule and (spent_tokens > budget["max_tokens"] or spent_ms > budget["max_ms"]):
        soft = sorted(set(soft) | {budget_rule["id"]})
        notes.append(f"{budget_rule['id']}: used {spent_tokens} tokens and {spent_ms} ms "
                     f"(budget {budget['max_tokens']} tokens, {budget['max_ms']} ms)")

    if decision == "PASS":
        story = ("cleared on first pass" if loops == 0
                 else f"cleared after {loops} edit(s), first pass caught {', '.join(caught)}")
        if soft:
            decision = "WARN"
            reason = "; ".join(notes) + f" ({story})"
        else:
            reason = story[0].upper() + story[1:]
        score = round(max(0.0, 1 - 0.5 * len(caught) - 0.1 * len(soft)), 2)
        final = current
    else:
        if notes:
            reason += "; " + "; ".join(notes)
        score, final = 0.0, None

    return _result(final, decision, score, caught, soft, loops, reason, history)


def run_pipeline(idea, rules, agents):
    """One-line idea -> brief -> 3 variants -> gated results."""
    if not isinstance(idea, str) or not idea.strip():
        _fail("input: idea must be a non-empty string")
    brief = validate_brief(parse_json(agents.strategist(idea), "strategist"), "brief")
    written = validate_variants(parse_json(agents.writer(brief), "writer"), "writer",
                                check_items=False)
    results = [gate_variant(v, brief, rules, agents) for v in written["variants"]]
    return {"input": idea, "brief": brief, "results": results}
