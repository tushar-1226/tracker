"use server";

import { and, eq, isNull, max } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { habitLogs, habits } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { addDays, isDay } from "@/lib/dates";
import { type HabitFormState, habitFormInput, habitSchema } from "@/lib/validators/habits";
import { getToday } from "@/server/today";
import { revokeXpByPrefix } from "@/server/xp";
import { applyHabitValue } from "@/server/habit-core";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

async function ownHabit(userId: string, id: string, workspaceId: string | null = null) {
  const scope = workspaceId ? eq(habits.workspaceId, workspaceId) : and(eq(habits.userId, userId), isNull(habits.workspaceId));
  const habit = await db.query.habits.findFirst({
    where: and(eq(habits.id, id), scope),
  });
  if (!habit) throw new Error("Habit not found");
  return habit;
}

export async function saveHabit(_state: HabitFormState, formData: FormData): Promise<HabitFormState> {
  const user = await getCurrentUser();
  const userId = user.id;
  const workspaceId = await resolveActiveWorkspaceId(userId, user.activeWorkspaceId);
  const parsed = habitSchema.safeParse(habitFormInput(formData));
  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return { errors: fieldErrors as Record<string, string[]> };
  }

  const id = formData.get("id");
  if (typeof id === "string" && id) {
    await ownHabit(userId, id, workspaceId);
    await db
      .update(habits)
      .set(parsed.data)
      .where(and(eq(habits.id, id), workspaceId ? eq(habits.workspaceId, workspaceId) : eq(habits.userId, userId)));
  } else {
    const scope = workspaceId ? eq(habits.workspaceId, workspaceId) : and(eq(habits.userId, userId), isNull(habits.workspaceId));
    const [{ last }] = await db
      .select({ last: max(habits.position) })
      .from(habits)
      .where(scope);
    await db.insert(habits).values({
      ...parsed.data,
      userId,
      workspaceId,
      startDate: await getToday(),
      position: (last ?? -1) + 1,
    });
  }

  refresh();
  return { ok: true };
}

/** Sets a habit's value for a day (0 clears it) and keeps XP in sync. */
export async function setHabitValue(habitId: string, date: string, value: number) {
  const user = await getCurrentUser();
  const userId = user.id;
  const workspaceId = await resolveActiveWorkspaceId(userId, user.activeWorkspaceId);
  const today = await getToday();
  if (!isDay(date) || date > addDays(today, 1)) throw new Error("Invalid date");
  if (!Number.isFinite(value) || value < 0 || value > 100_000) throw new Error("Invalid value");

  const habit = await ownHabit(userId, habitId, workspaceId);

  await applyHabitValue(userId, habit, date, value);
  refresh();
}

export async function reorderHabits(ids: string[]) {
  const user = await getCurrentUser();
  const userId = user.id;
  const workspaceId = await resolveActiveWorkspaceId(userId, user.activeWorkspaceId);
  const parsed = z.array(z.uuid()).max(500).parse(ids);
  await db.transaction(async (tx) => {
    for (const [position, id] of parsed.entries()) {
      await tx
        .update(habits)
        .set({ position })
        .where(and(eq(habits.id, id), workspaceId ? eq(habits.workspaceId, workspaceId) : eq(habits.userId, userId)));
    }
  });
  refresh();
}

export async function setHabitArchived(id: string, archived: boolean) {
  const user = await getCurrentUser();
  const userId = user.id;
  const workspaceId = await resolveActiveWorkspaceId(userId, user.activeWorkspaceId);
  await ownHabit(userId, id, workspaceId);
  await db
    .update(habits)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(habits.id, id), workspaceId ? eq(habits.workspaceId, workspaceId) : eq(habits.userId, userId)));
  refresh();
}

/** Permanently deletes a habit, its history and the XP it earned. */
export async function deleteHabit(id: string) {
  const user = await getCurrentUser();
  const userId = user.id;
  const workspaceId = await resolveActiveWorkspaceId(userId, user.activeWorkspaceId);
  await ownHabit(userId, id, workspaceId);
  await db.transaction(async (tx) => {
    await revokeXpByPrefix(tx, userId, "habit", `${id}:`);
    await tx.delete(habitLogs).where(and(eq(habitLogs.habitId, id), eq(habitLogs.userId, userId)));
    await tx.delete(habits).where(and(eq(habits.id, id), workspaceId ? eq(habits.workspaceId, workspaceId) : eq(habits.userId, userId)));
  });
  redirect("/habits");
}
