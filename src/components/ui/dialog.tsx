"use client";

import { X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { useRef } from "react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/** Bottom sheet on phones (with swipe-to-dismiss), floating panel on larger screens. */
export function DialogContent({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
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
    contentRef.current.style.transform = `translate3d(-50%, ${dy}px, 0)`;
  };

  const onTouchEnd = () => {
    if (!drag.current.active || !contentRef.current) return;
    drag.current.active = false;
    const el = contentRef.current;
    const { dy, t } = drag.current;
    const velocity = dy / Math.max(1, Date.now() - t);
    el.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
    if (dy > 85 || (dy > 28 && velocity > 0.45)) {
      el.style.transform = "translate3d(-50%, 100%, 0)";
      setTimeout(() => closeRef.current?.click(), 140);
    } else {
      el.style.transform = "";
    }
  };

  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/45 data-[state=closed]:animate-[fade-out_150ms_ease-in] data-[state=open]:animate-[fade-in_200ms_ease-out]" />
      <D.Content
        ref={contentRef}
        className={cn(
          "fixed bottom-0 left-1/2 z-50 max-h-[92dvh] w-full -translate-x-1/2 overflow-y-auto overscroll-contain rounded-t-2xl border-2 border-border bg-surface p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[6px_6px_0_0_var(--shadow-color)] sm:top-1/2 sm:bottom-auto sm:w-[min(92vw,540px)] sm:-translate-y-1/2 sm:rounded-2xl sm:p-8",
          "data-[state=closed]:animate-[dialog-out_150ms_ease-in] data-[state=open]:animate-[sheet-in_320ms_var(--ease-out-expo)] sm:data-[state=open]:animate-[dialog-in_250ms_var(--ease-out-expo)]",
          className,
        )}
      >
        <div
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          className="sm:contents"
        >
          <div aria-hidden className="mx-auto -mt-2 mb-4 h-1.5 w-12 rounded-full bg-border sm:hidden" />
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-xl font-extrabold tracking-tight">{title}</D.Title>
              {description ? (
                <D.Description className="mt-1 text-sm font-medium text-muted">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close
              ref={closeRef}
              aria-label="Close"
              className="-mt-1 -mr-2 inline-flex size-9 items-center justify-center rounded-xl border-2 border-border bg-subtle transition-colors hover:bg-foreground hover:text-background"
            >
              <X className="size-4" />
            </D.Close>
          </div>
        </div>
        {children}
      </D.Content>
    </D.Portal>
  );
}
