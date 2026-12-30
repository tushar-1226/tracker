"use client";

import { Leaf, Moon, Sun } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { useTheme } from "../theme";

const subscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);

/** Theme switch with a circular reveal expanding from the click point. */
export function useThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();

  return useCallback(
    (origin?: { x: number; y: number }) => {
      const next = resolvedTheme === "dark" ? "brown" : resolvedTheme === "brown" ? "white" : "dark";
      // setTheme applies the class synchronously, so the transition snapshot captures the new theme.
      const apply = () => setTheme(next);

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // The full-page snapshot and clip-path reveal stutter on phones, so only desktops get it.
      const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (!document.startViewTransition || reduce || !fine) return apply();

      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? window.innerHeight / 2;
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

      document.startViewTransition(apply).ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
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

  return (
    <button
      type="button"
      aria-label={mounted ? `Switch theme (currently ${resolvedTheme ?? "white"})` : "Switch theme"}
      onClick={(e) => toggle({ x: e.clientX, y: e.clientY })}
      className={cn(
        "relative inline-flex size-10 items-center justify-center rounded-2xl bg-surface shadow-soft transition-all hover:-translate-y-0.5 hover:bg-subtle",
        className,
      )}
    >
      <Sun className="size-4 scale-100 rotate-0 transition-transform duration-500 ease-out-expo dark:scale-0 dark:-rotate-90 [.brown_&]:scale-0 [.brown_&]:-rotate-90" />
      <Moon className="absolute size-4 scale-0 rotate-90 transition-transform duration-500 ease-out-expo dark:scale-100 dark:rotate-0" />
      <Leaf className="absolute size-4 scale-0 rotate-45 transition-transform duration-500 ease-out-expo [.brown_&]:scale-100 [.brown_&]:rotate-0" />
    </button>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const mounted = useHydrated();
  const activeTheme = mounted ? theme : "white";
  const options = [
    { id: "white", label: "Acid Cream", color: "#fffdf5", ink: "#111111", dots: ["#8b5cf6", "#34d399", "#facc15"] },
    { id: "dark", label: "Midnight Pop", color: "#0f0f12", ink: "#f4f4f0", dots: ["#a78bfa", "#34d399", "#fb7185"] },
    { id: "brown", label: "Cocoa Pop", color: "#1a1412", ink: "#f5e6d3", dots: ["#fbbf24", "#4ade80", "#fb7185"] },
  ] as const;
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={activeTheme === option.id}
          onClick={() => setTheme(option.id)}
          className={`group rounded-xl border-2 p-2 text-left transition-transform active:translate-y-0.5 ${activeTheme === option.id ? "border-foreground bg-tint text-on-tint shadow-[3px_3px_0_0_var(--border)]" : "border-border bg-surface hover:-translate-y-0.5"}`}
        >
          <span className="mb-2 flex h-12 items-end justify-between rounded-lg border-2 border-foreground p-2" style={{ background: option.color, color: option.ink }}>
            <span className="flex gap-1">
              {option.dots.map((d) => (
                <span key={d} className="size-2.5 rounded-full border border-current" style={{ background: d }} />
              ))}
            </span>
            <span className="h-2 w-6 rounded-sm opacity-70" style={{ background: option.ink }} />
          </span>
          <span className="px-1 text-xs font-bold">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
