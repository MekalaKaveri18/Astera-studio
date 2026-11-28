"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", label: "Ad review" },
  { href: "/evals", label: "Evals" },
];

function toggleTheme() {
  const root = document.documentElement;
  const current = root.dataset.theme
    || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = current === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("astera-theme", next);
  } catch {
    // Storage blocked (private mode): the theme still applies for this page view.
  }
}

export default function Header() {
  const pathname = usePathname();
  return (
    <header className="top">
      <div className="brand">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="18.2" cy="5.8" r="3" fill="var(--accent)" />
        </svg>
        Astera Studio
      </div>
      <nav className="nav" aria-label="Pages">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} aria-current={pathname === p.href ? "page" : undefined}>{p.label}</Link>
        ))}
      </nav>
      <div className="tools">
        <button className="icon-btn" type="button" onClick={toggleTheme} aria-label="Toggle light and dark theme">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" />
          </svg>
        </button>
      </div>
    </header>
  );
}
