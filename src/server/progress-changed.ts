import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * Marks progress (XP, achievements, goals) as needing a sync, for data changed outside a server action: the next
 * page load then syncs (see syncProgressIfDue). Server actions need not call this; they always sync.
 */
export async function markProgressChanged(userId: string, tx: Pick<typeof db, "update"> = db) {
  await tx.update(users).set({ progressChangedAt: new Date() }).where(eq(users.id, userId));
}
