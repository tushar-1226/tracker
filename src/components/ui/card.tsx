import { cn } from "@/lib/utils";

/** Neo-Brutalist bordered card with hard offset shadow (from `.bg-surface`). */
export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-2xl bg-surface p-5 md:p-6", className)} {...props} />;
}

export function CardLabel({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("text-[11.5px] font-extrabold tracking-wider text-muted uppercase", className)} {...props} />;
}
