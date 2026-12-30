import "server-only";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, journalEntries, readingLogs, reminders, studySessions, users, workspaceMembers, workouts } from "@/db/schema";
import { isDone, isDue as habitIsDue } from "@/lib/habits/stats";
import { isDue, localClock } from "@/lib/reminders";
import { addDays } from "@/lib/dates";
import { formatMoney } from "@/lib/money/math";
import { isAppPath } from "@/lib/validators/app-path";
import { sendToUser } from "./push";
import { getPeriodSummary, summaryLine } from "./summary";
import { getHoroscope, horoscopeLine } from "./horoscope";

const TRANSIENT_CONN_PATTERNS = [
  /Connection terminated/i,
  /ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN/i,
  /timeout expired/i,
];

/** Returns true when an error (or its cause chain) looks like a transient socket/cold-start drop. */
export function isTransientDbError(err: unknown): boolean {
  let cur: unknown = err;
  for (let i = 0; i < 5 && cur && typeof cur === "object"; i++) {
    const rec = cur as { message?: unknown; code?: unknown; cause?: unknown };
    const code = typeof rec.code === "string" ? rec.code : "";
    if (code === "57P01" || code === "08006" || code === "08003" || code === "08001") return true;
    const msg = typeof rec.message === "string" ? rec.message : "";
    if (TRANSIENT_CONN_PATTERNS.some((re) => re.test(msg))) return true;
    cur = rec.cause;
  }
  return false;
}

async function queryWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientDbError(err)) throw err;
    await new Promise((r) => setTimeout(r, 1000));
    return fn();
  }
}

/**
 * Sends every reminder that is due right now. Safe to call as often as you like:
 * each reminder fires at most once per local day, and is skipped when the thing
 * it nudges about is already done.
 */
export async function runReminders(now = new Date()) {
  const rows = await queryWithRetry(() =>
    db
      .select({ r: reminders, settings: users.settings })
      .from(reminders)
      .innerJoin(users, eq(users.id, reminders.userId))
      .where(eq(reminders.enabled, true)),
  );

  let sent = 0;
  for (const { r, settings } of rows) {
    const clock = localClock(now, settings.timeZone || "UTC");
    if (!isDue(r, clock)) continue;

    const skip = await alreadyDone(r.userId, r.kind, r.refId, clock.day);
    // Mark as handled either way so a skipped reminder isn't re-checked all evening.
    await db.update(reminders).set({ lastSentDate: clock.day }).where(and(eq(reminders.id, r.id), eq(reminders.userId, r.userId)));
    if (skip) continue;

    let body = r.body ?? undefined;
    if (r.kind === "summary") {
      // The seven days before today, in the user's calendar.
      const s = await getPeriodSummary(r.userId, addDays(clock.day, -7), addDays(clock.day, -1));
      body = summaryLine(s, (m) => formatMoney(m, settings.currency ?? "INR"));
    }
    if (r.kind === "horoscope") {
      const h = getHoroscope(settings, clock.day);
      if (!h) continue; // birth details not set yet
      body = horoscopeLine(h);
    }

    sent += await sendToUser(r.userId, {
      title: r.title,
      body,
      // Reminders saved before links were checked could point off-site.
      url: isAppPath(r.url) ? r.url : "/",
      tag: `reminder-${r.id}`,
      habitId: r.kind === "habit" && r.refId ? r.refId : undefined,
    });
  }
  return sent;
}

async function alreadyDone(userId: string, kind: string, refId: string | null, day: string) {
  const exists = async (q: Promise<{ n: number }[]>) => ((await q)[0]?.n ?? 0) > 0;
  const n = sql<number>`count(*)`;
  switch (kind) {
    case "habit": {
      if (!refId) return true;
      const memberships = await db.select({ workspaceId: workspaceMembers.workspaceId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId));
      const wsIds = memberships.map((m) => m.workspaceId);
      const habit = await db.query.habits.findFirst({
        where: and(
          eq(habits.id, refId),
          isNull(habits.archivedAt),
          wsIds.length ? sql`(${habits.userId} = ${userId} or ${inArray(habits.workspaceId, wsIds)})` : eq(habits.userId, userId),
        ),
      });
      if (!habit || habit.type === "quit") return true; // nothing to nudge (or deleted)
      if (!habitIsDue(habit, day) && habit.frequency.kind !== "weekly") return true;
      const log = await db.query.habitLogs.findFirst({ where: and(eq(habitLogs.habitId, refId), eq(habitLogs.date, day)) });
      return isDone(habit, log?.value);
    }
    case "journal":
      return exists(db.select({ n }).from(journalEntries).where(and(eq(journalEntries.userId, userId), eq(journalEntries.date, day))));
    case "workout":
      return exists(db.select({ n }).from(workouts).where(and(eq(workouts.userId, userId), eq(workouts.date, day), isNotNull(workouts.finishedAt))));
    case "study":
      return exists(db.select({ n }).from(studySessions).where(and(eq(studySessions.userId, userId), eq(studySessions.date, day))));
    case "reading":
      return exists(db.select({ n }).from(readingLogs).where(and(eq(readingLogs.userId, userId), eq(readingLogs.date, day))));
    default:
      return false;
  }
}
