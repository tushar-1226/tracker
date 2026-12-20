"use client";

import { MotionConfig } from "motion/react";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { ThemeScript } from "@/components/theme";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      {/* First, so nothing above it has suspended and its script goes into <head>. */}
      <ThemeScript />
      <SmoothScroll>{children}</SmoothScroll>
      <PwaRegister />
    </MotionConfig>
  );
}
