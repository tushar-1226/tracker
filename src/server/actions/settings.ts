"use server";

import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { createSession } from "@/lib/auth/session";
import { dashboardLayoutSchema, prefsSchema } from "@/lib/validators/settings";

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
