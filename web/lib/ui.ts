import type { Decision, EvalRow, GateResult } from "./data";

export const CLS: Record<Decision, "ok" | "warn" | "bad"> = { PASS: "ok", WARN: "warn", ESCALATED: "bad", BLOCK: "bad" };

export function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

/** One plain sentence on how a draft got through the gate. Works for a gate result or an eval row. */
export function story(r: Pick<GateResult | EvalRow, "decision" | "caught" | "loops">): string {
  const n = r.caught.length;
  switch (r.decision) {
    case "PASS":
      if (r.loops === 0) return "Clean on the first pass. Nothing needed fixing.";
      return `The first draft broke ${n} rule${n === 1 ? "" : "s"}. It was rewritten ${
        r.loops === 1 ? "once" : `${r.loops} times`} and then cleared.`;
    case "WARN":
      return "Cleared, with a warning a person should glance at.";
    case "ESCALATED":
      return "The editor could not repair this draft, so it is held for a person to decide.";
    case "BLOCK":
      return "The draft broke the output contract, so there was nothing to edit. It is held.";
  }
}

// Keyword in the strategist's mood -> ad card palette. First match wins; anything else gets slate.
export interface Palette { bg: string; fg: string; accent: string; shape: string }
const PALETTES: [string, Palette][] = [
  ["teal", { bg: "#0C3A3B", fg: "#EAF4F1", accent: "#7FD6C2", shape: "#115252" }],
  ["green", { bg: "#DCEBCB", fg: "#14301A", accent: "#2E7D32", shape: "#C8DEB2" }],
  ["indigo", { bg: "#1C2150", fg: "#ECEEFB", accent: "#A3AEFF", shape: "#272E6B" }],
  ["sand", { bg: "#E6DAC8", fg: "#2A2018", accent: "#1F5F7A", shape: "#D9C9B2" }],
];
const SLATE: Palette = { bg: "#26313A", fg: "#EEF2F4", accent: "#9CC9E4", shape: "#303D48" };

export function paletteFor(mood: string): Palette {
  const low = mood.toLowerCase();
  return PALETTES.find(([key]) => low.includes(key))?.[1] ?? SLATE;
}
