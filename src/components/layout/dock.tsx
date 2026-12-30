"use client";

import { Dumbbell, Ellipsis, LayoutGrid, ListChecks, Wallet, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { MoreSheet } from "./more-sheet";
import { NAV_ITEMS, isActive } from "./nav";

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", icon: LayoutGrid },
  { href: "/habits", label: "Habits", icon: ListChecks },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/gym", label: "Gym", icon: Dumbbell },
];

/**
 * Neo-Brutalist Pop bottom tab bar for phones (< md).
 */
export function Dock({ userName, level, levelProgress }: { userName: string; level: number; levelProgress: number }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const inTabs = TABS.some((d) => isActive(pathname, d.href));
  const current = NAV_ITEMS.find((i) => isActive(pathname, i.href));

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-1 rounded-2xl border-2 border-border bg-surface p-1.5 shadow-[4px_4px_0_0_var(--shadow-color)] md:hidden"
      >
        {TABS.map((d) => {
          const active = isActive(pathname, d.href);
          return (
            <Link
              key={d.href}
              href={d.href}
              aria-label={d.label}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-transform active:scale-95"
            >
              <TabPill icon={d.icon} label={d.label} active={active} />
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label={!inTabs && current ? current.label : "All sections"}
          className="relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-transform active:scale-95"
        >
          <TabPill
            icon={!inTabs && current ? current.icon : Ellipsis}
            label={!inTabs && current ? current.label : "More"}
            active={!inTabs}
          />
        </button>
      </nav>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} userName={userName} level={level} levelProgress={levelProgress} />
    </>
  );
}

function TabPill({ icon: Icon, label, active }: { icon: LucideIcon; label: string; active: boolean }) {
  return (
    <>
      {active && (
        <motion.span
          layoutId="dock-active"
          aria-hidden
          className="absolute inset-0 rounded-xl border-2 border-border bg-tint shadow-[2px_2px_0_0_var(--shadow-color)]"
          transition={{ type: "spring", stiffness: 520, damping: 36 }}
        />
      )}
      <Icon className={cn("relative size-5 transition-colors", active ? "text-on-tint" : "text-muted")} strokeWidth={active ? 2.3 : 1.9} />
      <span className={cn("relative text-[10.5px] font-bold transition-colors", active ? "text-on-tint" : "text-muted")}>
        {label}
      </span>
    </>
  );
}
