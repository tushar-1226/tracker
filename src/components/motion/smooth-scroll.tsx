"use client";

import { ReactLenis, useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";

const FRAME_MS = 1000 / 60;

/** Steps Lenis at 60fps at most, instead of on every frame of a 120/144Hz display. */
function SixtyFps() {
  const lenis = useLenis();
  useEffect(() => {
    if (!lenis) return;
    let id = 0;
    let last = 0;
    const tick = (time: number) => {
      id = requestAnimationFrame(tick);
      // A little under 16.7ms so a 60Hz display never skips a frame to rounding.
      if (time - last < FRAME_MS - 1) return;
      last = time;
      lenis.raf(time);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [lenis]);
  return null;
}

function ScrollReset() {
  const pathname = usePathname();
  const lenis = useLenis();
  useEffect(() => {
    lenis?.scrollTo(0, { immediate: true });
  }, [pathname, lenis]);
  return null;
}

const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const subscribe = (notify: () => void) => {
  const query = window.matchMedia(FINE_POINTER);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const useFinePointer = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(FINE_POINTER).matches, () => false);

/**
 * Smooth (eased) scrolling for mouse and trackpad only. Touch screens keep the browser's native
 * momentum scrolling: re-implementing it in JS is what made scrolling feel laggy on phones.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const smooth = useFinePointer() && !reduce;

  // Lenis sits beside the page, not around it, so toggling it never remounts the app.
  return (
    <>
      {smooth && (
        <ReactLenis
          root
          options={{
            autoRaf: false,
            lerp: 0.09,
            smoothWheel: true,
            // Let modals, menus and editors scroll natively.
            prevent: (node) => node.closest("[data-lenis-prevent], [role=dialog], [cmdk-list]") !== null,
          }}
        >
          <SixtyFps />
          <ScrollReset />
        </ReactLenis>
      )}
      {children}
    </>
  );
}
