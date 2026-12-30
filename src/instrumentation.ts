const globalForReminders = globalThis as unknown as { __trackRemindersStarted?: boolean };

/**
 * Runs the reminder scheduler inside long-running Node servers (`next start`, `next dev`).
 * Serverless hosts don't keep a process alive; call /api/cron/reminders every minute instead.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_REMINDER_SCHEDULER === "1" || process.env.VERCEL) return;
  if (globalForReminders.__trackRemindersStarted) return;
  globalForReminders.__trackRemindersStarted = true;

  const { isTransientDbError, runReminders } = await import("./server/reminders");
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runReminders();
    } catch (e) {
      if (isTransientDbError(e)) {
        const msg = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
        console.warn("reminders: skipped tick (db connection issue):", msg);
      } else {
        console.error("reminders:", e);
      }
    } finally {
      running = false;
    }
  };
  // Align to the start of each minute so "21:30" fires at 21:30, not 21:30:47.
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), 60_000);
  }, 60_000 - (Date.now() % 60_000));
}
