"use client";

import { LogOut, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { useRef } from "react";
import { logout } from "@/server/actions/auth";
import { cn } from "@/lib/utils";
import { useCommandPalette } from "./command-palette";
import { NAV_SECTIONS, isActive } from "./nav";
import { sectionOf } from "./section-scope";
import { ThemeToggle } from "./theme-toggle";

/** Every section as soft tiles, plus search, theme and account — opened from the dock. */
export function MoreSheet({
  open,
  onOpenChange,
  userName,
  level,
  levelProgress,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userName: string;
  level: number;
  levelProgress: number;
}) {
  const pathname = usePathname();
  const palette = useCommandPalette();
  const contentRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; active: boolean }>({ y: 0, t: 0, dy: 0, active: false });

  const onTouchStart = (e: React.TouchEvent) => {
    const el = contentRef.current;
    if (!el || el.scrollTop > 2) return;
    drag.current = { y: e.touches[0].clientY, t: Date.now(), dy: 0, active: true };
    el.style.transition = "none";
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current.active || !contentRef.current) return;
    const dy = e.touches[0].clientY - drag.current.y;
    if (dy <= 0) {
      drag.current.dy = 0;
      contentRef.current.style.transform = "";
      return;
    }
    drag.current.dy = dy;
    contentRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
  };

  const onTouchEnd = () => {
    if (!drag.current.active || !contentRef.current) return;
    drag.current.active = false;
    const el = contentRef.current;
    const { dy, t } = drag.current;
    const velocity = dy / Math.max(1, Date.now() - t);
    el.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
    if (dy > 90 || (dy > 28 && velocity > 0.45)) {
      el.style.transform = "translate3d(0, 100%, 0)";
      setTimeout(() => onOpenChange(false), 140);
    } else {
      el.style.transform = "";
    }
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/45 data-[state=closed]:animate-[fade-out_150ms_ease-in] data-[state=open]:animate-[fade-in_200ms_ease-out]" />
        <D.Content
          ref={contentRef}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-t-2xl border-2 border-border bg-background p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[6px_6px_0_0_var(--shadow-color)] data-[state=closed]:animate-[dialog-out_150ms_ease-in] data-[state=open]:animate-[sheet-in_320ms_var(--ease-out-expo)] md:bottom-6 md:rounded-2xl md:p-7"
          data-lenis-prevent
        >
          <D.Title className="sr-only">All sections</D.Title>
          <D.Description className="sr-only">Navigate anywhere in Track</D.Description>
          <div aria-hidden className="mx-auto -mt-1 mb-5 h-1.5 w-12 rounded-full bg-border" />

          <div className="mb-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                palette.open();
              }}
              className="flex h-12 flex-1 items-center gap-3 rounded-xl border-2 border-border bg-surface px-4 text-[15px] font-semibold text-muted shadow-[3px_3px_0_0_var(--shadow-color)]"
            >
              <Search className="size-4 text-foreground" /> Search or jump to…
            </button>
            <ThemeToggle className="size-12 rounded-xl border-2 border-border bg-surface shadow-[3px_3px_0_0_var(--shadow-color)]" />
          </div>

          {NAV_SECTIONS.map((section, si) => (
            <section key={section.title} className="mb-6">
              <h3 className="mb-2.5 px-1 text-xs font-extrabold tracking-widest text-muted uppercase">{section.title}</h3>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {section.items.map((item, i) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <motion.div key={item.href} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 * (si * 3 + i), type: "spring", stiffness: 450, damping: 32 }}>
                      <Link
                        href={item.href}
                        onClick={() => onOpenChange(false)}
                        data-section={sectionOf(item.href)}
                        className={cn(
                          "group relative flex h-full flex-col gap-3 overflow-hidden rounded-2xl border-2 border-border bg-surface p-4 shadow-[3px_3px_0_0_var(--shadow-color)] transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none",
                          active && "bg-tint-soft",
                        )}
                      >
                        <span className="icon-chip relative size-10">
                          <item.icon className="size-5" strokeWidth={2.1} />
                        </span>
                        <span className="relative">
                          <span className="block text-[15px] font-bold">{item.label}</span>
                          <span className="block truncate text-xs text-muted">{item.description}</span>
                        </span>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="flex items-center gap-3 rounded-2xl border-2 border-border bg-surface p-4 shadow-[3px_3px_0_0_var(--shadow-color)]">
            <Link href="/progress" onClick={() => onOpenChange(false)} className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border-2 border-border bg-tint text-sm font-black text-on-tint">{userName.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{userName}</span>
                <span className="mt-1 flex items-center gap-2 text-xs font-semibold text-muted">
                  Level {level}
                  <span className="h-2 flex-1 overflow-hidden rounded-full border border-border bg-subtle">
                    <span className="block h-full bg-tint" style={{ width: `${Math.max(6, levelProgress * 100)}%` }} />
                  </span>
                </span>
              </span>
            </Link>
            <form action={logout}>
              <button type="submit" aria-label="Log out" className="inline-flex size-11 items-center justify-center rounded-xl border-2 border-border bg-subtle transition-colors hover:bg-foreground hover:text-background">
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
