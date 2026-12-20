"use client";

import { Dumbbell, Ellipsis, LayoutGrid, ListChecks, MoonStar, Wallet, type LucideIcon } from "lucide-react";
import { type MotionValue, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { MoreSheet } from "./more-sheet";
import { NAV_ITEMS, isActive } from "./nav";

const DOCK: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", icon: LayoutGrid },
  { href: "/habits", label: "Habits", icon: ListChecks },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/gym", label: "Gym", icon: Dumbbell },
  { href: "/horoscope", label: "Horoscope", icon: MoonStar },
];

/**
 * Floating dock on every screen size. The active item expands into a labelled pill;
 * on desktop the icons magnify toward the pointer.
 */
export function Dock({ userName, level, levelProgress }: { userName: string; level: number; levelProgress: number }) {
  const pathname = usePathname();
  const mouseX = useMotionValue(Infinity);
  const [moreOpen, setMoreOpen] = useState(false);
  const inDock = DOCK.some((d) => isActive(pathname, d.href));
  const current = NAV_ITEMS.find((i) => isActive(pathname, i.href));

  return (
    <>
      <nav
        aria-label="Main"
        // Only a real mouse magnifies: a tap also fires mouse events, which used to leave an icon enlarged.
        onPointerMove={(e) => e.pointerType === "mouse" && mouseX.set(e.clientX)}
        onPointerLeave={() => mouseX.set(Infinity)}
        // Centred with inset-x-0 + mx-auto, not left-1/2 + translate: a fixed box at left: 50% can only be as wide as the
        // right half of the screen, so between 640px and ~850px the expanded dock overflowed and pushed "More" outside.
        className="glass fixed inset-x-0 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-[min(calc(100%-1.25rem),24rem)] items-center gap-0.5 rounded-full p-1 sm:bottom-[calc(0.875rem+env(safe-area-inset-bottom))] sm:w-fit sm:max-w-[calc(100%-1.25rem)] sm:items-end sm:gap-1 sm:p-1.5"
      >
        {DOCK.map((d) => (
          <DockItem key={d.href} item={d} active={isActive(pathname, d.href)} mouseX={mouseX} />
        ))}
        <span aria-hidden className="mx-0.5 hidden h-6 w-px bg-hairline sm:mx-1 sm:mb-3 sm:block" />
        <DockButton
          label={!inDock && current ? current.label : "More"}
          active={!inDock}
          mouseX={mouseX}
          onClick={() => setMoreOpen(true)}
          icon={!inDock && current ? current.icon : Ellipsis}
          more
        />
      </nav>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} userName={userName} level={level} levelProgress={levelProgress} />
    </>
  );
}

function useMagnify(ref: React.RefObject<HTMLElement | null>, mouseX: MotionValue<number>) {
  const reduce = useReducedMotion();
  const distance = useTransform(mouseX, (x) => {
    const r = ref.current?.getBoundingClientRect();
    return r ? x - (r.left + r.width / 2) : Infinity;
  });
  const scale = useTransform(distance, [-120, 0, 120], [1, reduce ? 1 : 1.28, 1]);
  return useSpring(scale, { stiffness: 400, damping: 28, mass: 0.4 });
}

function DockItem({ item, active, mouseX }: { item: (typeof DOCK)[number]; active: boolean; mouseX: MotionValue<number> }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const scale = useMagnify(ref, mouseX);
  return (
    <Link ref={ref} href={item.href} aria-label={item.label} aria-current={active ? "page" : undefined} className="group relative flex-1 sm:flex-none">
      <DockPill icon={item.icon} label={item.label} active={active} scale={scale} />
    </Link>
  );
}

function DockButton({ label, icon, active, mouseX, onClick, more }: { label: string; icon: LucideIcon; active: boolean; mouseX: MotionValue<number>; onClick: () => void; more?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const scale = useMagnify(ref, mouseX);
  return (
    <button ref={ref} type="button" onClick={onClick} aria-label={more ? "All sections" : label} className="group relative flex-1 sm:flex-none">
      <DockPill icon={icon} label={label} active={active} scale={scale} />
    </button>
  );
}

function DockPill({ icon: Icon, label, active, scale }: { icon: LucideIcon; label: string; active: boolean; scale: MotionValue<number> }) {
  return (
    <motion.span
      style={{ scale, originY: 1 }}
      className={cn(
        "relative flex h-11 w-full items-center justify-center rounded-full transition-colors duration-300 sm:h-12 sm:w-auto sm:min-w-12 sm:px-3.5",
        active ? "text-tint-ink" : "text-muted hover:text-foreground",
      )}
    >
      {/* One shared indicator that glides to whichever item is active. */}
      {active && (
        <motion.span
          layoutId="dock-active"
          aria-hidden
          className="absolute inset-0 rounded-full bg-tint-soft shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--tint)_22%,transparent)]"
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
        />
      )}
      <Icon className="relative size-[22px] shrink-0" strokeWidth={active ? 2 : 1.75} />
      {/* The label opens with a CSS grid track rather than a measured width, so it can never sit on the icon. */}
      <span
        aria-hidden={!active}
        className={cn(
          "relative hidden transition-[grid-template-columns,opacity] duration-300 ease-out sm:grid",
          active ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0",
        )}
      >
        <span className={cn("min-w-0 overflow-hidden text-sm font-medium whitespace-nowrap", active && "pl-2")}>{label}</span>
      </span>
      {!active && (
        <span className="pointer-events-none absolute -top-9 left-1/2 hidden -translate-x-1/2 rounded-full bg-foreground px-2.5 py-1 text-xs whitespace-nowrap text-background opacity-0 transition-opacity group-hover:opacity-100 [@media(pointer:fine)]:block">
          {label}
        </span>
      )}
    </motion.span>
  );
}
