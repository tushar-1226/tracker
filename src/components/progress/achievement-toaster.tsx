"use client";

import { AnimatePresence, motion } from "motion/react";
import { Dialog as D } from "radix-ui";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ACHIEVEMENTS, TIER_NAMES, TIER_XP, titleFor } from "@/lib/progress/achievements";
import { markAchievementsSeen } from "@/server/actions/progress";
import { AchievementBadge } from "./badge";

type Unlock = { id: string; key: string; tier: number };

// Remembers dismissals for the session, so a navigation that races the
// "mark seen" request can't show the same celebration twice.
const dismissedThisSession = new Set<string>();

/** Celebrates newly unlocked achievements one at a time, then marks them seen. */
export function AchievementToaster({ unlocks }: { unlocks: Unlock[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const queue = unlocks.filter((u) => !dismissed.has(u.id) && !dismissedThisSession.has(u.id) && ACHIEVEMENTS.some((a) => a.key === u.key));
  const current = queue[0];
  const def = current && ACHIEVEMENTS.find((a) => a.key === current.key)!;

  const next = () => {
    if (!current) return;
    dismissedThisSession.add(current.id);
    setDismissed((d) => new Set(d).add(current.id));
    void markAchievementsSeen([current.id]);
  };

  // Built on the Radix dialog layer stack so it stays interactive even when it
  // opens on top of another dialog (e.g. the workout summary).
  return (
    <D.Root open={!!(current && def)} onOpenChange={(open) => !open && next()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-black/45 data-[state=open]:animate-[fade-in_200ms_ease-out]" />
        <D.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[61] flex items-center justify-center p-6 outline-none"
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <AnimatePresence mode="wait">
            {current && def && (
              <motion.div
                key={current.id}
                initial={{ opacity: 0, scale: 0.92, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -8 }}
                transition={{ type: "spring", stiffness: 360, damping: 28 }}
                className="flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface text-center shadow-[6px_6px_0_0_var(--shadow-color)]"
              >
                <div className="border-b-2 border-border bg-tint-soft px-6 py-3">
                  <p className="text-xs font-black tracking-wider text-foreground uppercase">Achievement unlocked</p>
                </div>
                <div className="flex flex-col items-center p-7">
                  <div className="mb-6">
                    <AchievementBadge module={def.module} tier={current.tier} size={116} draw />
                  </div>
                  <D.Title className="text-2xl font-black tracking-tight">{titleFor(def, current.tier)}</D.Title>
                  <p className="mt-2 text-sm font-medium text-muted">{def.describe(def.thresholds[current.tier])}</p>
                  <p className="mt-4 inline-flex items-center rounded-lg border-2 border-border bg-subtle px-3 py-1 font-mono text-xs font-extrabold">
                    {def.thresholds.length > 1 && `${TIER_NAMES[current.tier]} · `}+{TIER_XP[current.tier]} XP
                  </p>
                  <Button size="lg" className="mt-6 w-full" onClick={next} autoFocus>
                    {queue.length > 1 ? `Next (${queue.length - 1} more)` : "Nice"}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
