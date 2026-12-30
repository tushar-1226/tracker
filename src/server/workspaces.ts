import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invites, passwordResets, users, workspaceMembers, workspaces, type WorkspaceRole } from "@/db/schema";

export type WorkspaceSummary = {
  id: string;
  name: string;
  icon: string;
  role: WorkspaceRole;
  memberCount: number;
};

/** Returns all workspaces the user belongs to, along with their role and member count. */
export async function getUserWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  const memberships = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      icon: workspaces.icon,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId));

  if (!memberships.length) return [];

  const allMembers = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers);

  const counts = new Map<string, number>();
  for (const m of allMembers) counts.set(m.workspaceId, (counts.get(m.workspaceId) ?? 0) + 1);

  return memberships.map((m) => ({
    ...m,
    memberCount: counts.get(m.id) ?? 1,
  }));
}

/** Verifies that `userId` is a member of `workspaceId`, returning their role or null. */
export async function getWorkspaceRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
  const row = await db.query.workspaceMembers.findFirst({
    where: and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
    columns: { role: true },
  });
  return row?.role ?? null;
}

/** Resolves the user's active workspace only if they are still a member of it; otherwise null (Personal). */
export async function resolveActiveWorkspaceId(userId: string, activeWorkspaceId: string | null | undefined): Promise<string | null> {
  if (!activeWorkspaceId) return null;
  const role = await getWorkspaceRole(userId, activeWorkspaceId);
  return role ? activeWorkspaceId : null;
}

/** Lists members and pending invites for a workspace (for Settings). */
export async function getWorkspaceDetails(userId: string, workspaceId: string) {
  const role = await getWorkspaceRole(userId, workspaceId);
  if (!role) return null;

  const [members, pendingInvites] = await Promise.all([
    db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.joinedAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId)),
    role === "owner" || role === "admin"
      ? db
          .select({
            id: invites.id,
            token: invites.token,
            email: invites.email,
            workspaceRole: invites.workspaceRole,
            expiresAt: invites.expiresAt,
          })
          .from(invites)
          .where(and(eq(invites.workspaceId, workspaceId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
      : Promise.resolve([]),
  ]);

  return { role, members, pendingInvites };
}

/** Lists pending app-wide (non-workspace) invites created by the owner. */
export async function getPendingAppInvites(userId: string) {
  return db
    .select({
      id: invites.id,
      token: invites.token,
      email: invites.email,
      expiresAt: invites.expiresAt,
    })
    .from(invites)
    .where(and(eq(invites.invitedBy, userId), isNull(invites.workspaceId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
}

/** Looks up a valid, unaccepted invite by token (safe for login page preview). */
export async function getInvitePreview(token: string) {
  const row = await db
    .select({
      id: invites.id,
      email: invites.email,
      workspaceId: invites.workspaceId,
      workspaceRole: invites.workspaceRole,
      workspaceName: workspaces.name,
    })
    .from(invites)
    .leftJoin(workspaces, eq(workspaces.id, invites.workspaceId))
    .where(and(eq(invites.token, token), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return row[0] ?? null;
}

/** Lists all user accounts (owner-only, for password recovery links). */
export async function listAppUsers() {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users);
}

/** Looks up a valid, unused password reset link. */
export async function getPasswordResetPreview(token: string) {
  const row = await db
    .select({ id: passwordResets.id, email: users.email, name: users.name })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(and(eq(passwordResets.token, token), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  return row[0] ?? null;
}
