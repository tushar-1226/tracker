"use client";

import { ArrowUpRight, Bell, Check, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { haptic } from "@/lib/mobile";
import { cn } from "@/lib/utils";

export type AppToastPayload = {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  habitId?: string;
};

type ToastItem = AppToastPayload & { id: string };

/** Dispatches an in-app notification toast styled in the active Track Neo-Brutalist theme. */
export function emitTrackNotification(payload: AppToastPayload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("track:toast", { detail: payload }));
}

/**
 * Displays incoming push notifications (when Track is open) and in-app notifications
 * in Track's Neo-Brutalist Pop theme (surface card, 2px ink border, hard offset shadow, active --tint).
 */
export function NotificationToast() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const router = useRouter();

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((payload: AppToastPayload) => {
    const id = payload.tag || crypto.randomUUID();
    haptic([14, 40, 14]);
    setItems((prev) => {
      const filtered = prev.filter((t) => t.id !== id);
      return [...filtered.slice(-2), { ...payload, id }];
    });
    setTimeout(() => dismiss(id), 7500);
  }, [dismiss]);

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<AppToastPayload>).detail;
      if (detail?.title) push(detail);
    };
    const onSwMessage = (e: MessageEvent) => {
      if (e.data?.type === "track:notify" && e.data.notification?.title) {
        push(e.data.notification as AppToastPayload);
      }
    };
    window.addEventListener("track:toast", onCustom);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);
    return () => {
      window.removeEventListener("track:toast", onCustom);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [push]);

  const markHabitDone = async (toast: ToastItem) => {
    if (!toast.habitId) return;
    setBusyId(toast.id);
    haptic(12);
    try {
      await fetch(`/api/habits/${encodeURIComponent(toast.habitId)}/done`, { method: "POST" });
      router.refresh();
    } finally {
      setBusyId(null);
      dismiss(toast.id);
    }
  };

  if (!items.length) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-md flex-col gap-2.5 md:inset-x-auto md:right-4 md:top-16 md:w-96"
    >
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: -16, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className="pointer-events-auto overflow-hidden rounded-2xl border-2 border-border bg-surface shadow-[4px_4px_0_0_var(--shadow-color)]"
          >
            <div className="flex items-start gap-3 p-3.5">
              <span className="icon-chip size-9">
                <Bell className="size-4" strokeWidth={2.3} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black tracking-tight text-foreground">{t.title}</p>
                {t.body && <p className="mt-0.5 text-xs font-medium text-muted">{t.body}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {t.habitId && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => void markHabitDone(t)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border-2 border-border bg-tint px-2.5 py-1 text-xs font-extrabold text-on-tint active:translate-y-0.5 disabled:opacity-50"
                    >
                      <Check className="size-3.5" />
                      Mark done
                    </button>
                  )}
                  {t.url && (
                    <Link
                      href={t.url}
                      onClick={() => dismiss(t.id)}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1 rounded-lg border-2 border-border bg-subtle px-2.5 py-1 text-xs font-bold text-foreground active:translate-y-0.5",
                      )}
                    >
                      Open <ArrowUpRight className="size-3.5" />
                    </Link>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/35 bg-subtle text-foreground active:translate-y-0.5"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
