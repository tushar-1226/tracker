"use client";

import { cn } from "@/lib/utils";

/** Neo-Brutalist single-choice chips; submits through a hidden input when `name` is set. */
export function Chips<T extends string>({
  name,
  value,
  onChange,
  options,
  className,
}: {
  name?: string;
  value: T | "";
  onChange: (value: T) => void;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn("flex flex-wrap gap-2", className)}>
      {name && <input type="hidden" name={name} value={value} />}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-xl border-2 border-border px-3.5 text-[13px] font-bold transition-transform duration-150 active:translate-y-0.5 [&_svg]:size-4",
              on
                ? "bg-tint text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]"
                : "bg-surface text-foreground hover:-translate-y-0.5",
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
