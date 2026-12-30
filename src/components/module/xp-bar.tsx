"use client";

import { motion } from "motion/react";

export function XpBar({ value }: { value: number }) {
  return (
    <div className="h-3.5 w-full overflow-hidden rounded-full border-2 border-border bg-subtle">
      <motion.div
        className="h-full bg-tint"
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(4, value * 100)}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
      />
    </div>
  );
}
