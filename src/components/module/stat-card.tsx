import { ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { NumberTicker } from "@/components/motion/number-ticker";
import { CardLabel } from "@/components/ui/card";
import { IconChip, type Tint } from "@/components/ui/icon-chip";
import { unitLabel } from "@/lib/habits/view";
import { cn } from "@/lib/utils";

export function StatCard({
  href,
  icon,
  label,
  value,
  prefix,
  unit,
  hint,
  tint,
  progress,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  value: number;
  prefix?: string;
  unit?: string;
  hint: string;
  tint?: Tint;
  progress?: number;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex h-full flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-surface p-5 transition-transform duration-150 hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none md:gap-6 md:p-6",
        tint && `tint-${tint}`,
      )}
    >
      <div className="relative flex items-center justify-between gap-2">
        <span className="flex items-center gap-2.5">
          <IconChip icon={icon} size="sm" className="transition-transform duration-150 group-hover:-rotate-6" />
          <CardLabel>{label}</CardLabel>
        </span>
        <span className="flex size-7 items-center justify-center rounded-lg border-2 border-border bg-subtle text-foreground transition-colors group-hover:bg-tint group-hover:text-on-tint">
          <ArrowUpRight className="size-3.5" strokeWidth={2.4} />
        </span>
      </div>
      <div className="relative">
        <p className="flex items-baseline gap-1.5">
          <NumberTicker value={value} prefix={prefix} className="tabular text-3xl font-black md:text-4xl" />
          {unit && <span className="text-xs font-bold text-muted md:text-sm">{unitLabel(value, unit)}</span>}
        </p>
        <p className="mt-1 truncate text-xs font-medium text-muted md:text-sm">{hint}</p>
        {progress !== undefined && (
          <span className="mt-3.5 block h-2.5 overflow-hidden rounded-full border-2 border-border bg-subtle">
            <span
              className="block h-full bg-tint transition-[width] duration-700 ease-out-expo"
              style={{ width: `${Math.min(1, Math.max(0.05, progress)) * 100}%` }}
            />
          </span>
        )}
      </div>
    </Link>
  );
}
