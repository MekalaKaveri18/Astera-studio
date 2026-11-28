"""Typed contracts for every agent handoff.

Strict by design: no coercion, no defaults, no repair. Each validator checks
an exact key set in a fixed order and raises ContractError on the first bad
field, naming its path. Valid input is returned unchanged.
"""
import json

BRIEF_KEYS = ("product", "audience", "angle", "tone", "mood", "avoid_claims")
VARIANT_KEYS = ("headline", "body", "cta", "disclaimer")
VIOLATION_KEYS = ("rule_id", "evidence")
VARIANT_COUNT = 3


class ContractError(ValueError):
    """A handoff did not match its contract. The message names the field."""


def _type_name(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, str):
        return "string"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return type(value).__name__


def parse_json(raw, what):
    """Parse raw model output into a JSON object. Rejects anything else."""
    if not isinstance(raw, str):
        raise ContractError(f"{what}: expected a JSON string, got {_type_name(raw)}")

    def no_duplicates(pairs):
        obj = {}
        for key, value in pairs:
            if key in obj:
                raise ContractError(f"{what}: duplicate key {key!r}")
            obj[key] = value
        return obj

    def no_constants(name):
        raise ContractError(f"{what}: non-standard JSON constant {name}")

    try:
        obj = json.loads(raw, object_pairs_hook=no_duplicates, parse_constant=no_constants)
    except json.JSONDecodeError as exc:
        raise ContractError(
            f"{what}: invalid JSON at line {exc.lineno} column {exc.colno}: {exc.msg}"
        ) from exc
    if not isinstance(obj, dict):
        raise ContractError(f"{what}: expected a JSON object, got {_type_name(obj)}")
    return obj


def _object(obj, path, keys):
    if not isinstance(obj, dict):
        raise ContractError(f"{path}: expected object, got {_type_name(obj)}")
    for key in obj:
        if key not in keys:
            raise ContractError(f"{path}: unexpected key {key!r}")
    for key in keys:
        if key not in obj:
            raise ContractError(f"{path}.{key}: missing")


def _string(value, path):
    if not isinstance(value, str):
        raise ContractError(f"{path}: expected non-empty string, got {_type_name(value)}")
    if not value.strip():
        raise ContractError(f"{path}: empty string")


def _array(value, path):
    if not isinstance(value, list):
        raise ContractError(f"{path}: expected array, got {_type_name(value)}")


def validate_brief(obj, path="brief"):
    _object(obj, path, BRIEF_KEYS)
    for key in BRIEF_KEYS[:-1]:
        _string(obj[key], f"{path}.{key}")
    claims = obj["avoid_claims"]
    _array(claims, f"{path}.avoid_claims")
    for i, claim in enumerate(claims):
        _string(claim, f"{path}.avoid_claims[{i}]")
    return obj


def validate_variant(obj, path="variant"):
    _object(obj, path, VARIANT_KEYS)
    for key in VARIANT_KEYS:
        _string(obj[key], f"{path}.{key}")
    return obj


def validate_variants(obj, path="writer", check_items=True):
    """Exactly 3 variants. check_items=False checks only the outer shape and
    count, so the gate can BLOCK a single malformed variant on its own."""
    _object(obj, path, ("variants",))
    variants = obj["variants"]
    _array(variants, f"{path}.variants")
    if len(variants) != VARIANT_COUNT:
        raise ContractError(
            f"{path}.variants: expected exactly {VARIANT_COUNT} variants, got {len(variants)}"
        )
    if check_items:
        for i, variant in enumerate(variants):
            validate_variant(variant, f"{path}.variants[{i}]")
    return obj


def validate_review(obj, allowed_ids, path="review"):
    allowed = set(allowed_ids)
    if not allowed:
        raise ContractError(f"{path}: no llm rule ids to review against")
    _object(obj, path, ("violations",))
    violations = obj["violations"]
    _array(violations, f"{path}.violations")
    for i, item in enumerate(violations):
        item_path = f"{path}.violations[{i}]"
        _object(item, item_path, VIOLATION_KEYS)
        _string(item["rule_id"], f"{item_path}.rule_id")
        if item["rule_id"] not in allowed:
            raise ContractError(
                f"{item_path}.rule_id: {item['rule_id']!r} is not one of {sorted(allowed)}"
            )
        _string(item["evidence"], f"{item_path}.evidence")
    return obj
