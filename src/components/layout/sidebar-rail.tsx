"use client";

import { GripVertical, LogOut, Menu, Minus, PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ROUTE_TO_WIDGET } from "@/lib/dashboard/widgets";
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

type RailMode = "expanded" | "icons" | "hidden";
const RAIL_KEY = "track:rail-mode";
const RAIL_POS_KEY = "track:rail-pos";
const RAIL_EVENT = "track:rail-mode-change";
const RAIL_POS_EVENT = "track:rail-pos-change";
const DEFAULT_POS = { x: 12, y: 12 };
let cachedPosRaw: string | null = null;
let cachedPos: { x: number; y: number } = DEFAULT_POS;

function readMode(): RailMode {
  try {
    const v = localStorage.getItem(RAIL_KEY);
    return v === "icons" || v === "hidden" ? v : "expanded";
  } catch {
    return "expanded";
  }
}

function readPos(): { x: number; y: number } {
  try {
    const raw = localStorage.getItem(RAIL_POS_KEY);
    if (raw === cachedPosRaw) return cachedPos;
    cachedPosRaw = raw;
    if (raw) {
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof parsed.x === "number" && typeof parsed.y === "number") {
        cachedPos = { x: Math.max(8, parsed.x), y: Math.max(8, parsed.y) };
        return cachedPos;
      }
    }
  } catch {}
  return DEFAULT_POS;
}

function subscribeRail(cb: () => void) {
  window.addEventListener(RAIL_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(RAIL_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function subscribePos(cb: () => void) {
  window.addEventListener(RAIL_POS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(RAIL_POS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function savePos(pos: { x: number; y: number }) {
  try {
    localStorage.setItem(RAIL_POS_KEY, JSON.stringify(pos));
  } catch {}
  window.dispatchEvent(new Event(RAIL_POS_EVENT));
}

function setMode(next: RailMode) {
  try {
    localStorage.setItem(RAIL_KEY, next);
  } catch {}
  window.dispatchEvent(new Event(RAIL_EVENT));
}

const RAIL_WIDTH_PX: Record<RailMode, string> = {
  expanded: "260px",
  icons: "92px",
  hidden: "0px",
};

/**
 * Floating Neo-Brutalist Sidebar directly on the canvas (md+).
 * Supports 3 states: expanded -> icon rail -> minimized pill, and can be dragged around the canvas.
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
  const mode = useSyncExternalStore<RailMode>(subscribeRail, readMode, (): RailMode => "expanded");
  const collapsed = mode === "icons";

  const savedPos = useSyncExternalStore(subscribePos, readPos, () => DEFAULT_POS);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const pos = dragPos ?? savedPos;
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const asideRef = useRef<HTMLElement>(null);

  // Sync CSS variable --rail-w so non-canvas sub-pages pad cleanly away from the floating sidebar.
  useEffect(() => {
    document.documentElement.style.setProperty("--rail-w", RAIL_WIDTH_PX[mode]);
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key?.toLowerCase() === "b" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setMode(mode === "expanded" ? "icons" : mode === "icons" ? "hidden" : "expanded");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);

  const onDragStart = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
  };

  const onDragMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nx = Math.max(8, Math.min(window.innerWidth - 100, dragRef.current.origX + dx));
    const ny = Math.max(8, Math.min(window.innerHeight - 100, dragRef.current.origY + dy));
    setDragPos({ x: nx, y: ny });
  };

  const onDragEnd = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (dragPos) {
      savePos(dragPos);
      setDragPos(null);
    }
  };

  if (mode === "hidden") {
    return (
      <div
        style={{ left: pos.x, top: pos.y }}
        className="fixed z-30 hidden items-center gap-1.5 md:flex"
      >
        <button
          type="button"
          onClick={() => setMode("expanded")}
          aria-label="Open sidebar (⌘B)"
          title="Open sidebar (⌘B)"
          className="inline-flex h-10 items-center gap-2 rounded-xl border-2 border-border bg-surface px-3 text-xs font-black shadow-[3px_3px_0_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none"
        >
          <Menu className="size-4" />
          <span>track.</span>
        </button>
        <QuickAdd today={today} units={units} className="size-10 rounded-xl" />
      </div>
    );
  }

  return (
    <aside
      ref={asideRef}
      aria-label="Sidebar navigation"
      style={{ left: pos.x, top: pos.y }}
      className={cn(
        "fixed z-30 hidden max-h-[calc(100dvh-1.5rem)] flex-col md:flex transition-[width] duration-250 ease-out-expo",
        collapsed ? "w-[74px]" : "w-[238px]",
      )}
    >
      <div className="flex max-h-full flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface p-2.5 shadow-[4px_4px_0_0_var(--shadow-color)]">
        {/* Draggable Sidebar Header + Collapse / Minimize controls */}
        <div
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          title="Drag sidebar anywhere on canvas"
          className={cn(
            "flex touch-none cursor-grab items-center gap-1.5 px-1 pt-0.5 active:cursor-grabbing",
            collapsed ? "flex-col" : "justify-between",
          )}
        >
          <Link href="/" className="group flex items-center gap-2 text-base font-extrabold tracking-tight">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border-2 border-border bg-tint text-sm font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]">
              t
            </span>
            {!collapsed && (
              <span className="whitespace-nowrap">
                track<span className="text-tint">.</span>
              </span>
            )}
          </Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode(collapsed ? "expanded" : "icons")}
              aria-label={collapsed ? "Expand sidebar" : "Collapse to icons"}
              title={collapsed ? "Expand sidebar" : "Collapse to icons"}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-subtle text-foreground transition-transform hover:translate-y-0.5"
            >
              {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setMode("hidden")}
              aria-label="Hide sidebar (⌘B)"
              title="Hide sidebar (⌘B)"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-surface text-foreground transition-transform hover:translate-y-0.5"
            >
              <Minus className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Space switcher */}
        {!collapsed && workspaces.length > 0 && (
          <div className="mt-2 px-0.5">
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              className="h-8 w-full justify-between rounded-xl border-2 border-border bg-subtle px-2.5 font-semibold"
            />
          </div>
        )}

        {/* Quick-Add + Command Search */}
        <div className={cn("mt-2 flex gap-1.5 px-0.5", collapsed ? "flex-col items-center" : "items-center")}>
          <QuickAdd today={today} units={units} className={cn("h-8 rounded-xl", collapsed ? "w-9" : "w-8 shrink-0")} />
          <button
            type="button"
            onClick={palette.open}
            aria-label="Search (⌘K)"
            title="Search (⌘K)"
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-xl border-2 border-border bg-subtle text-xs font-semibold text-foreground shadow-[2px_2px_0_0_var(--shadow-color)] transition-transform hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none",
              collapsed ? "w-9 justify-center px-0" : "flex-1 px-2.5",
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

        {/* Compact nav sections (draggable onto Dashboard canvas) */}
        <nav className="mt-2.5 flex-1 space-y-2 overflow-y-auto px-0.5 pb-1" data-lenis-prevent>
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {!collapsed && (
                <p className="mb-0.5 px-2 text-[9.5px] font-extrabold tracking-widest text-muted uppercase">
                  {section.title}
                </p>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  const widgetKind = ROUTE_TO_WIDGET[item.href];
                  return (
                    <li key={item.href} className="flex items-center gap-1">
                      <Link
                        href={item.href}
                        data-section={sectionOf(item.href)}
                        title={collapsed ? `${item.label} (drag to canvas)` : widgetKind ? "Drag onto canvas or tap + to pin" : item.label}
                        aria-current={active ? "page" : undefined}
                        draggable={!!widgetKind}
                        onDragStart={(e) => {
                          if (!widgetKind) return;
                          e.dataTransfer.setData("application/x-track-widget", widgetKind);
                          e.dataTransfer.setData("text/plain", widgetKind);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        className={cn(
                          "group relative flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-[12.5px] font-bold transition-colors",
                          collapsed && "justify-center px-0",
                          active ? "text-on-tint" : "text-foreground/85 hover:text-foreground",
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
                            "relative flex size-6 shrink-0 items-center justify-center rounded-lg border-2",
                            active ? "border-border bg-surface text-foreground" : "border-border/30 bg-subtle text-foreground",
                          )}
                        >
                          <item.icon className="size-3.5" strokeWidth={2.2} />
                        </span>
                        {!collapsed && (
                          <>
                            <span className="relative truncate">{item.label}</span>
                            {widgetKind && pathname !== "/" && (
                              <GripVertical className="relative ml-auto size-3 shrink-0 opacity-45" />
                            )}
                          </>
                        )}
                      </Link>
                      {!collapsed && widgetKind && pathname === "/" && (
                        <button
                          type="button"
                          aria-label={`Pin ${item.label} to canvas`}
                          title={`Pin ${item.label} to canvas`}
                          onClick={() => window.dispatchEvent(new CustomEvent("track:pin-widget", { detail: { kind: widgetKind } }))}
                          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border-2 border-border/40 bg-subtle text-foreground active:translate-y-0.5"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom footer */}
        <div className={cn("mt-1 border-t-2 border-border pt-2", collapsed ? "flex flex-col items-center gap-1.5" : "flex items-center gap-1.5 px-0.5")}>
          <Link
            href="/progress"
            title={`${userName} · Level ${level}`}
            className={cn("group flex min-w-0 items-center gap-2 rounded-xl p-1 transition-colors hover:bg-subtle", !collapsed && "flex-1")}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-tint text-xs font-black text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]">
              {userName.charAt(0).toUpperCase()}
            </span>
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold">{userName}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-muted">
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
