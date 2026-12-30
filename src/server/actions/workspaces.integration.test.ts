import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "" }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentUser: async () => (state.db as typeof pg).query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }),
  verifySession: async () => ({ userId: state.userId }),
}));
vi.mock("@/server/today", () => ({
  getTimeZone: async () => "UTC",
  getToday: async () => "2026-12-30",
  requestTime: () => Date.now(),
}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

const pg = drizzle(new PGlite(), { schema });
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("workspaces and multi-tenant isolation", () => {
  const ids = { owner: "", member: "", outsider: "" };

  beforeAll(async () => {
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [owner, member, outsider] = await pg
      .insert(schema.users)
      .values([
        { name: "Owner", email: "owner@example.com", passwordHash: "x", role: "owner" },
        { name: "Member", email: "member@example.com", passwordHash: "x", role: "member" },
        { name: "Outsider", email: "outsider@example.com", passwordHash: "x", role: "member" },
      ])
      .returning();
    ids.owner = owner.id;
    ids.member = member.id;
    ids.outsider = outsider.id;
  });

  it("shares workspace habits and money among members, blocks outsiders, and cleans up on removal", async () => {
    const ws = await import("./workspaces");
    const habits = await import("./habits");
    const habitQueries = await import("@/server/queries/habits");
    const money = await import("./money");
    const moneyQueries = await import("@/server/queries/money");

    // Owner creates Household workspace
    state.userId = ids.owner;
    const created = await ws.createWorkspace({ name: "Household" });
    expect("id" in created && created.id).toBeTruthy();
    const wsId = (created as { id: string }).id;

    // Owner creates an invite; member accepts it
    const inv = await ws.createInvite({ workspaceId: wsId });
    expect("token" in inv && inv.token).toBeTruthy();

    state.userId = ids.member;
    const joined = await ws.acceptWorkspaceInvite((inv as { token: string }).token);
    expect(joined).toEqual({ ok: true, workspaceId: wsId });

    // Outsider cannot switch into the workspace
    state.userId = ids.outsider;
    const denied = await ws.switchWorkspace(wsId);
    expect(denied).toEqual({ error: "You are not a member of that workspace." });

    // Owner creates a shared habit and shared expense
    state.userId = ids.owner;
    await habits.saveHabit(undefined, form({ name: "Water plants", type: "check", freqKind: "daily" }));
    const sharedHabits = await habitQueries.listHabits(ids.owner, wsId);
    expect(sharedHabits.map((h) => h.name)).toEqual(["Water plants"]);

    await moneyQueries.prepareMoney(ids.owner, "2026-12-30", wsId);
    const [acct] = await moneyQueries.listAccounts(ids.owner, wsId);
    const [cat] = await moneyQueries.listCategories(ids.owner, wsId);
    await money.saveTransaction(
      undefined,
      form({ type: "expense", amount: "250", accountId: acct.id, categoryId: cat.id, date: "2026-12-30", note: "Groceries", repeat: "none" }),
    );

    // Member sees the shared habit and transaction, and can check off the habit
    state.userId = ids.member;
    await habits.setHabitValue(sharedHabits[0].id, "2026-12-30", 1);
    const memberHabits = await habitQueries.listHabits(ids.member, wsId);
    expect(memberHabits[0].logs["2026-12-30"]).toBe(1);
    const memberTxns = await moneyQueries.listTransactions(ids.member, {}, wsId);
    expect(memberTxns).toHaveLength(1);
    expect(memberTxns[0].note).toBe("Groceries");

    // Expense split shows owner paid 25000 (+12500 net) and member paid 0 (-12500 net)
    const split = await moneyQueries.workspaceExpenseSplit(wsId, "2026-12");
    expect(split.find((s) => s.userId === ids.owner)?.net).toBe(12500);
    expect(split.find((s) => s.userId === ids.member)?.net).toBe(-12500);

    // Owner can issue a password reset link for member
    state.userId = ids.owner;
    const reset = await ws.createPasswordReset(ids.member);
    expect("token" in reset && reset.token).toBeTruthy();

    // Outsider cannot toggle the shared habit (activeWorkspaceId is null)
    state.userId = ids.outsider;
    await expect(habits.setHabitValue(sharedHabits[0].id, "2026-12-30", 0)).rejects.toThrow(/not found/i);

    // Owner removes member -> member's activeWorkspaceId resets to null
    state.userId = ids.owner;
    await ws.removeWorkspaceMember(wsId, ids.member);
    const memberRow = await pg.query.users.findFirst({ where: eq(schema.users.id, ids.member) });
    expect(memberRow?.activeWorkspaceId).toBeNull();
  });
});
