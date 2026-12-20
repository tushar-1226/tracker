import "server-only";
import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, xpEvents } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const XP = {
  habit: 10,
  habitDay: 25,
  workout: 30,
  workoutPr: 20,
} as const;

/** Grants XP once per (source, key); repeated calls are no-ops. */
export async function grantXp(tx: Tx, userId: string, source: string, sourceKey: string, amount: number) {
  const inserted = await tx
    .insert(xpEvents)
    .values({ userId, source, sourceKey, amount })
    .onConflictDoNothing()
    .returning({ amount: xpEvents.amount });
  if (inserted.length) {
    await tx.update(users).set({ xp: sql`${users.xp} + ${amount}` }).where(eq(users.id, userId));
  }
}

/** Removes a previous grant (e.g. a habit was unchecked). */
export async function revokeXp(tx: Tx, userId: string, source: string, sourceKey: string) {
  const removed = await tx
    .delete(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.source, source), eq(xpEvents.sourceKey, sourceKey)))
    .returning({ amount: xpEvents.amount });
  await subtract(tx, userId, removed);
}

/** Removes every grant whose key starts with `prefix`. */
export async function revokeXpByPrefix(tx: Tx, userId: string, source: string, prefix: string) {
  const removed = await tx
    .delete(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.source, source), like(xpEvents.sourceKey, `${prefix}%`)))
    .returning({ amount: xpEvents.amount });
  await subtract(tx, userId, removed);
}

async function subtract(tx: Tx, userId: string, removed: { amount: number }[]) {
  const total = removed.reduce((sum, r) => sum + r.amount, 0);
  if (total) {
    await tx.update(users).set({ xp: sql`greatest(0, ${users.xp} - ${total})` }).where(eq(users.id, userId));
  }
}

export type XpGrant = { source: string; sourceKey: string; amount: number };

/** Grants many at once (one statement); returns the XP actually added, leaving users.xp for adjustXp. */
export async function grantXpMany(tx: Tx, userId: string, grants: XpGrant[]) {
  if (!grants.length) return 0;
  const inserted = await tx
    .insert(xpEvents)
    .values(grants.map((g) => ({ userId, ...g })))
    .onConflictDoNothing()
    .returning({ amount: xpEvents.amount });
  return inserted.reduce((sum, r) => sum + r.amount, 0);
}

/** Removes many grants at once (one statement); returns the XP removed, leaving users.xp for adjustXp. */
export async function revokeXpMany(tx: Tx, userId: string, items: { source: string; sourceKey: string }[]) {
  if (!items.length) return 0;
  const bySource = new Map<string, string[]>();
  for (const i of items) bySource.set(i.source, [...(bySource.get(i.source) ?? []), i.sourceKey]);
  const removed = await tx
    .delete(xpEvents)
    .where(and(eq(xpEvents.userId, userId), or(...[...bySource].map(([source, keys]) => and(eq(xpEvents.source, source), inArray(xpEvents.sourceKey, keys))))))
    .returning({ amount: xpEvents.amount });
  return removed.reduce((sum, r) => sum + r.amount, 0);
}

/** Applies a net XP change to the user's total (never below zero). */
export async function adjustXp(tx: Tx, userId: string, delta: number) {
  if (delta) await tx.update(users).set({ xp: sql`greatest(0, ${users.xp} + ${delta})` }).where(eq(users.id, userId));
}
