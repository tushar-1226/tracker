"use client";

import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Dumbbell,
  Flame,
  Flag,
  GraduationCap,
  GripVertical,
  LayoutGrid,
  ListChecks,
  Lock,
  Maximize2,
  Minus,
  MoonStar,
  NotebookPen,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  StickyNote,
  Trophy,
  Unlock,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Ring } from "@/components/charts/ring";
import { HabitControl } from "@/components/habits/habit-control";
import { HabitIcon } from "@/components/habits/icons";
import { useHabitLogs } from "@/components/habits/use-habit-logs";
import { TodaySkyCard } from "@/components/horoscope/today-sky-card";
import { Greeting } from "@/components/module/greeting";
import { XpBar } from "@/components/module/xp-bar";
import { NumberTicker } from "@/components/motion/number-ticker";
import { LifeBreakdown } from "@/components/progress/life-breakdown";
import { RecentAchievements } from "@/components/progress/recent-achievements";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { WeekCompare } from "@/components/progress/week-compare";
import { Button } from "@/components/ui/button";
import { CardLabel } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import type { DashboardWidgetConfig, WidgetKind } from "@/db/schema/users";
import { DEFAULT_DASHBOARD_WIDGETS, WIDGET_CATALOG, defaultSizeForSpan } from "@/lib/dashboard/widgets";
import type { Day } from "@/lib/dates";
import { computeStats, dayCompletion, isDone } from "@/lib/habits/stats";
import { type HabitView, logMap, targetLabel, unitLabel } from "@/lib/habits/view";
import { formatMoney } from "@/lib/money/math";
import { enqueue, isOffline } from "@/lib/offline/outbox";
import type { LifeParts } from "@/lib/progress/life-score";
import { cn } from "@/lib/utils";
import { logReading } from "@/server/actions/books";
import { logBodyMetric, startWorkout } from "@/server/actions/gym";
import { saveEntry } from "@/server/actions/journal";
import { addTil } from "@/server/actions/learning";
import { createNote } from "@/server/actions/notes";
import { saveDashboardLayout } from "@/server/actions/settings";
import type { HoroscopeView } from "@/server/horoscope";
import type { PeriodSummary } from "@/server/summary";

export type DashboardCanvasData = {
  userName: string;
  today: Day;
  weekStartsOn: 0 | 1;
  currency: string;
  units: "kg" | "lb";
  xp: number;
  level: { level: number; current: number; needed: number; progress: number };
  unlocked: { key: string; tier: number }[];
  lifeScore: number;
  lifeParts: LifeParts;
  habits: HabitView[];
  spentToday: number;
  monthlyBudgetLimit: number;
  netWorth: number;
  workoutsThisWeek: number;
  workoutTarget: number;
  trainedToday: boolean;
  latestWeight: number | null;
  studyToday: number;
  learningTarget: number;
  pagesToday: number;
  readingNow: { id: string; title: string; totalPages: number | null; pagesRead: number } | null;
  todayJournal: { mood: number | null; energy: number | null; sleepHours: number | null; gratitude: string | null; content: string | null } | null;
  goals: { id: string; title: string; progress: number; current: number | null; target: number }[];
  horoscope: HoroscopeView | null;
  thisWeek: PeriodSummary;
  lastWeek: PeriodSummary;
  initialWidgets?: DashboardWidgetConfig[];
};

const WIDGET_ICON: Record<WidgetKind, LucideIcon> = {
  level: LayoutGrid,
  life_score: Sparkles,
  habits: ListChecks,
  streak: Flame,
  money: Wallet,
  budget: PiggyBank,
  gym: Dumbbell,
  learning: GraduationCap,
  books: BookOpen,
  journal: NotebookPen,
  notes: StickyNote,
  goals: Flag,
  progress: Trophy,
  horoscope: MoonStar,
  week_compare: LayoutGrid,
};

const SPAN_CLASS: Record<2 | 3 | 4 | 6, string> = {
  2: "col-span-2 sm:col-span-1",
  3: "col-span-2 sm:col-span-1",
  4: "col-span-2",
  6: "col-span-2",
};

const MOOD_EMOJIS = ["", "Awful", "Low", "Okay", "Good", "Great"];
const GRID = 16;
const snap = (v: number) => Math.round(v / GRID) * GRID;

/** Ensures every widget has freeform coordinates even if loaded from an older layout without x/y/w/h. */
function hydrateWidgets(raw: DashboardWidgetConfig[]): DashboardWidgetConfig[] {
  let cursorX = 272;
  let cursorY = 76;
  let rowH = 0;
  return raw.map((item, idx) => {
    const def = defaultSizeForSpan(item.span);
    const w = item.w ?? def.w;
    const h = item.h ?? def.h;
    if (typeof item.x === "number" && typeof item.y === "number") {
      return { ...item, w, h, z: item.z ?? idx + 1 };
    }
    if (cursorX + w > 1260) {
      cursorX = 272;
      cursorY += rowH + 20;
      rowH = 0;
    }
    const placed = { ...item, x: cursorX, y: cursorY, w, h, z: item.z ?? idx + 1 };
    cursorX += w + 20;
    rowH = Math.max(rowH, h);
    return placed;
  });
}

const LOCK_KEY = "track:canvas-locked";
const LOCK_EVENT = "track:canvas-locked-change";
const readLocked = () => {
  try {
    return localStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
};
const subscribeLocked = (cb: () => void) => {
  window.addEventListener(LOCK_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(LOCK_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
const setCanvasLocked = (locked: boolean) => {
  try {
    localStorage.setItem(LOCK_KEY, locked ? "1" : "0");
  } catch {}
  window.dispatchEvent(new Event(LOCK_EVENT));
};

export function DashboardCanvas({ data }: { data: DashboardCanvasData }) {
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() =>
    hydrateWidgets(data.initialWidgets?.length ? data.initialWidgets : DEFAULT_DASHBOARD_WIDGETS),
  );
  const [dropActive, setDropActive] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [expandedWidget, setExpandedWidget] = useState<DashboardWidgetConfig | null>(null);
  const [editingWidget, setEditingWidget] = useState<DashboardWidgetConfig | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [zoom, setZoom] = useState<0.75 | 1 | 1.25>(1);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const locked = useSyncExternalStore(subscribeLocked, readLocked, () => false);

  const canvasRef = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragOp = useRef<{
    mode: "move" | "resize";
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const { habits, setValue: setHabitValue } = useHabitLogs(data.habits);
  const money = (m: number) => formatMoney(m, data.currency);
  const currencyPrefix = formatMoney(0, data.currency).replace(/[\d.,\s]/g, "");

  const habitItems = habits.map((h) => ({ habit: h, logs: logMap(h) }));
  const habitTally = dayCompletion(habitItems, data.today);
  const bestStreak = habitItems
    .map((i) => ({ name: i.habit.name, ...computeStats(i.habit, i.logs, data.today, data.weekStartsOn) }))
    .sort((a, b) => b.current - a.current)[0];

  const maxZ = useMemo(() => Math.max(1, ...widgets.map((w) => w.z ?? 1)), [widgets]);

  const canvasBounds = useMemo(() => {
    let maxRight = 1280;
    let maxBottom = 900;
    for (const w of widgets) {
      const right = (w.x ?? 272) + (w.w ?? 320) + 48;
      const bottom = (w.y ?? 76) + (w.minimized ? 56 : (w.h ?? 220)) + 96;
      if (right > maxRight) maxRight = right;
      if (bottom > maxBottom) maxBottom = bottom;
    }
    return { w: maxRight, h: maxBottom };
  }, [widgets]);

  const persist = useCallback((next: DashboardWidgetConfig[]) => {
    setWidgets(next);
    setSaveState("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await saveDashboardLayout(next);
        setSaveState("saved");
        setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1500);
      } catch {
        setSaveState("idle");
      }
    }, 350);
  }, []);

  const addWidget = useCallback(
    (kind: WidgetKind, at?: { x: number; y: number }) => {
      const meta = WIDGET_CATALOG[kind];
      const size = defaultSizeForSpan(meta.defaultSpan);
      setWidgets((prev) => {
        const currentMaxZ = Math.max(1, ...prev.map((w) => w.z ?? 1));
        const x = at ? Math.max(16, snap(at.x)) : 288 + ((prev.length * 32) % 240);
        const y = at ? Math.max(64, snap(at.y)) : 96 + ((prev.length * 32) % 240);
        const item: DashboardWidgetConfig = {
          id: `w-${kind}-${crypto.randomUUID().slice(0, 8)}`,
          kind,
          span: meta.defaultSpan,
          x,
          y,
          w: size.w,
          h: size.h,
          z: currentMaxZ + 1,
        };
        const next = [...prev, item];
        setSaveState("saving");
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(async () => {
          try {
            await saveDashboardLayout(next);
            setSaveState("saved");
            setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1500);
          } catch {
            setSaveState("idle");
          }
        }, 350);
        return next;
      });
    },
    [],
  );

  // Listen to 1-tap pin events from SidebarRail on touch devices
  useEffect(() => {
    const onPin = (e: Event) => {
      const kind = (e as CustomEvent<{ kind?: WidgetKind }>).detail?.kind;
      if (kind && kind in WIDGET_CATALOG) addWidget(kind);
    };
    window.addEventListener("track:pin-widget", onPin);
    return () => window.removeEventListener("track:pin-widget", onPin);
  }, [addWidget]);

  const updateWidget = (id: string, patch: Partial<DashboardWidgetConfig>) => {
    persist(widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const removeWidget = (id: string) => {
    persist(widgets.filter((w) => w.id !== id));
    if (expandedWidget?.id === id) setExpandedWidget(null);
    if (editingWidget?.id === id) setEditingWidget(null);
  };

  const moveBy = (id: string, dir: -1 | 1) => {
    const idx = widgets.findIndex((w) => w.id === id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= widgets.length) return;
    const next = [...widgets];
    [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
    persist(next);
  };

  const tidyLayout = () => {
    const startX = 272;
    const maxW = Math.max(960, (canvasRef.current?.clientWidth ?? 1360) - 32);
    let cx = startX;
    let cy = 76;
    let rowH = 0;
    const next = widgets.map((item, idx) => {
      const def = defaultSizeForSpan(item.span);
      const w = item.w ?? def.w;
      const h = item.minimized ? 52 : (item.h ?? def.h);
      if (cx + w > maxW && cx > startX) {
        cx = startX;
        cy += rowH + 16;
        rowH = 0;
      }
      const placed = { ...item, x: snap(cx), y: snap(cy), w, z: idx + 1 };
      cx += w + 16;
      rowH = Math.max(rowH, h);
      return placed;
    });
    persist(next);
  };

  // ---------- Freeform Pointer Move & Resize ----------
  const bringToFront = (id: string) => {
    const target = widgets.find((w) => w.id === id);
    if (!target || (target.z ?? 0) === maxZ) return;
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, z: maxZ + 1 } : w)));
  };

  const startMove = (e: React.PointerEvent, w: DashboardWidgetConfig) => {
    if (locked || (e.target as HTMLElement).closest("button, a, input")) return;
    if (window.innerWidth < 768) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDragId(w.id);
    bringToFront(w.id);
    dragOp.current = {
      mode: "move",
      id: w.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: w.x ?? 272,
      origY: w.y ?? 76,
      origW: w.w ?? 320,
      origH: w.h ?? 220,
    };
  };

  const startResize = (e: React.PointerEvent, w: DashboardWidgetConfig) => {
    if (locked || window.innerWidth < 768) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDragId(w.id);
    bringToFront(w.id);
    dragOp.current = {
      mode: "resize",
      id: w.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: w.x ?? 272,
      origY: w.y ?? 76,
      origW: w.w ?? 320,
      origH: w.h ?? 220,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const op = dragOp.current;
    if (!op) return;
    const dx = (e.clientX - op.startX) / zoom;
    const dy = (e.clientY - op.startY) / zoom;
    setWidgets((prev) =>
      prev.map((w) => {
        if (w.id !== op.id) return w;
        if (op.mode === "move") {
          return { ...w, x: Math.max(8, op.origX + dx), y: Math.max(12, op.origY + dy) };
        }
        return { ...w, w: Math.max(240, Math.min(1200, op.origW + dx)), h: Math.max(120, Math.min(900, op.origH + dy)) };
      }),
    );
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const op = dragOp.current;
    if (!op) return;
    dragOp.current = null;
    setActiveDragId(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const next = widgets.map((w) => {
      if (w.id !== op.id) return w;
      if (op.mode === "move") {
        return { ...w, x: Math.max(8, snap(w.x ?? 272)), y: Math.max(12, snap(w.y ?? 76)) };
      }
      return { ...w, w: Math.max(240, snap(w.w ?? 320)), h: Math.max(120, snap(w.h ?? 220)) };
    });
    persist(next);
  };

  // ---------- Sidebar Drag-to-Canvas Drop ----------
  const handleSidebarDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDropActive(false);
    const kind = e.dataTransfer.getData("application/x-track-widget") as WidgetKind;
    if (!kind || !(kind in WIDGET_CATALOG)) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    const size = defaultSizeForSpan(WIDGET_CATALOG[kind].defaultSpan);
    if (rect) {
      addWidget(kind, {
        x: (e.clientX - rect.left) / zoom - size.w / 2,
        y: (e.clientY - rect.top) / zoom - 24,
      });
    } else {
      addWidget(kind);
    }
  };

  const summaryPillFor = (kind: WidgetKind): string => {
    switch (kind) {
      case "level":
        return `Lvl ${data.level.level} · ${data.xp} XP`;
      case "life_score":
        return `${data.lifeScore} / 100`;
      case "habits":
        return `${habitTally.done}/${habitTally.due} done`;
      case "streak":
        return `${bestStreak?.current ?? 0} ${bestStreak?.unit ?? "days"}`;
      case "money":
        return money(data.spentToday);
      case "budget":
        return data.monthlyBudgetLimit ? money(data.monthlyBudgetLimit) : "No limit";
      case "gym":
        return `${data.workoutsThisWeek}/${data.workoutTarget} wk`;
      case "learning":
        return `${data.studyToday} min`;
      case "books":
        return `${data.pagesToday} pages`;
      case "journal":
        return data.todayJournal?.mood ? MOOD_EMOJIS[data.todayJournal.mood] : "Log mood";
      case "notes":
        return "Quick note";
      case "goals":
        return `${data.goals.length} active`;
      case "progress":
        return `Level ${data.level.level}`;
      case "horoscope":
        return data.horoscope ? `${data.horoscope.reading.score}/10` : "Setup";
      case "week_compare":
        return `${money(data.thisWeek.money.spent)} spent`;
    }
  };

  return (
    <div
      ref={canvasRef}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-track-widget")) {
          e.preventDefault();
          if (!dropActive) setDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
      }}
      onDrop={handleSidebarDrop}
      style={{ "--cw": `${Math.round(canvasBounds.w * zoom)}px`, "--ch": `${Math.round(canvasBounds.h * zoom)}px` } as React.CSSProperties}
      className="relative min-h-dvh w-full px-3 pt-3 pb-28 md:min-h-[var(--ch)] md:min-w-[var(--cw)] md:px-0 md:pt-0 md:pb-12"
    >
      {/* Floating Canvas Action Bar directly on the dot-grid */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-border bg-surface px-3 py-2 shadow-[3px_3px_0_0_var(--shadow-color)] md:fixed md:top-3 md:right-4 md:z-20 md:mb-0">
        <div className="flex items-center gap-2 text-xs font-bold text-muted">
          <span className="hidden lg:inline">{locked ? "Canvas locked" : "Drag cards or tap + to pin"}</span>
          <span className="lg:hidden">{locked ? "Locked" : "Canvas"}</span>
          {saveState === "saving" && <span className="rounded-md bg-subtle px-2 py-0.5 text-foreground">Saving…</span>}
          {saveState === "saved" && <span className="rounded-md bg-tint px-2 py-0.5 text-on-tint">Saved</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant="soft" onClick={() => setCatalogOpen(true)}>
            <Plus className="size-3.5" /> Add
          </Button>
          <Button
            type="button"
            size="sm"
            variant={locked ? "primary" : "outline"}
            className="hidden md:inline-flex"
            aria-pressed={locked}
            onClick={() => setCanvasLocked(!locked)}
            title={locked ? "Unlock canvas dragging" : "Lock canvas positions"}
          >
            {locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
          </Button>
          <div className="hidden items-center rounded-lg border-2 border-border bg-subtle p-0.5 md:flex">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom === 0.75}
              onClick={() => setZoom(zoom === 1.25 ? 1 : 0.75)}
              className="inline-flex size-7 items-center justify-center rounded-md text-foreground disabled:opacity-35"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-1.5 font-mono text-[11px] font-bold"
              title="Reset zoom to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom === 1.25}
              onClick={() => setZoom(zoom === 0.75 ? 1 : 1.25)}
              className="inline-flex size-7 items-center justify-center rounded-md text-foreground disabled:opacity-35"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
          <Button type="button" size="sm" variant="outline" className="hidden md:inline-flex" onClick={tidyLayout} title="Auto-arrange widgets">
            <LayoutGrid className="size-3.5" /> Tidy
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title="Reset default layout"
            onClick={() => persist(DEFAULT_DASHBOARD_WIDGETS)}
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Subtle drop indicator while dragging an icon from the sidebar */}
      {dropActive && (
        <div className="pointer-events-none fixed inset-4 z-10 flex items-end justify-center rounded-3xl border-4 border-dashed border-tint bg-tint/5 pb-8">
          <span className="rounded-xl border-2 border-border bg-tint px-4 py-2 text-sm font-black text-on-tint shadow-[4px_4px_0_0_var(--shadow-color)]">
            Drop anywhere on canvas to place widget
          </span>
        </div>
      )}

      {/* Empty Canvas State */}
      {widgets.length === 0 ? (
        <div className="mx-auto mt-20 flex max-w-md flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-border bg-surface p-8 text-center shadow-[4px_4px_0_0_var(--shadow-color)]">
          <p className="text-lg font-black">Your canvas is empty.</p>
          <p className="text-sm text-muted">Drag any module icon from the floating sidebar onto the dot-grid, or click Add widget.</p>
          <Button type="button" onClick={() => setCatalogOpen(true)}>
            <Plus /> Add widget
          </Button>
        </div>
      ) : (
        <div
          style={{ "--cz": zoom } as React.CSSProperties}
          className="grid grid-cols-2 gap-3.5 md:block md:origin-top-left md:[transform:scale(var(--cz))]"
        >
          {widgets.map((w) => {
            const meta = WIDGET_CATALOG[w.kind];
            const Icon = WIDGET_ICON[w.kind];
            const title = w.title || meta.defaultTitle;
            const def = defaultSizeForSpan(w.span);
            return (
              <div
                key={w.id}
                onPointerDown={() => bringToFront(w.id)}
                style={
                  {
                    "--wx": `${w.x ?? 272}px`,
                    "--wy": `${w.y ?? 76}px`,
                    "--ww": `${w.w ?? def.w}px`,
                    "--wh": w.minimized ? "auto" : `${w.h ?? def.h}px`,
                    "--wz": w.z ?? 1,
                  } as React.CSSProperties
                }
                className={cn(
                  `tint-${meta.tint}`,
                  SPAN_CLASS[w.span],
                  "relative flex flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface shadow-[4px_4px_0_0_var(--shadow-color)]",
                  "md:absolute md:left-[var(--wx)] md:top-[var(--wy)] md:z-[var(--wz)] md:w-[var(--ww)] md:min-h-0 md:h-[var(--wh)]",
                  activeDragId === w.id && "transition-none will-change-[left,top,width,height]",
                )}
              >
                {/* Draggable Window Titlebar (touch-none on md+ when unlocked for tablet finger drag) */}
                <div
                  onPointerDown={(e) => startMove(e, w)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  className={cn(
                    "flex shrink-0 items-center justify-between gap-2 border-b-2 border-border bg-tint-soft px-2.5 py-2",
                    !locked && "md:touch-none md:cursor-grab md:active:cursor-grabbing",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {!locked && <GripVertical className="hidden size-3.5 shrink-0 text-muted md:block" />}
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-border bg-tint text-on-tint">
                      <Icon className="size-3.5" strokeWidth={2.3} />
                    </span>
                    <span className="truncate text-xs font-black tracking-wide uppercase select-none">{title}</span>
                    {w.minimized && (
                      <span className="ml-1 truncate rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10.5px] font-bold">
                        {summaryPillFor(w.kind)}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${title}`}
                      title="Edit title or size"
                      onClick={() => setEditingWidget(w)}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border/35 bg-surface/80 text-foreground active:translate-y-0.5"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={w.minimized ? `Restore ${title}` : `Minimize ${title}`}
                      title={w.minimized ? "Restore" : "Minimize"}
                      onClick={() => updateWidget(w.id, { minimized: !w.minimized })}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border/35 bg-surface/80 text-foreground active:translate-y-0.5"
                    >
                      {w.minimized ? <ChevronDown className="size-3.5" /> : <Minus className="size-3.5" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Expand ${title}`}
                      title="Expand into interactive box"
                      onClick={() => setExpandedWidget(w)}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border/35 bg-surface/80 text-foreground active:translate-y-0.5"
                    >
                      <Maximize2 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${title}`}
                      title="Remove widget"
                      onClick={() => removeWidget(w.id)}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border/35 bg-surface/80 text-foreground active:bg-foreground active:text-background"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>

                {/* Widget Content */}
                {!w.minimized && (
                  <div className="min-h-0 flex-1 overflow-y-auto p-4" data-lenis-prevent>
                    <WidgetBody
                      kind={w.kind}
                      data={data}
                      habits={habits}
                      habitTally={habitTally}
                      bestStreak={bestStreak}
                      money={money}
                      currencyPrefix={currencyPrefix}
                      setHabitValue={setHabitValue}
                      onExpand={() => setExpandedWidget(w)}
                    />
                  </div>
                )}

                {/* Bottom-Right Resize Grip (Tablet/Desktop when unlocked, 36px touch target) */}
                {!w.minimized && !locked && (
                  <div
                    onPointerDown={(e) => startResize(e, w)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    title="Drag to resize"
                    className="hidden md:block md:touch-none md:absolute md:right-0 md:bottom-0 md:size-9 md:cursor-nwse-resize"
                  >
                    <span aria-hidden className="absolute right-1.5 bottom-1.5 size-3 border-r-2 border-b-2 border-border/75" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* + Add Widget Catalog Modal */}
      <Dialog open={catalogOpen} onOpenChange={setCatalogOpen}>
        <DialogContent title="Add widget" description="Pick any module or card to drop onto your canvas.">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(Object.values(WIDGET_CATALOG) as (typeof WIDGET_CATALOG)[WidgetKind][]).map((item) => {
              const Icon = WIDGET_ICON[item.kind];
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    addWidget(item.kind);
                    setCatalogOpen(false);
                  }}
                  className={cn(
                    `tint-${item.tint}`,
                    "flex items-start gap-3 rounded-xl border-2 border-border bg-surface p-3.5 text-left shadow-[3px_3px_0_0_var(--shadow-color)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none",
                  )}
                >
                  <span className="icon-chip size-9">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold">{item.defaultTitle}</span>
                    <span className="mt-0.5 block text-xs text-muted">{item.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Widget Modal */}
      <Dialog open={editingWidget !== null} onOpenChange={(o) => !o && setEditingWidget(null)}>
        {editingWidget && (
          <EditWidgetModal
            widget={editingWidget}
            index={widgets.findIndex((x) => x.id === editingWidget.id)}
            total={widgets.length}
            onSave={(patch) => {
              updateWidget(editingWidget.id, patch);
              setEditingWidget(null);
            }}
            onMove={(dir) => moveBy(editingWidget.id, dir)}
            onDelete={() => removeWidget(editingWidget.id)}
          />
        )}
      </Dialog>

      {/* Expanded Interactive Box Modal */}
      <Dialog open={expandedWidget !== null} onOpenChange={(o) => !o && setExpandedWidget(null)}>
        {expandedWidget && (
          <ExpandedWidgetModal
            widget={expandedWidget}
            data={data}
            habits={habits}
            habitTally={habitTally}
            bestStreak={bestStreak}
            money={money}
            setHabitValue={setHabitValue}
            onClose={() => setExpandedWidget(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function WidgetBody({
  kind,
  data,
  habits,
  habitTally,
  bestStreak,
  money,
  currencyPrefix,
  setHabitValue,
  onExpand,
}: {
  kind: WidgetKind;
  data: DashboardCanvasData;
  habits: HabitView[];
  habitTally: { done: number; due: number };
  bestStreak?: { name: string; current: number; unit: string };
  money: (m: number) => string;
  currencyPrefix: string;
  setHabitValue: (habitId: string, date: Day, value: number) => void;
  onExpand: () => void;
}) {
  switch (kind) {
    case "level":
      return (
        <div className="flex h-full flex-col justify-between gap-4">
          <Greeting name={data.userName} />
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <p className="tabular text-5xl leading-none font-black">
                <NumberTicker value={data.level.level} />
              </p>
              <div className="text-right">
                <CardLabel>Total XP</CardLabel>
                <NumberTicker value={data.xp} className="tabular mt-0.5 block text-2xl font-black" />
                <RecentAchievements items={data.unlocked} />
              </div>
            </div>
            <XpBar value={data.level.progress} />
            <div className="flex justify-between text-xs font-bold text-muted">
              <span className="tabular">
                {data.level.current} / {data.level.needed} XP
              </span>
              <span>Level {data.level.level + 1}</span>
            </div>
          </div>
        </div>
      );

    case "life_score":
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <Ring value={data.lifeScore / 100} size={136}>
            <NumberTicker value={data.lifeScore} className="tabular text-4xl font-black" />
            <span className="text-xs font-bold text-muted">/ 100</span>
          </Ring>
          <LifeBreakdown parts={data.lifeParts} />
        </div>
      );

    case "habits":
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted">
              {habitTally.done}/{habitTally.due} done today
            </span>
            <Link href="/habits" className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
              Open <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          {habits.length === 0 ? (
            <Link href="/habits?new=1" className="flex h-20 items-center justify-center rounded-xl border-2 border-dashed border-border text-sm font-bold">
              + Add your first habit
            </Link>
          ) : (
            <ul className="space-y-1">
              {habits.map((habit) => {
                const done = isDone(habit, habit.logs[data.today]);
                const target = targetLabel(habit);
                return (
                  <li key={habit.id} className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-subtle/60">
                    <span className={cn("icon-chip size-7 rounded-lg", done && "opacity-60")}>
                      <HabitIcon name={habit.icon} className="size-3.5" />
                    </span>
                    <Link href={`/habits/${habit.id}`} className="min-w-0 flex-1">
                      <p className={cn("truncate text-sm font-bold", done && habit.type !== "quit" && "text-muted line-through")}>{habit.name}</p>
                      {target && <p className="text-[11px] text-muted">{target}</p>}
                    </Link>
                    <HabitControl habit={habit} value={habit.logs[data.today]} onChange={(v) => setHabitValue(habit.id, data.today, v)} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );

    case "streak":
      return (
        <KpiBody
          value={bestStreak?.current ?? 0}
          unit={bestStreak?.unit ?? "days"}
          hint={bestStreak ? bestStreak.name : "Start a habit"}
          href={bestStreak ? "/habits" : "/habits?new=1"}
        />
      );

    case "money":
      return (
        <KpiBody
          value={data.spentToday / 100}
          prefix={currencyPrefix}
          hint={`Net worth ${money(data.netWorth)}`}
          href="/money"
          actionLabel="Log expense"
          onAction={onExpand}
        />
      );

    case "budget":
      return (
        <KpiBody
          value={data.monthlyBudgetLimit / 100}
          prefix={currencyPrefix}
          hint={data.monthlyBudgetLimit ? "Monthly category budget" : "Set a monthly budget"}
          href="/budget"
        />
      );

    case "gym":
      return (
        <KpiBody
          value={data.workoutsThisWeek}
          unit="this week"
          hint={data.latestWeight !== null ? `Latest ${data.latestWeight} ${data.units}` : data.trainedToday ? "Trained today" : "Log a workout"}
          progress={data.workoutsThisWeek / data.workoutTarget}
          href="/gym"
          actionLabel="Quick log"
          onAction={onExpand}
        />
      );

    case "learning":
      return (
        <KpiBody
          value={data.studyToday}
          unit="min"
          hint={data.studyToday ? "Studied today" : "Start a session or add TIL"}
          progress={data.studyToday / data.learningTarget}
          href="/learning"
          actionLabel="Add TIL"
          onAction={onExpand}
        />
      );

    case "books":
      return (
        <KpiBody
          value={data.pagesToday}
          unit="pages"
          hint={data.readingNow ? data.readingNow.title : "Pick a book to read"}
          progress={data.readingNow?.totalPages ? data.readingNow.pagesRead / data.readingNow.totalPages : undefined}
          href={data.readingNow ? `/books/${data.readingNow.id}` : "/books?add=1"}
          actionLabel={data.readingNow ? "+ Pages" : undefined}
          onAction={data.readingNow ? onExpand : undefined}
        />
      );

    case "journal":
      return (
        <div className="flex h-full flex-col justify-between gap-3">
          <div>
            <p className="text-2xl font-black">
              {data.todayJournal?.mood ? MOOD_EMOJIS[data.todayJournal.mood] : "No entry yet"}
            </p>
            <p className="mt-1 truncate text-xs text-muted">
              {data.todayJournal?.gratitude || data.todayJournal?.content || "Tap Expand to rate your mood & reflect"}
            </p>
          </div>
          <Button type="button" size="sm" variant="soft" onClick={onExpand} className="w-fit">
            Quick check-in
          </Button>
        </div>
      );

    case "notes":
      return (
        <div className="flex h-full flex-col justify-between gap-3">
          <p className="text-sm font-bold text-muted">Capture ideas, study notes, and book thoughts.</p>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="soft" onClick={onExpand}>
              Quick note
            </Button>
            <Link href="/notes" className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
              Open <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      );

    case "goals":
      return (
        <div className="space-y-2.5">
          {data.goals.length === 0 ? (
            <Link href="/goals" className="flex h-20 items-center justify-center rounded-xl border-2 border-dashed border-border text-xs font-bold">
              + Create a goal
            </Link>
          ) : (
            data.goals.slice(0, 4).map((g) => (
              <div key={g.id} className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="truncate">{g.title}</span>
                  <span className="tabular">{Math.round(g.progress * 100)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full border border-border bg-subtle">
                  <div className="h-full bg-tint" style={{ width: `${Math.min(100, Math.round(g.progress * 100))}%` }} />
                </div>
              </div>
            ))
          )}
        </div>
      );

    case "progress":
      return (
        <div className="flex h-full flex-col justify-between gap-3">
          <div>
            <p className="tabular text-3xl font-black">Level {data.level.level}</p>
            <p className="mt-1 text-xs font-bold text-muted">{data.xp} XP · {data.unlocked.length} recent badges</p>
          </div>
          <Link href="/progress" className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
            Trophy case <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      );

    case "horoscope":
      return <TodaySkyCard h={data.horoscope} />;

    case "week_compare":
      return <WeekCompare now={data.thisWeek} last={data.lastWeek} money={money} />;
  }
}

function KpiBody({
  value,
  prefix,
  unit,
  hint,
  progress,
  href,
  actionLabel,
  onAction,
}: {
  value: number;
  prefix?: string;
  unit?: string;
  hint: string;
  progress?: number;
  href: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div>
        <p className="flex items-baseline gap-1.5">
          <NumberTicker value={value} prefix={prefix} className="tabular text-3xl font-black" />
          {unit && <span className="text-xs font-bold text-muted">{unitLabel(value, unit)}</span>}
        </p>
        <p className="mt-1 truncate text-xs font-medium text-muted">{hint}</p>
        {progress !== undefined && (
          <span className="mt-2.5 block h-2 overflow-hidden rounded-full border-2 border-border bg-subtle">
            <span className="block h-full bg-tint" style={{ width: `${Math.min(1, Math.max(0.05, progress)) * 100}%` }} />
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        {actionLabel && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="rounded-lg border-2 border-border bg-tint-soft px-2.5 py-1 text-[11px] font-bold hover:bg-tint hover:text-on-tint"
          >
            {actionLabel}
          </button>
        ) : (
          <span />
        )}
        <Link href={href} className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
          Open <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

function EditWidgetModal({
  widget,
  index,
  total,
  onSave,
  onMove,
  onDelete,
}: {
  widget: DashboardWidgetConfig;
  index: number;
  total: number;
  onSave: (patch: Partial<DashboardWidgetConfig>) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(widget.title ?? WIDGET_CATALOG[widget.kind].defaultTitle);
  const [span, setSpan] = useState<2 | 3 | 4 | 6>(widget.span);

  return (
    <DialogContent title="Edit widget" description="Rename or resize this widget on your canvas.">
      <div className="space-y-5">
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase">Widget title</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase">Preset size</label>
          <Segmented
            value={String(span) as "2" | "3" | "4" | "6"}
            onChange={(v) => setSpan(Number(v) as 2 | 3 | 4 | 6)}
            options={[
              { value: "2", label: "Compact" },
              { value: "3", label: "Half" },
              { value: "4", label: "Wide" },
              { value: "6", label: "Full" },
            ]}
          />
        </div>
        <div className="flex items-center justify-between gap-2 md:hidden">
          <span className="text-xs font-bold uppercase">Order ({index + 1} of {total})</span>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={index <= 0} onClick={() => onMove(-1)}>
              <ArrowLeft className="size-3.5" /> Earlier
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={index >= total - 1} onClick={() => onMove(1)}>
              Later <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onDelete}>
            Remove
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={() => {
              const size = defaultSizeForSpan(span);
              onSave({ title: title.trim() || undefined, span, w: size.w, h: size.h });
            }}
          >
            Save changes
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

function ExpandedWidgetModal({
  widget,
  data,
  habits,
  habitTally,
  bestStreak,
  money,
  setHabitValue,
  onClose,
}: {
  widget: DashboardWidgetConfig;
  data: DashboardCanvasData;
  habits: HabitView[];
  habitTally: { done: number; due: number };
  bestStreak?: { name: string; current: number; unit: string };
  money: (m: number) => string;
  setHabitValue: (habitId: string, date: Day, value: number) => void;
  onClose: () => void;
}) {
  const meta = WIDGET_CATALOG[widget.kind];
  const title = widget.title || meta.defaultTitle;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [weight, setWeight] = useState("");
  const [til, setTil] = useState("");
  const [pages, setPages] = useState("");
  const [mood, setMood] = useState<number | null>(data.todayJournal?.mood ?? null);
  const [gratitude, setGratitude] = useState(data.todayJournal?.gratitude ?? "");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  return (
    <DialogContent title={title} description={meta.description}>
      <div className="space-y-5">
        {widget.kind === "habits" || widget.kind === "streak" ? (
          <div className="space-y-3">
            <p className="text-xs font-bold text-muted">
              {habitTally.done}/{habitTally.due} done today {bestStreak ? `· Top streak: ${bestStreak.name} (${bestStreak.current} ${bestStreak.unit})` : ""}
            </p>
            <ul className="max-h-72 space-y-1.5 overflow-y-auto" data-lenis-prevent>
              {habits.map((habit) => {
                const done = isDone(habit, habit.logs[data.today]);
                return (
                  <li key={habit.id} className="flex items-center gap-3 rounded-xl border-2 border-border/20 bg-subtle/40 px-3 py-2">
                    <span className="icon-chip size-8">
                      <HabitIcon name={habit.icon} className="size-4" />
                    </span>
                    <span className={cn("min-w-0 flex-1 truncate text-sm font-bold", done && habit.type !== "quit" && "text-muted line-through")}>
                      {habit.name}
                    </span>
                    <HabitControl habit={habit} value={habit.logs[data.today]} onChange={(v) => setHabitValue(habit.id, data.today, v)} />
                  </li>
                );
              })}
            </ul>
          </div>
        ) : widget.kind === "gym" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border-2 border-border bg-subtle/60 p-3">
                <p className="text-xs font-bold text-muted">This week</p>
                <p className="tabular text-2xl font-black">{data.workoutsThisWeek} / {data.workoutTarget}</p>
              </div>
              <div className="rounded-xl border-2 border-border bg-subtle/60 p-3">
                <p className="text-xs font-bold text-muted">Latest weight</p>
                <p className="tabular text-2xl font-black">{data.latestWeight !== null ? `${data.latestWeight} ${data.units}` : "—"}</p>
              </div>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!weight.trim()) return;
                startTransition(async () => {
                  const fields = { date: data.today, weight: weight.trim() };
                  const queue = () => {
                    enqueue({ kind: "weight", fields });
                    setWeight("");
                    setStatusMsg("Saved on device!");
                  };
                  if (!navigator.onLine) return queue();
                  const fd = new FormData();
                  fd.set("date", fields.date);
                  fd.set("weight", fields.weight);
                  try {
                    await logBodyMetric(undefined, fd);
                    setWeight("");
                    setStatusMsg("Weight saved!");
                    emitTrackNotification({ title: "Weight logged", body: `${fields.weight} ${data.units}`, url: "/gym" });
                    router.refresh();
                  } catch (err) {
                    if (isOffline(err)) return queue();
                    setStatusMsg("Could not save weight.");
                  }
                });
              }}
            >
              <Scale className="mt-3 size-4 shrink-0 text-muted" />
              <Input type="number" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder={`Log today's weight (${data.units})`} />
              <Button type="submit" disabled={pending || !weight.trim()}>Save</Button>
            </form>
            <Button type="button" variant="soft" className="w-full" disabled={pending} onClick={() => startTransition(() => startWorkout())}>
              <Dumbbell className="size-4" /> Start or resume workout
            </Button>
          </div>
        ) : widget.kind === "learning" ? (
          <div className="space-y-4">
            <p className="text-sm font-bold">
              Studied <span className="tabular">{data.studyToday}</span> / {data.learningTarget} min today
            </p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!til.trim()) return;
                startTransition(async () => {
                  const text = til.trim();
                  const queue = () => {
                    enqueue({ kind: "til", text, skillId: null });
                    setTil("");
                    setStatusMsg("Saved on device!");
                  };
                  if (!navigator.onLine) return queue();
                  try {
                    await addTil(text, null);
                    setTil("");
                    setStatusMsg("TIL saved!");
                    emitTrackNotification({ title: "TIL saved", body: text, url: "/learning" });
                    router.refresh();
                  } catch (err) {
                    if (isOffline(err)) return queue();
                    setStatusMsg("Could not save TIL.");
                  }
                });
              }}
            >
              <Input value={til} onChange={(e) => setTil(e.target.value)} placeholder="What did you learn today? (TIL)" />
              <Button type="submit" disabled={pending || !til.trim()}>Add TIL</Button>
            </form>
          </div>
        ) : widget.kind === "books" ? (
          <div className="space-y-4">
            <p className="text-sm font-bold">
              {data.readingNow ? `Reading: ${data.readingNow.title} (${data.readingNow.pagesRead}/${data.readingNow.totalPages ?? "?"} pages)` : "No book currently in progress."}
            </p>
            {data.readingNow && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Number(pages);
                  if (!Number.isFinite(n) || n <= 0) return;
                  startTransition(async () => {
                    const queue = () => {
                      enqueue({ kind: "reading", bookId: data.readingNow!.id, mode: "add", value: n, date: data.today });
                      setPages("");
                      setStatusMsg("Saved on device!");
                    };
                    if (!navigator.onLine) return queue();
                    try {
                      await logReading(data.readingNow!.id, "add", n, data.today);
                      setPages("");
                      setStatusMsg(`Logged +${n} pages!`);
                      emitTrackNotification({ title: "Reading logged", body: `+${n} pages · ${data.readingNow!.title}`, url: `/books/${data.readingNow!.id}` });
                      router.refresh();
                    } catch (err) {
                      if (isOffline(err)) return queue();
                      setStatusMsg("Could not log pages.");
                    }
                  });
                }}
              >
                <Input type="number" min={1} value={pages} onChange={(e) => setPages(e.target.value)} placeholder="Pages read today" />
                <Button type="submit" disabled={pending || !pages.trim()}>Log pages</Button>
              </form>
            )}
          </div>
        ) : widget.kind === "journal" ? (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase">Mood today</p>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMood(m)}
                    className={cn(
                      "rounded-xl border-2 border-border py-2 text-xs font-bold transition-transform active:translate-y-0.5",
                      mood === m ? "bg-tint text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]" : "bg-surface hover:bg-subtle",
                    )}
                  >
                    {MOOD_EMOJIS[m]}
                  </button>
                ))}
              </div>
            </div>
            <Input value={gratitude} onChange={(e) => setGratitude(e.target.value)} placeholder="One thing you're grateful for today…" />
            <Button
              type="button"
              className="w-full"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const entry = {
                    mood,
                    energy: data.todayJournal?.energy ?? null,
                    sleepHours: data.todayJournal?.sleepHours ?? null,
                    gratitude,
                    content: data.todayJournal?.content ?? null,
                  };
                  const queue = () => {
                    enqueue({ kind: "journal", date: data.today, entry });
                    setStatusMsg("Saved on device!");
                  };
                  if (!navigator.onLine) return queue();
                  try {
                    await saveEntry(data.today, entry);
                    setStatusMsg("Journal updated!");
                    emitTrackNotification({ title: "Check-in saved", url: "/journal" });
                    router.refresh();
                  } catch (err) {
                    if (isOffline(err)) return queue();
                    setStatusMsg("Could not save journal.");
                  }
                })
              }
            >
              Save check-in
            </Button>
          </div>
        ) : widget.kind === "notes" ? (
          <div className="space-y-3">
            <Button type="button" className="w-full" disabled={pending} onClick={() => startTransition(() => createNote())}>
              <StickyNote className="size-4" /> Create new note
            </Button>
          </div>
        ) : widget.kind === "money" || widget.kind === "budget" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border-2 border-border bg-subtle/60 p-3">
                <p className="text-xs font-bold text-muted">Spent today</p>
                <p className="tabular text-xl font-black">{money(data.spentToday)}</p>
              </div>
              <div className="rounded-xl border-2 border-border bg-subtle/60 p-3">
                <p className="text-xs font-bold text-muted">Net worth</p>
                <p className="tabular text-xl font-black">{money(data.netWorth)}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="soft" onClick={() => { onClose(); router.push("/money?add=expense"); }}>
                + Expense
              </Button>
              <Button type="button" variant="outline" onClick={() => { onClose(); router.push("/money?add=income"); }}>
                + Income
              </Button>
            </div>
          </div>
        ) : (
          <WidgetBody
            kind={widget.kind}
            data={data}
            habits={habits}
            habitTally={habitTally}
            bestStreak={bestStreak}
            money={money}
            currencyPrefix=""
            setHabitValue={setHabitValue}
            onExpand={() => {}}
          />
        )}

        {statusMsg && <p className="rounded-xl border-2 border-border bg-tint-soft px-3 py-2 text-xs font-bold">{statusMsg}</p>}

        <div className="flex justify-end border-t-2 border-border/20 pt-3">
          <Button type="button" variant="outline" onClick={() => { onClose(); router.push(meta.href); }}>
            Open full {meta.defaultTitle} page <ArrowUpRight className="size-4" />
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}
