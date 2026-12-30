import { Reveal } from "@/components/motion/reveal";
import { SectionIcon } from "./section-icon";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  navLabel?: string;
}) {
  return (
    <Reveal className="relative mb-6 flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-2xl border-2 border-border bg-tint-soft px-6 py-6 shadow-[5px_5px_0_0_var(--shadow-color)] md:mb-8 md:px-8 md:py-8">
      <div className="relative min-w-0">
        <SectionIcon />
        <h1 className="text-[2.1rem] leading-[1.04] font-black tracking-tight md:text-[3rem]">
          {title}
          <span className="text-tint">.</span>
        </h1>
        {description && <p className="mt-2 max-w-xl text-[14.5px] font-medium text-foreground/80 md:text-[15px]">{description}</p>}
      </div>
      {actions && <div className="relative flex flex-wrap items-center gap-2">{actions}</div>}
    </Reveal>
  );
}
