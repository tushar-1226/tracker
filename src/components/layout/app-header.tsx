"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Day } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { WorkspaceSummary } from "@/server/workspaces";
import { useCommandPalette } from "./command-palette";
import { QuickAdd } from "./quick-add";
import { ThemeToggle } from "./theme-toggle";
import { WorkspaceSwitcher } from "./workspace-switcher";

/** Slim mobile header (< md) with Neo-Brutalist border & offset shadow on scroll. */
export function AppHeader({
  userName,
  level,
  workspaces = [],
  activeWorkspaceId = null,
  today,
  units = "kg",
}: {
  userName: string;
  level: number;
  levelProgress: number;
  workspaces?: WorkspaceSummary[];
  activeWorkspaceId?: string | null;
  today?: Day;
  units?: "kg" | "lb";
}) {
  const palette = useCommandPalette();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="sticky top-0 z-30 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] md:hidden">
      <header
        className={cn(
          "mx-auto flex w-full max-w-6xl items-center justify-between rounded-2xl px-3 py-2 transition-all duration-200",
          scrolled ? "border-2 border-border bg-surface shadow-[3px_3px_0_0_var(--shadow-color)]" : "border-2 border-transparent bg-transparent",
        )}
      >
        <div className="flex items-center gap-2">
          <Link href="/" className="group flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <span className="flex size-8 items-center justify-center rounded-xl border-2 border-border bg-tint text-sm font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]">
              t
            </span>
            track<span className="-ml-1.5 text-tint">.</span>
          </Link>
          <WorkspaceSwitcher workspaces={workspaces} activeWorkspaceId={activeWorkspaceId} />
        </div>
        <div className="flex items-center gap-1.5">
          {today && <QuickAdd today={today} units={units} />}
          <button
            type="button"
            onClick={palette.open}
            aria-label="Search (⌘K)"
            className="inline-flex size-9 items-center justify-center rounded-xl border-2 border-border bg-surface text-foreground shadow-[2px_2px_0_0_var(--shadow-color)] active:translate-y-0.5 active:shadow-none"
          >
            <Search className="size-4" />
          </button>
          <ThemeToggle className="size-9 rounded-xl border-2 border-border bg-surface shadow-[2px_2px_0_0_var(--shadow-color)]" />
          <Link
            href="/progress"
            aria-label={`${userName}, level ${level}`}
            title={`Level ${level}`}
            className="inline-flex size-9 items-center justify-center rounded-xl border-2 border-border bg-tint text-xs font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]"
          >
            {userName.charAt(0).toUpperCase()}
          </Link>
        </div>
      </header>
    </div>
  );
}
