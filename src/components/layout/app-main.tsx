"use client";

import { usePathname } from "next/navigation";

/**
 * Full-bleed viewport canvas on `/`, and neatly padded container (`--rail-w`) on sub-pages
 * so content never sits underneath the floating sidebar.
 */
export function AppMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") {
    return (
      <main className="min-h-dvh w-full pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-6">
        {children}
      </main>
    );
  }
  return (
    <main className="min-h-dvh pb-[calc(6.5rem+env(safe-area-inset-bottom))] transition-[padding-left] duration-250 ease-out-expo md:pb-14 md:pl-[var(--rail-w,260px)]">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 md:px-8 md:pt-8">{children}</div>
    </main>
  );
}
