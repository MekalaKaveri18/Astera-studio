import type { CSSProperties } from "react";
import type { Variant } from "@/lib/data";
import { paletteFor } from "@/lib/ui";

const NO_COPY: Variant = {
  headline: "No valid copy",
  body: "This draft broke the output contract, so there is nothing to show.",
  cta: "Held",
  disclaimer: "Held for review.",
};

/** The ad as it would run. A card the gate did not clear is shown held back, never as a shippable ad. */
export default function AdCard({ variant, mood, held }: {
  variant: Variant | null; mood: string; held?: { decision: string; rules: string[] } | null;
}) {
  const p = paletteFor(mood), v = variant ?? NO_COPY;
  const style = { "--bg": p.bg, "--fg": p.fg, "--accent": p.accent, "--shape": p.shape } as CSSProperties;
  return (
    <div className="ad-frame">
      <article className="ad" style={style}>
        <div className="ad-art" />
        <header className="ad-brand">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2" />
            <circle cx="18.2" cy="5.8" r="3" fill="var(--accent)" />
          </svg>
          <span>Astera Health</span>
        </header>
        <div className="ad-copy"><h3>{v.headline}</h3><p>{v.body}</p></div>
        <div className="ad-cta"><span className="ad-btn">{v.cta} &rarr;</span></div>
        <footer className="ad-fine">{v.disclaimer}</footer>
        {held && (
          <div className="ad-held">
            <b>Held for review</b>
            <span>{held.decision.charAt(0) + held.decision.slice(1).toLowerCase()}: not cleared to run.</span>
            <div className="rules">{held.rules.map((id) => <i key={id} className="rule">{id}</i>)}</div>
          </div>
        )}
      </article>
    </div>
  );
}
