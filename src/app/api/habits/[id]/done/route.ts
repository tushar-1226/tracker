import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { habits, users } from "@/db/schema";
import { sessionUserId } from "@/lib/auth/dal";
import { isValidTimeZone, todayIn } from "@/lib/dates";
import { applyHabitValue } from "@/server/habit-core";
import { markProgressChanged } from "@/server/progress-changed";

/** "Mark done" from a notification action. Uses the session cookie the service worker sends. */
export async function POST(_req: Request, ctx: RouteContext<"/api/habits/[id]/done">) {
  const userId = await sessionUserId();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;

  const habit = await db.query.habits.findFirst({ where: and(eq(habits.id, id), eq(habits.userId, userId)) });
  if (!habit || habit.type === "quit") return new Response("Not found", { status: 404 });
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { settings: true } });
  const tz = user?.settings.timeZone;
  const today = todayIn(tz && isValidTimeZone(tz) ? tz : "UTC");

  await applyHabitValue(userId, habit, today, Math.max(1, habit.target));
  await markProgressChanged(userId);
  return Response.json({ ok: true, name: habit.name });
}
