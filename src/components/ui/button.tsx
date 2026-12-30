import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const variants = {
  primary:
    "border-2 border-border bg-foreground text-background shadow-[3px_3px_0_0_var(--tint)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_var(--tint)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none",
  outline:
    "border-2 border-border bg-surface text-foreground shadow-[3px_3px_0_0_var(--shadow-color)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_var(--shadow-color)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none",
  soft: "border-2 border-border bg-tint text-on-tint shadow-[3px_3px_0_0_var(--shadow-color)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_var(--shadow-color)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none",
  ghost: "border-2 border-transparent bg-transparent hover:border-border hover:bg-subtle",
} as const;

const sizes = {
  sm: "h-9 px-3.5 text-xs",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
  icon: "size-10",
} as const;

export type ButtonProps = React.ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  asChild?: boolean;
};

export function Button({ className, variant = "primary", size = "md", asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-xl font-bold whitespace-nowrap transition-[color,background-color,transform,box-shadow] duration-150 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
