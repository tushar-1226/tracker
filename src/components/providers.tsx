"use client";

import { MotionConfig } from "motion/react";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { PwaRegister } from "@/components/pwa/pwa-register";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>{children}</SmoothScroll>
      <PwaRegister />
    </MotionConfig>
  );
}
