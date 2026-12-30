import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { SESSION_COOKIE, decrypt } from "./jwt";

/**
 * Reads the session cookie and checks it against the database, once per request. A cookie is `stale`
 * when it is correctly signed but no longer valid: the password changed after it was issued, or the
 * user is gone.
 */
const loadSession = cache(async () => {
  const session = await decrypt((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session?.userId) return { user: null, stale: false };
  const row = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
    columns: { id: true, name: true, email: true, role: true, activeWorkspaceId: true, settings: true, xp: true, createdAt: true, sessionVersion: true, progressSyncedAt: true, progressChangedAt: true },
  });
  if (!row || row.sessionVersion !== (session.v ?? 0)) return { user: null, stale: true };
  const { id, name, email, role, activeWorkspaceId, settings, xp, createdAt, progressSyncedAt, progressChangedAt } = row;
  return { user: { id, name, email, role, activeWorkspaceId, settings, xp, createdAt, progressSyncedAt, progressChangedAt }, stale: false };
});

async function requireUser() {
  const { user, stale } = await loadSession();
  // The proxy only checks the signature, so it would bounce a stale cookie from /login straight back
  // here, forever. /api/session/clear deletes it first.
  if (!user) redirect(stale ? "/api/session/clear" : "/login");
  return user;
}

/** Verifies the session; redirects to /login when there is none, or clears it when revoked. */
export async function verifySession() {
  return { userId: (await requireUser()).id };
}

export const getCurrentUser = requireUser;

/** For route handlers, which answer 401 instead of redirecting: the signed-in user's id, or null. */
export async function sessionUserId() {
  return (await loadSession()).user?.id ?? null;
}
