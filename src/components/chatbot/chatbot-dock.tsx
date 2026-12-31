"use client";

import { BarChart3, Bot, GripHorizontal, ListChecks, LoaderCircle, MessageSquare, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { haptic } from "@/lib/mobile";
import { cn } from "@/lib/utils";
import type { ChatbotMode, MiniTrackSnapshot } from "@/server/chatbot/engine";
import { ChatbotView } from "./chatbot-view";
import { MiniGraphsTab, MiniTrackTab } from "./mini-track-panels";

type Point = { x: number; y: number };
type Tab = "chat" | "track" | "graphs";

const BTN_POS_KEY = "track:chatbot-btn-pos";
const WIN_POS_KEY = "track:chatbot-win-pos";
const POS_EVENT = "track:chatbot-pos";

function readPoint(key: string): Point | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Point>;
    if (typeof p.x === "number" && typeof p.y === "number") return { x: p.x, y: p.y };
  } catch {}
  return null;
}

const posCache = new Map<string, { raw: string | null; point: Point | null }>();
function readPointCached(key: string): Point | null {
  try {
    const raw = localStorage.getItem(key);
    const prev = posCache.get(key);
    if (prev && prev.raw === raw) return prev.point;
    const pt = raw ? readPoint(key) : null;
    posCache.set(key, { raw, point: pt });
    return pt;
  } catch {
    return null;
  }
}

function savePoint(key: string, pt: Point) {
  try {
    localStorage.setItem(key, JSON.stringify(pt));
  } catch {}
  window.dispatchEvent(new Event(POS_EVENT));
}

function subscribePos(cb: () => void) {
  window.addEventListener(POS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(POS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/**
 * Floating bottom-left movable Chatbot launcher + movable Mini-Track popup window.
 * Supports smooth spring open/close animations, canvas dragging (touch + mouse),
 * live Chat, 1-tap Track habits/money/mood, and 7-day interactive Graphs.
 */
export function ChatbotDock({
  userId,
  userName,
}: {
  userId: string;
  userName: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("chat");
  const [provider, setProvider] = useState<ChatbotMode>("built-in");
  const [mini, setMini] = useState<MiniTrackSnapshot | null>(null);
  const [loadingMini, setLoadingMini] = useState(false);

  const savedBtn = useSyncExternalStore(subscribePos, () => readPointCached(BTN_POS_KEY), () => null);
  const savedWin = useSyncExternalStore(subscribePos, () => readPointCached(WIN_POS_KEY), () => null);
  const [dragBtn, setDragBtn] = useState<Point | null>(null);
  const [dragWin, setDragWin] = useState<Point | null>(null);

  const btnDragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const winDragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const winRef = useRef<HTMLDivElement>(null);

  const loadMini = useCallback(async () => {
    setLoadingMini(true);
    try {
      const res = await fetch("/api/chatbot", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { provider: ChatbotMode; mini: MiniTrackSnapshot };
      setProvider(data.provider);
      setMini(data.mini);
    } catch {
      // Silently ignore offline/network errors; chat tab still notifies if offline.
    } finally {
      setLoadingMini(false);
    }
  }, []);

  // Only show the floating chatbot launcher and popup on the Dashboard canvas ("/").
  if (pathname !== "/") return null;

  const btnPos = dragBtn ?? savedBtn;
  const winPos = dragWin ?? savedWin;

  // ---------- Launcher drag + tap ----------
  const onBtnPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    btnDragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      ox: rect.left,
      oy: rect.top,
      moved: false,
    };
  };

  const onBtnPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = btnDragRef.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) d.moved = true;
    if (!d.moved) return;
    const nx = Math.max(8, Math.min(window.innerWidth - 64, d.ox + dx));
    const ny = Math.max(8, Math.min(window.innerHeight - 64, d.oy + dy));
    setDragBtn({ x: nx, y: ny });
  };

  const onBtnPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = btnDragRef.current;
    if (!d) return;
    btnDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (d.moved && dragBtn) {
      savePoint(BTN_POS_KEY, dragBtn);
      setDragBtn(null);
    } else {
      haptic(10);
      const next = !open;
      setOpen(next);
      if (next) void loadMini();
    }
  };

  // ---------- Popup window header drag ----------
  const onWinPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    const box = winRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    winDragRef.current = { sx: e.clientX, sy: e.clientY, ox: rect.left, oy: rect.top };
  };

  const onWinPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = winDragRef.current;
    const box = winRef.current;
    if (!d || !box) return;
    const maxW = Math.max(12, window.innerWidth - box.offsetWidth - 12);
    const maxH = Math.max(12, window.innerHeight - box.offsetHeight - 12);
    const nx = Math.max(12, Math.min(maxW, d.ox + (e.clientX - d.sx)));
    const ny = Math.max(12, Math.min(maxH, d.oy + (e.clientY - d.sy)));
    setDragWin({ x: nx, y: ny });
  };

  const onWinPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = winDragRef.current;
    if (!d) return;
    winDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (dragWin) {
      savePoint(WIN_POS_KEY, dragWin);
      setDragWin(null);
    }
  };

  return (
    <>
      {/* Movable Bottom-Left Chatbot Launcher Button */}
      <motion.button
        ref={btnRef}
        type="button"
        aria-label={open ? "Close Track assistant" : "Open Track assistant"}
        aria-expanded={open}
        onPointerDown={onBtnPointerDown}
        onPointerMove={onBtnPointerMove}
        onPointerUp={onBtnPointerUp}
        onPointerCancel={onBtnPointerUp}
        whileTap={{ scale: 0.92 }}
        style={btnPos ? { left: btnPos.x, top: btnPos.y } : undefined}
        className={cn(
          "fixed z-40 inline-flex size-13 touch-none items-center justify-center rounded-2xl border-2 border-border bg-tint text-on-tint shadow-[4px_4px_0_0_var(--shadow-color)] select-none md:size-14",
          !btnPos && "left-3 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] md:bottom-4 md:left-4",
          dragBtn && "cursor-grabbing",
          !dragBtn && "cursor-grab",
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span
              key="close"
              initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.16 }}
            >
              <X className="size-6" strokeWidth={2.4} />
            </motion.span>
          ) : (
            <motion.span
              key="bot"
              initial={{ rotate: 90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: -90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.16 }}
            >
              <Bot className="size-6" strokeWidth={2.3} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Smooth Animated Movable Popup Window (Mini Track App + Chatbot) */}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={winRef}
            role="dialog"
            aria-label="Track Mini App & Chatbot"
            initial={{ opacity: 0, scale: 0.88, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 18 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            style={winPos ? { left: winPos.x, top: winPos.y } : undefined}
            className={cn(
              "fixed z-40 flex h-[min(74dvh,560px)] w-[calc(100vw-1.5rem)] max-w-[400px] origin-bottom-left flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface shadow-[6px_6px_0_0_var(--shadow-color)]",
              !winPos && "left-3 bottom-[calc(9.2rem+env(safe-area-inset-bottom))] md:bottom-20 md:left-4",
              dragWin && "transition-none",
            )}
          >
            {/* Draggable Popup Header + Mode Tabs */}
            <div
              onPointerDown={onWinPointerDown}
              onPointerMove={onWinPointerMove}
              onPointerUp={onWinPointerUp}
              onPointerCancel={onWinPointerUp}
              className="flex shrink-0 touch-none cursor-grab items-center justify-between gap-2 border-b-2 border-border bg-tint-soft px-3 py-2 active:cursor-grabbing"
            >
              <div className="flex items-center gap-1.5">
                <GripHorizontal className="size-4 shrink-0 text-muted" />
                <div className="flex items-center rounded-xl border-2 border-border bg-surface p-0.5">
                  {[
                    { id: "chat" as const, label: "Chat", icon: MessageSquare },
                    { id: "track" as const, label: "Track", icon: ListChecks },
                    { id: "graphs" as const, label: "Graphs", icon: BarChart3 },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        haptic(8);
                        setTab(item.id);
                      }}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-extrabold transition-colors",
                        tab === item.id ? "bg-tint text-on-tint" : "text-foreground/75",
                      )}
                    >
                      <item.icon className="size-3.5" />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    haptic(8);
                    setOpen(false);
                  }}
                  aria-label="Close popup"
                  className="inline-flex size-8 items-center justify-center rounded-lg border border-border/35 bg-surface text-foreground active:translate-y-0.5"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Active Mini-App Body */}
            <div className="min-h-0 flex-1 overflow-hidden">
              {tab === "chat" ? (
                <ChatbotView userId={userId} userName={userName} provider={provider} compact onMutated={loadMini} />
              ) : !mini ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs font-bold text-muted">
                  <LoaderCircle className={cn("size-5", loadingMini && "animate-spin")} />
                  <span>{loadingMini ? "Loading your Track mini-app…" : "Tap reload or check connection."}</span>
                </div>
              ) : tab === "track" ? (
                <MiniTrackTab mini={mini} onMutated={loadMini} />
              ) : (
                <MiniGraphsTab mini={mini} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
