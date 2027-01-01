"use server";

import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import * as t from "@/db/schema";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { createSession } from "@/lib/auth/session";
import { dashboardLayoutSchema, prefsSchema } from "@/lib/validators/settings";
import { TABLES } from "@/server/export-format";

/** Saves the user's customized dashboard canvas widgets. */
export async function saveDashboardLayout(widgets: z.input<typeof dashboardLayoutSchema>) {
  const user = await getCurrentUser();
  const dashboardWidgets = dashboardLayoutSchema.parse(widgets);
  await db.update(users).set({ settings: { ...user.settings, dashboardWidgets } }).where(eq(users.id, user.id));
  refresh();
}
export async function updatePreferences(patch: z.input<typeof prefsSchema>) {
  const user = await getCurrentUser();
  const data = prefsSchema.parse(patch);
  await db.update(users).set({ settings: { ...user.settings, ...data } }).where(eq(users.id, user.id));
  refresh();
}

export async function updateName(name: string) {
  const user = await getCurrentUser();
  await db.update(users).set({ name: z.string().trim().min(1).max(50).parse(name) }).where(eq(users.id, user.id));
  refresh();
}

export async function changePassword(current: string, next: string) {
  const user = await getCurrentUser();
  const row = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { passwordHash: true } });
  if (!row || !(await bcrypt.compare(current, row.passwordHash))) return { error: "Current password is wrong" };
  if (next.length < 8) return { error: "New password needs at least 8 characters" };
  // Bumping the version signs out every other device; this one gets a fresh cookie at the new version.
  const [{ sessionVersion }] = await db
    .update(users)
    .set({ passwordHash: await bcrypt.hash(next, 12), sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, user.id))
    .returning({ sessionVersion: users.sessionVersion });
  await createSession(user.id, sessionVersion);
  return { ok: true };
}

const RESET_SCOPES = ["all", "habits", "money", "budget", "gym", "learning", "books", "notes", "journal", "mind", "goals", "progress"] as const;
export type ResetScope = (typeof RESET_SCOPES)[number];

/**
 * Resets either all personal tracking data (for a clean start) or a specific module's pages.
 */
export async function resetAppData(rawScope: ResetScope) {
  const scope = z.enum(RESET_SCOPES).parse(rawScope);
  const user = await getCurrentUser();

  await db.transaction(async (tx) => {
    if (scope === "all") {
      for (const table of [...TABLES].reverse()) {
        await tx.delete(table).where(eq(table.userId, user.id));
      }
      const nextSettings = { ...user.settings };
      delete nextSettings.dashboardWidgets;
      await tx
        .update(t.users)
        .set({ xp: 0, settings: nextSettings, progressSyncedAt: null, progressChangedAt: null })
        .where(eq(t.users.id, user.id));
      return;
    }

    const targets =
      scope === "habits"
        ? [t.habitLogs, t.habits]
        : scope === "money"
          ? [t.goalContributions, t.savingsGoals, t.budgets, t.transactions, t.recurringRules, t.accounts, t.categories]
          : scope === "budget"
            ? [t.goalContributions, t.savingsGoals, t.budgets]
            : scope === "gym"
              ? [t.workoutSets, t.workouts, t.workoutTemplates, t.exercises, t.bodyMetrics]
              : scope === "learning"
                ? [t.studySessions, t.resources, t.tils, t.skills]
                : scope === "books"
                  ? [t.highlights, t.readingLogs, t.books]
                  : scope === "notes"
                    ? [t.notes]
                    : scope === "journal"
                      ? [t.journalEntries]
                      : scope === "mind"
                        ? [t.notes, t.journalEntries]
                        : scope === "goals"
                          ? [t.goalMilestones, t.goals]
                          : [t.achievementsUnlocked, t.xpEvents];

    for (const table of targets) {
      await tx.delete(table).where(eq(table.userId, user.id));
    }

    if (scope === "progress") {
      await tx
        .update(t.users)
        .set({ xp: 0, progressSyncedAt: null, progressChangedAt: new Date() })
        .where(eq(t.users.id, user.id));
    } else {
      await tx
        .update(t.users)
        .set({ progressChangedAt: new Date() })
        .where(eq(t.users.id, user.id));
    }
  });

  refresh();
  return { ok: true };
}
