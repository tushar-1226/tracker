"use client";

const STATIC_KEYS = [
  "track:outbox:v1",
  "track.focus",
  "track:canvas-locked",
  "track:rail-mode",
  "track:rail-pos",
  "track:chatbot-btn-pos",
  "track:chatbot-win-pos",
  "track:rest-sound",
];

/** Clears local browser history (chat transcript, queued items, timers, layout positions). */
export function clearAppHistory() {
  if (typeof window === "undefined") return;
  try {
    for (const key of STATIC_KEYS) localStorage.removeItem(key);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith("track:chatbot:v1:")) localStorage.removeItem(k);
    }
  } catch {}
  for (const evt of ["track:outbox", "track:chatbot-change", "track:chatbot-pos", "track:rail-mode-change", "track:rail-pos-change", "track:canvas-locked-change"]) {
    window.dispatchEvent(new Event(evt));
  }
}
