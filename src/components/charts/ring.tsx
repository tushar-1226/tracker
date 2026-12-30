"use client";

import { motion } from "motion/react";

/** Neo-Brutalist progress ring with crisp border track and solid `--tint` fill; `value` is 0–1. */
export function Ring({
  value,
  size = 160,
  stroke = 12,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke - 4) / 2;
  const clamped = Math.min(1, Math.max(0, value));

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="relative -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--subtle)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r + stroke / 2} fill="none" stroke="var(--border)" strokeWidth={1.5} />
        <circle cx={size / 2} cy={size / 2} r={r - stroke / 2} fill="none" stroke="var(--border)" strokeWidth={1.5} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--tint)"
          strokeWidth={stroke - 2}
          strokeLinecap="butt"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: clamped, opacity: clamped === 0 ? 0 : 1 }}
          transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
