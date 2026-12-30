import "server-only";
import { eq } from "drizzle-orm";
import type { TxnDraft } from "@/components/money/money-context";
import { db } from "@/db";
import { users, workspaceMembers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { listAccounts, listCategories, prepareMoney } from "./money";
import { getToday } from "@/server/today";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

/** Shared setup for every money/budget page. */
export async function loadMoneyBase() {
  const user = await getCurrentUser();
  const [today, workspaceId] = await Promise.all([
    getToday(),
    resolveActiveWorkspaceId(user.id, user.activeWorkspaceId),
  ]);
  await prepareMoney(user.id, today, workspaceId);
  const [accounts, categories, members] = await Promise.all([
    listAccounts(user.id, workspaceId),
    listCategories(user.id, workspaceId),
    workspaceId
      ? db
          .select({ id: users.id, name: users.name })
          .from(workspaceMembers)
          .innerJoin(users, eq(users.id, workspaceMembers.userId))
          .where(eq(workspaceMembers.workspaceId, workspaceId))
      : Promise.resolve([]),
  ]);
  return {
    user,
    workspaceId,
    today,
    accounts,
    currency: user.settings.currency ?? "INR",
    providerProps: {
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        balance: a.balance,
        openingBalance: a.openingBalance,
        archived: a.archivedAt !== null,
      })),
      categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind, icon: c.icon })),
      members,
      currentUserId: user.id,
      currency: user.settings.currency ?? "INR",
      today,
    },
  };
}

/** `?add=expense|income|transfer` opens the add dialog (used by the command palette). */
export function draftFromParam(add: unknown): TxnDraft | undefined {
  return add === "expense" || add === "income" || add === "transfer" ? { type: add } : undefined;
}
