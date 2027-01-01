"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

export const THEMES = ["white", "matcha", "peach", "sky", "lavender", "dark", "brown", "cyber", "forest"] as const;
export type Theme = (typeof THEMES)[number];
export const LIGHT_THEMES = new Set<Theme>(["white", "matcha", "peach", "sky", "lavender"]);
export const THEME_KEY = "theme";
const DEFAULT_THEME: Theme = "white";

const listeners = new Set<() => void>();

const isTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);

function read(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  // Another tab changed the theme.
  const onStorage = (e: StorageEvent) => e.key === THEME_KEY && notify();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

/** Puts the theme on <html> (the class drives the CSS tokens) and keeps the browser's own UI in step. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove(...THEMES);
  root.classList.add(theme);
  root.style.colorScheme = LIGHT_THEMES.has(theme) ? "light" : "dark";
}

/** Briefly turns CSS transitions off so every surface switches colour at once instead of fading unevenly. */
function withoutTransitions(change: () => void) {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(style);
  change();
  window.getComputedStyle(document.body); // flush the change while transitions are off
  setTimeout(() => style.remove(), 1);
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode: the choice just won't persist.
  }
  withoutTransitions(() => applyTheme(theme));
  listeners.forEach((notify) => notify());
}

/** Current theme; `white` (Paper) until the client has read the stored choice. */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => DEFAULT_THEME);
  return { theme, resolvedTheme: theme, setTheme };
}

/**
 * Runs in <head> before first paint to apply the saved theme and avoid a flash of the wrong one. Inserted by
 * ThemeScript, not written as a <script> in JSX: React warns in development about a script rendered by a
 * component, since it never runs on the client (it only needs to run on the initial document).
 */
const THEME_SCRIPT = `try{var all=${JSON.stringify(THEMES)};var light=${JSON.stringify([...LIGHT_THEMES])};var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(all.indexOf(t)===-1)t="white";var r=document.documentElement;r.classList.remove.apply(r.classList,all);r.classList.add(t);r.style.colorScheme=light.indexOf(t)!==-1?"light":"dark"}catch(e){}`;

/**
 * Puts THEME_SCRIPT into the server-rendered HTML once (useServerInsertedHTML runs on every flush, hence the
 * ref), as the Next.js docs suggest for a theme script. Render it before anything that can suspend, or the
 * script lands in <body> instead of <head>. Also re-applies the theme on mount: in development, Strict Mode's
 * remount resets <html>'s class to the JSX value, dropping the one the script set (a no-op in production).
 */
export function ThemeScript() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
  });
  useLayoutEffect(() => applyTheme(read()), []);
  return null;
}
