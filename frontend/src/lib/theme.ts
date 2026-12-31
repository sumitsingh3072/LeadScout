import { useEffect, useState } from "react";

const KEY = "leadscout-theme";
const root = () => document.documentElement;

// Light by default. Dark only when the visitor picked it with the toggle.
function initial(): boolean {
  if (new URLSearchParams(location.search).get("theme") === "dark") return true;
  try {
    return localStorage.getItem(KEY) === "dark";
  } catch {
    return false;
  }
}

export function applyInitialTheme() {
  root().classList.toggle("dark", initial());
}

export function setTheme(dark: boolean, remember = true) {
  root().classList.toggle("dark", dark);
  if (remember) {
    try { localStorage.setItem(KEY, dark ? "dark" : "light"); } catch { /* ignore */ }
  }
}

export function useIsDark() {
  const [dark, setDark] = useState(() => root().classList.contains("dark"));
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(root().classList.contains("dark")));
    mo.observe(root(), { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}
