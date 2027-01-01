"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Registers the service worker in production (and cleans up stale dev SWs so Turbopack HMR never breaks). */
export function PwaRegister() {
  const router = useRouter();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const r of regs) void r.unregister();
      });
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((e) => console.warn("SW registration failed", e));
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "track:refresh") router.refresh();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);
  return null;
}
