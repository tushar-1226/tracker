"use client";

import { Moon, Palette, Sun } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { haptic } from "@/lib/mobile";
import { cn } from "@/lib/utils";
import { LIGHT_THEMES, THEMES, type Theme, useTheme } from "../theme";

const subscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);

export const THEME_OPTIONS: { id: Theme; label: string; color: string; ink: string; dots: [string, string, string] }[] = [
  { id: "white", label: "Acid Cream", color: "#fffdf5", ink: "#111111", dots: ["#8b5cf6", "#34d399", "#facc15"] },
  { id: "matcha", label: "Matcha Mint", color: "#f3faf3", ink: "#0f2419", dots: ["#4ade80", "#2dd4bf", "#facc15"] },
  { id: "peach", label: "Peach Sorbet", color: "#fff5f0", ink: "#231410", dots: ["#fb7185", "#fbbf24", "#34d399"] },
  { id: "sky", label: "Retro Sky", color: "#f0f7ff", ink: "#0f172a", dots: ["#38bdf8", "#818cf8", "#34d399"] },
  { id: "lavender", label: "Lilac Fizz", color: "#f7f3ff", ink: "#1a102b", dots: ["#c084fc", "#f472b6", "#38bdf8"] },
  { id: "dark", label: "Midnight Pop", color: "#0f0f12", ink: "#f4f4f0", dots: ["#a78bfa", "#34d399", "#fb7185"] },
  { id: "brown", label: "Cocoa Pop", color: "#1a1412", ink: "#f5e6d3", dots: ["#fbbf24", "#4ade80", "#fb7185"] },
  { id: "cyber", label: "Neon Cyber", color: "#090d16", ink: "#e2e8f0", dots: ["#22d3ee", "#fde047", "#fb7185"] },
  { id: "forest", label: "Pine Night", color: "#0c1713", ink: "#ecfdf5", dots: ["#4ade80", "#2dd4bf", "#facc15"] },
];

/** Theme switch with a circular reveal expanding from the click point on desktops. */
export function useThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();

  return useCallback(
    (origin?: { x: number; y: number }) => {
      const idx = THEMES.indexOf(resolvedTheme);
      const next = THEMES[(idx + 1) % THEMES.length];
      const apply = () => setTheme(next);
      haptic(8);

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (!document.startViewTransition || reduce || !fine) return apply();

      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? window.innerHeight / 2;
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

      document.startViewTransition(apply).ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 500, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      });
    },
    [resolvedTheme, setTheme],
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const toggle = useThemeSwitch();
  const { resolvedTheme } = useTheme();
  const mounted = useHydrated();
  const active = mounted ? resolvedTheme : "white";
  const isLight = LIGHT_THEMES.has(active);
  const label = THEME_OPTIONS.find((t) => t.id === active)?.label ?? active;

  return (
    <button
      type="button"
      aria-label={mounted ? `Switch theme (currently ${label})` : "Switch theme"}
      title={mounted ? `Theme: ${label}` : "Switch theme"}
      onClick={(e) => toggle({ x: e.clientX, y: e.clientY })}
      className={cn(
        "relative inline-flex size-10 items-center justify-center rounded-2xl bg-surface shadow-soft transition-transform active:scale-95",
        className,
      )}
    >
      {!mounted ? <Palette className="size-4" /> : isLight ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const mounted = useHydrated();
  const activeTheme = mounted ? theme : "white";

  return (
    <div className="grid w-full grid-cols-2 gap-2.5 sm:w-[390px] sm:grid-cols-3" role="radiogroup" aria-label="Theme">
      {THEME_OPTIONS.map((option) => {
        const selected = activeTheme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              haptic(8);
              setTheme(option.id);
              emitTrackNotification({ title: "Theme updated", body: `${option.label} applied.`, tag: "theme-change" });
            }}
            className={cn(
              "rounded-xl border-2 p-2 text-left transition-transform active:translate-y-0.5",
              selected
                ? "border-foreground bg-tint text-on-tint shadow-[3px_3px_0_0_var(--border)]"
                : "border-border bg-surface",
            )}
          >
            <span
              className="mb-2 flex h-12 items-end justify-between rounded-lg border-2 border-foreground p-2"
              style={{ background: option.color, color: option.ink }}
            >
              <span className="flex gap-1">
                {option.dots.map((d) => (
                  <span key={d} className="size-2.5 rounded-full border border-current" style={{ background: d }} />
                ))}
              </span>
              <span className="h-2 w-6 rounded-sm opacity-75" style={{ background: option.ink }} />
            </span>
            <span className="block truncate px-1 text-xs font-extrabold">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
