import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// Amounts above ₹2.15 crore (2^31 paise) used to pass validation and then fail in Postgres, because the
// money columns were `integer`. They are bigint now; this goes through the real actions and queries.
const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "" }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentUser: async () => (state.db as typeof pg).query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }),
  verifySession: async () => ({ userId: state.userId }),
}));
vi.mock("@/server/today", () => ({ getTimeZone: async () => "UTC", getToday: async () => "2026-11-02", requestTime: () => Date.now() }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

const pg = drizzle(new PGlite(), { schema });
const CRORE = 1_00_00_000 * 100; // ₹1 crore in paise
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("money amounts above ₹2.15 crore", () => {
  beforeAll(async () => {
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [u] = await pg.insert(schema.users).values({ name: "T", email: "t@example.com", passwordHash: "x" }).returning();
    state.userId = u.id;
  });

  it("saves and adds up large accounts, transactions, budgets and goals", async () => {
    const money = await import("./money");
    const q = await import("@/server/queries/money");
    const userId = state.userId;

    expect(await money.saveAccount(undefined, form({ name: "Bank", type: "bank", balance: "3,00,00,000" }))).toEqual({ ok: true });
    expect(await money.saveAccount(undefined, form({ name: "Home loan", type: "loan", balance: "5,00,00,000" }))).toEqual({ ok: true });
    await q.ensureMoneySetup(userId);
    const [bank, loan] = await Promise.all(["Bank", "Home loan"].map((name) => pg.query.accounts.findFirst({ where: (a, { and, eq }) => and(eq(a.userId, userId), eq(a.name, name)) })));
    const expense = (await q.listCategories(userId)).find((c) => c.kind === "expense")!;

    const saved = await money.saveTransaction(undefined, form({ type: "expense", amount: "2,50,00,000", accountId: bank!.id, categoryId: expense.id, date: "2026-11-01" }));
    expect(saved?.errors).toBeUndefined();
    await money.setBudget(expense.id, "2,50,00,000");
    expect(await money.saveGoal(undefined, form({ name: "Villa", target: "10,00,00,000" }))).toEqual({ ok: true });
    const goal = await pg.query.savingsGoals.findFirst({ where: (g, { eq }) => eq(g.userId, userId) });
    await money.contributeToGoal(goal!.id, "3,00,00,000", 1, "2026-11-02");

    const balances = Object.fromEntries((await q.listAccounts(userId)).map((a) => [a.name, a.balance]));
    expect(balances["Bank"]).toBe(3 * CRORE - 2.5 * CRORE);
    expect(balances["Home loan"]).toBe(-5 * CRORE);
    expect(loan!.openingBalance).toBe(-5 * CRORE);
    expect(await q.spentOn(userId, "2026-11-01")).toBe(2.5 * CRORE);
    expect(await q.categorySpend(userId, "2026-11")).toEqual([{ categoryId: expense.id, total: 2.5 * CRORE }]);
    const [budget] = await pg.select().from(schema.budgets).where(eq(schema.budgets.userId, userId));
    expect(budget.amount).toBe(2.5 * CRORE);
    const [contribution] = await pg.select().from(schema.goalContributions).where(eq(schema.goalContributions.goalId, goal!.id));
    expect([goal!.target, contribution.amount]).toEqual([10 * CRORE, 3 * CRORE]);
  });
});
