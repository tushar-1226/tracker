"use client";

import { Minus, Plus, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/fitness";
import { haptic, useWakeLock } from "@/lib/mobile";

export type Rest = { endsAt: number; total: number } | null;

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 587.33],
      [0.14, 880],
    ]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.38);
    }
    setTimeout(() => void ctx.close(), 1000);
  } catch {}
}

/** Floating rest countdown with optional Web Audio chime and vibration when it ends. */
export function RestTimer({ rest, onChange }: { rest: Rest; onChange: (rest: Rest) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem("track:rest-sound") !== "0";
    } catch {
      return true;
    }
  });
  const rangRef = useRef<number | null>(null);
  useWakeLock(rest !== null);

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem("track:rest-sound", next ? "1" : "0");
    } catch {}
  };

  useEffect(() => {
    if (!rest) {
      rangRef.current = null;
      return;
    }
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= rest.endsAt && rangRef.current !== rest.endsAt) {
        rangRef.current = rest.endsAt;
        haptic([120, 80, 120]);
        if (sound) playChime();
        clearInterval(id);
        setTimeout(() => onChange(null), 1500);
      }
    }, 250);
    return () => clearInterval(id);
  }, [rest, onChange, sound]);

  const left = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const progress = rest ? Math.min(1, 1 - (rest.endsAt - now) / (rest.total * 1000)) : 0;
  const adjust = (sec: number) => rest && onChange({ endsAt: Math.max(Date.now(), rest.endsAt + sec * 1000), total: Math.max(5, rest.total + sec) });

  return (
    <AnimatePresence>
      {rest && (
        <motion.div
          initial={{ y: 40, opacity: 0, scale: 0.95 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 40, opacity: 0, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 450, damping: 32 }}
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 sm:bottom-6"
          role="timer"
          aria-live="polite"
        >
          <div className="relative flex items-center gap-1 overflow-hidden rounded-2xl border-2 border-border bg-foreground py-1.5 pr-1.5 pl-4 text-background shadow-[4px_4px_0_0_var(--tint)]">
            <motion.span
              className="absolute inset-y-0 left-0 bg-tint/25"
              animate={{ width: `${progress * 100}%` }}
              transition={{ ease: "linear", duration: 0.25 }}
            />
            <span className="relative mr-1.5 text-xs font-bold opacity-80">{left === 0 ? "Go!" : "Rest"}</span>
            <span className="tabular relative mr-2 min-w-12 text-lg font-black">{formatDuration(left)}</span>
            <button
              type="button"
              aria-label={sound ? "Mute timer chime" : "Enable timer chime"}
              onClick={toggleSound}
              className="relative inline-flex size-8 items-center justify-center rounded-xl transition-colors hover:bg-background/15"
            >
              {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4 opacity-60" />}
            </button>
            {[
              { label: "15 seconds less", icon: Minus, fn: () => adjust(-15) },
              { label: "15 seconds more", icon: Plus, fn: () => adjust(15) },
              { label: "Skip rest", icon: X, fn: () => onChange(null) },
            ].map(({ label, icon: Icon, fn }) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={fn}
                className="relative inline-flex size-8 items-center justify-center rounded-xl transition-colors hover:bg-background/15"
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
