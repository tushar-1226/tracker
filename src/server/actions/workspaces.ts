"use server";

import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { invites, passwordResets, users, workspaceMembers, workspaces, WORKSPACE_ROLES } from "@/db/schema";
import { getCurrentUser, verifySession } from "@/lib/auth/dal";
import { getWorkspaceRole } from "@/server/workspaces";

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Workspace name is required").max(40),
  icon: z.string().trim().min(1).max(32).default("users"),
});

export async function createWorkspace(input: { name: string; icon?: string }) {
  const { userId } = await verifySession();
  const parsed = createWorkspaceSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid workspace" };

  const wsId = await db.transaction(async (tx) => {
    const [ws] = await tx
      .insert(workspaces)
      .values({ name: parsed.data.name, icon: parsed.data.icon, createdBy: userId })
      .returning({ id: workspaces.id });
    await tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId, role: "owner" });
    await tx.update(users).set({ activeWorkspaceId: ws.id }).where(eq(users.id, userId));
    return ws.id;
  });

  revalidatePath("/", "layout");
  return { id: wsId };
}

export async function switchWorkspace(workspaceId: string | null) {
  const { userId } = await verifySession();
  if (workspaceId !== null) {
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!role) return { error: "You are not a member of that workspace." };
  }
  await db.update(users).set({ activeWorkspaceId: workspaceId }).where(eq(users.id, userId));
  revalidatePath("/", "layout");
  return { ok: true };
}

const createInviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()).optional().or(z.literal("")),
  workspaceId: z.string().trim().optional().nullable(),
  workspaceRole: z.enum(WORKSPACE_ROLES).default("member"),
});

export async function createInvite(input: { email?: string; workspaceId?: string | null; workspaceRole?: "owner" | "admin" | "member" }) {
  const user = await getCurrentUser();
  const parsed = createInviteSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid invite details." };

  const workspaceId = parsed.data.workspaceId || null;
  if (workspaceId) {
    const role = await getWorkspaceRole(user.id, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return { error: "Only workspace owners or admins can invite members." };
    }
  } else if (user.role !== "owner") {
    return { error: "Only the app owner can create app-wide invites." };
  }

  const token = randomBytes(18).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const roleToGrant = parsed.data.workspaceRole === "owner" ? "admin" : parsed.data.workspaceRole;

  await db.insert(invites).values({
    token,
    email: parsed.data.email ? parsed.data.email : null,
    workspaceId,
    workspaceRole: roleToGrant,
    invitedBy: user.id,
    expiresAt,
  });

  revalidatePath("/settings");
  return { token };
}

export async function revokeInvite(inviteId: string) {
  const { userId } = await verifySession();
  await db.delete(invites).where(and(eq(invites.id, inviteId), eq(invites.invitedBy, userId)));
  revalidatePath("/settings");
  return { ok: true };
}

export async function acceptWorkspaceInvite(token: string) {
  const user = await getCurrentUser();
  const inv = await db.query.invites.findFirst({
    where: and(eq(invites.token, token.trim()), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())),
  });
  if (!inv) return { error: "This invite link is invalid or has expired." };
  if (inv.email && inv.email.toLowerCase() !== user.email.toLowerCase()) {
    return { error: "This invite was issued for a different email address." };
  }
  if (!inv.workspaceId) return { error: "This invite is only for creating a new account." };

  const wsId = inv.workspaceId;
  await db.transaction(async (tx) => {
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId: wsId, userId: user.id, role: inv.workspaceRole })
      .onConflictDoNothing();
    await tx
      .update(invites)
      .set({ acceptedAt: new Date(), acceptedBy: user.id })
      .where(and(eq(invites.id, inv.id), eq(invites.invitedBy, inv.invitedBy)));
    await tx.update(users).set({ activeWorkspaceId: wsId }).where(eq(users.id, user.id));
  });

  revalidatePath("/", "layout");
  return { ok: true, workspaceId: wsId };
}

export async function leaveWorkspace(workspaceId: string) {
  const user = await getCurrentUser();
  const role = await getWorkspaceRole(user.id, workspaceId);
  if (!role) return { error: "Not a member." };
  if (role === "owner") return { error: "Workspace owner cannot leave without deleting the workspace." };

  await db.transaction(async (tx) => {
    await tx
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, user.id)));
    if (user.activeWorkspaceId === workspaceId) {
      await tx.update(users).set({ activeWorkspaceId: null }).where(eq(users.id, user.id));
    }
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function renameWorkspace(workspaceId: string, name: string) {
  const { userId } = await verifySession();
  const role = await getWorkspaceRole(userId, workspaceId);
  if (role !== "owner" && role !== "admin") return { error: "Only owners or admins can rename this workspace." };
  const clean = name.trim();
  if (!clean || clean.length > 40) return { error: "Name must be 1–40 characters." };
  await db.update(workspaces).set({ name: clean }).where(eq(workspaces.id, workspaceId));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateMemberRole(workspaceId: string, targetUserId: string, nextRole: "admin" | "member") {
  const { userId } = await verifySession();
  const role = await getWorkspaceRole(userId, workspaceId);
  if (role !== "owner") return { error: "Only the workspace owner can change roles." };
  if (targetUserId === userId) return { error: "You cannot change your own owner role." };
  await db
    .update(workspaceMembers)
    .set({ role: nextRole })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, targetUserId)));
  revalidatePath("/settings");
  return { ok: true };
}

export async function removeWorkspaceMember(workspaceId: string, targetUserId: string) {
  const { userId } = await verifySession();
  const role = await getWorkspaceRole(userId, workspaceId);
  if (role !== "owner" && role !== "admin") return { error: "Only owners or admins can remove members." };
  if (targetUserId === userId) return { error: "Use Leave workspace instead." };
  const targetRole = await getWorkspaceRole(targetUserId, workspaceId);
  if (!targetRole || targetRole === "owner") return { error: "Cannot remove the workspace owner." };
  if (role === "admin" && targetRole === "admin") return { error: "Admins cannot remove other admins." };

  await db.transaction(async (tx) => {
    await tx
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, targetUserId)));
    await tx
      .update(users)
      .set({ activeWorkspaceId: null })
      .where(and(eq(users.id, targetUserId), eq(users.activeWorkspaceId, workspaceId)));
  });

  revalidatePath("/settings");
  return { ok: true };
}

export async function deleteWorkspace(workspaceId: string) {
  const { userId } = await verifySession();
  const role = await getWorkspaceRole(userId, workspaceId);
  if (role !== "owner") return { error: "Only the workspace owner can delete it." };

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ activeWorkspaceId: null })
      .where(eq(users.activeWorkspaceId, workspaceId));
    await tx.delete(workspaces).where(and(eq(workspaces.id, workspaceId), eq(workspaces.createdBy, userId)));
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createPasswordReset(targetUserId: string) {
  const user = await getCurrentUser();
  if (user.role !== "owner") return { error: "Only the app owner can issue reset links." };
  const target = await db.query.users.findFirst({ where: eq(users.id, targetUserId), columns: { id: true } });
  if (!target) return { error: "User not found." };
  const token = randomBytes(18).toString("base64url");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await db.insert(passwordResets).values({
    token,
    userId: targetUserId,
    createdBy: user.id,
    expiresAt,
  });
  return { token };
}
