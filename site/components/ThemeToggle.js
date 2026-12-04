"use client";
// Light and dark themes. With no stored choice the site follows the system setting; the button stores
// the visitor's choice in localStorage. The inline script in layout.js applies it before first paint.
import { useEffect, useState } from "react";

const current = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

export default function ThemeToggle() {
  const [theme, setTheme] = useState(null);
  useEffect(() => {
    setTheme(current());
    const mq = matchMedia("(prefers-color-scheme: light)");
    const sync = () => setTheme(current());
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const next = theme === "light" ? "dark" : "light";
  const flip = () => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
    setTheme(next);
  };
  return (
    <button type="button" className="theme-toggle" onClick={flip} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      {/* Sun for "go light", a crescent for "go dark"; 1.5 px strokes per MASTER.md */}
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        {next === "light" ? (
          <>
            <circle cx="9" cy="9" r="3.25" />
            <path d="M9 1.75v1.5M9 14.75v1.5M1.75 9h1.5M14.75 9h1.5M3.87 3.87l1.06 1.06M13.07 13.07l1.06 1.06M3.87 14.13l1.06-1.06M13.07 4.93l1.06-1.06" />
          </>
        ) : (
          <path d="M14.5 10.9A6 6 0 0 1 7.1 3.5a6 6 0 1 0 7.4 7.4Z" />
        )}
      </svg>
    </button>
  );
}
