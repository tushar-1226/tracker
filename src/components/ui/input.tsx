import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-11 w-full rounded-xl border-2 border-border bg-surface px-3.5 text-[15px] font-medium shadow-[2px_2px_0_0_var(--shadow-color)] transition-[background-color,box-shadow,transform] duration-150 outline-none placeholder:text-muted focus:-translate-x-[1px] focus:-translate-y-[1px] focus:bg-surface focus:shadow-[3px_3px_0_0_var(--tint)] aria-invalid:shadow-[3px_3px_0_0_var(--c-fitness)] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
