"use client";

import { LogOut, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import type { Day } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { logout } from "@/server/actions/auth";
import type { WorkspaceSummary } from "@/server/workspaces";
import { useCommandPalette } from "./command-palette";
import { NAV_SECTIONS, isActive } from "./nav";
import { QuickAdd } from "./quick-add";
import { sectionOf } from "./section-scope";
import { ThemeToggle } from "./theme-toggle";
import { WorkspaceSwitcher } from "./workspace-switcher";

const RAIL_KEY = "track:rail-collapsed";
const RAIL_EVENT = "track:rail-toggle";

function readCollapsed() {
  try {
    return localStorage.getItem(RAIL_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeRail(cb: () => void) {
  window.addEventListener(RAIL_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(RAIL_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function toggleCollapsed() {
  try {
    localStorage.setItem(RAIL_KEY, readCollapsed() ? "0" : "1");
  } catch {}
  window.dispatchEvent(new Event(RAIL_EVENT));
}

/**
 * Neo-Brutalist Pop Collapsible Sidebar Rail for desktop & tablet (md+).
 */
export function SidebarRail({
  userName,
  level,
  levelProgress,
  workspaces,
  activeWorkspaceId,
  today,
  units,
}: {
  userName: string;
  level: number;
  levelProgress: number;
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  today: Day;
  units: "kg" | "lb";
}) {
  const pathname = usePathname();
  const palette = useCommandPalette();
  const collapsed = useSyncExternalStore(subscribeRail, readCollapsed, () => false);

  return (
    <aside
      aria-label="Sidebar navigation"
      className={cn(
        "hidden md:flex md:sticky md:top-0 md:h-dvh md:shrink-0 md:flex-col md:p-3 transition-[width] duration-250 ease-out-expo",
        collapsed ? "md:w-[92px]" : "md:w-[264px]",
      )}
    >
      <div className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface p-3 shadow-[4px_4px_0_0_var(--shadow-color)]">
        {/* Brand + collapse toggle */}
        <div className={cn("flex items-center gap-2 px-1 pt-0.5", collapsed ? "flex-col" : "justify-between")}>
          <Link href="/" className="group flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border-2 border-border bg-tint text-base font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)] transition-transform group-hover:-translate-y-0.5">
              t
            </span>
            {!collapsed && (
              <span className="whitespace-nowrap">
                track<span className="text-tint">.</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border-2 border-transparent text-muted transition-colors hover:border-border hover:bg-subtle hover:text-foreground"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>

        {/* Space switcher */}
        {!collapsed && workspaces.length > 0 && (
          <div className="mt-3 px-1">
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              className="h-9 w-full justify-between rounded-xl border-2 border-border bg-subtle px-3 font-semibold"
            />
          </div>
        )}

        {/* Quick-Add + Command Search */}
        <div className={cn("mt-3 flex gap-2 px-1", collapsed ? "flex-col items-center" : "items-center")}>
          <QuickAdd today={today} units={units} className={cn("h-9 rounded-xl", collapsed ? "w-10" : "w-9 shrink-0")} />
          <button
            type="button"
            onClick={palette.open}
            aria-label="Search (⌘K)"
            title="Search (⌘K)"
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-xl border-2 border-border bg-subtle text-xs font-semibold text-foreground shadow-[2px_2px_0_0_var(--shadow-color)] transition-transform hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_0_var(--shadow-color)]",
              collapsed ? "w-10 justify-center px-0" : "flex-1 px-3",
            )}
          >
            <Search className="size-3.5 shrink-0" />
            {!collapsed && (
              <>
                <span className="truncate">Search</span>
                <kbd className="ml-auto rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px]">⌘K</kbd>
              </>
            )}
          </button>
        </div>

        {/* Nav sections */}
        <nav className="mt-4 flex-1 space-y-4 overflow-y-auto px-1 pb-2" data-lenis-prevent>
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {!collapsed && (
                <p className="mb-1.5 px-2 text-[10.5px] font-extrabold tracking-widest text-muted uppercase">
                  {section.title}
                </p>
              )}
              <ul className="space-y-1">
                {section.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        data-section={sectionOf(item.href)}
                        title={collapsed ? item.label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13.5px] font-bold transition-colors",
                          collapsed && "justify-center px-0",
                          active ? "text-on-tint" : "text-foreground/80 hover:text-foreground",
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="rail-active"
                            aria-hidden
                            className="absolute inset-0 rounded-xl border-2 border-border bg-tint shadow-[2px_2px_0_0_var(--shadow-color)]"
                            transition={{ type: "spring", stiffness: 520, damping: 36 }}
                          />
                        )}
                        <span
                          className={cn(
                            "relative flex size-7 shrink-0 items-center justify-center rounded-lg border-2 transition-transform duration-150 group-hover:-translate-y-0.5",
                            active ? "border-border bg-surface text-foreground" : "border-border/30 bg-subtle text-foreground",
                          )}
                        >
                          <item.icon className="size-4" strokeWidth={2.2} />
                        </span>
                        {!collapsed && <span className="relative truncate">{item.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom footer */}
        <div className={cn("mt-2 border-t-2 border-border pt-3", collapsed ? "flex flex-col items-center gap-2" : "flex items-center gap-2 px-1")}>
          <Link
            href="/progress"
            title={`${userName} · Level ${level}`}
            className={cn("group flex min-w-0 items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-subtle", !collapsed && "flex-1")}
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-tint text-xs font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]">
              {userName.charAt(0).toUpperCase()}
            </span>
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold">{userName}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[10.5px] font-semibold text-muted">
                  LVL {level}
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full border border-border bg-subtle">
                    <span className="block h-full bg-tint" style={{ width: `${Math.max(8, levelProgress * 100)}%` }} />
                  </span>
                </span>
              </span>
            )}
          </Link>
          <ThemeToggle className="size-8 shrink-0 rounded-lg border-2 border-border bg-subtle shadow-none" />
          {!collapsed && (
            <form action={logout}>
              <button
                type="submit"
                aria-label="Log out"
                title="Log out"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-surface text-foreground transition-colors hover:bg-subtle"
              >
                <LogOut className="size-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>
    </aside>
  );
}
