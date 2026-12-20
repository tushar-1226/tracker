import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";

// Runs the real migration and the real queries on an in-process Postgres (PGlite),
// so dialect problems show up in CI instead of on the first deploy.
const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "" }));

vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentUser: async () => (state.db as typeof pg).query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }),
  verifySession: async () => ({ userId: state.userId }),
}));
vi.mock("@/server/today", () => ({
  getTimeZone: async () => "UTC",
  getToday: async () => "2026-11-02",
  requestTime: () => Date.now(),
}));

const pg = drizzle(new PGlite(), { schema });

describe("postgres", () => {
  beforeAll(async () => {
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [u] = await pg.insert(schema.users).values({ name: "T", email: "t@example.com", passwordHash: "x" }).returning();
    state.userId = u.id;
  });

  it("applies the migration with working defaults", async () => {
    const u = await pg.query.users.findFirst();
    expect(u?.settings).toEqual({});
    expect(u?.createdAt).toBeInstanceOf(Date);
    expect(await pg.query.users.findFirst().then(() => true)).toBe(true);
  });

  it("runs the money queries and aggregates", async () => {
    const m = await import("@/server/queries/money");
    await m.ensureMoneySetup(state.userId);
    const accounts = await m.listAccounts(state.userId);
    const categories = await m.listCategories(state.userId);
    expect(accounts.length).toBeGreaterThan(0);
    const expense = categories.find((c) => c.kind === "expense")!;
    const accountId = accounts[0].id;
    await pg.insert(schema.transactions).values([
      { userId: state.userId, type: "expense", amount: 250_00, accountId, categoryId: expense.id, date: "2026-11-01", note: "Chai Tea" },
      { userId: state.userId, type: "expense", amount: 100_00, accountId, categoryId: expense.id, date: "2026-11-02" },
      { userId: state.userId, type: "income", amount: 5_000_00, accountId, date: "2026-10-30" },
    ]);

    const monthly = await m.monthlyTotals(state.userId, "2026-10", "2026-11");
    expect(JSON.stringify(monthly)).toContain("35000");
    expect(await m.categorySpend(state.userId, "2026-11")).toEqual([{ categoryId: expense.id, total: 350_00 }]);
    expect(await m.dailyExpenses(state.userId, "2026-11")).toHaveLength(2);
    expect(await m.spentOn(state.userId, "2026-11-01")).toBe(250_00);
    await m.netWorthSeries(state.userId, 0, "2026-10", "2026-11");
    // case-insensitive search, like SQLite's
    expect(await m.listTransactions(state.userId, { q: "chai" })).toHaveLength(1);

    const { getPeriodSummary } = await import("@/server/summary");
    const s = await getPeriodSummary(state.userId, "2026-11-01", "2026-11-30");
    expect(JSON.stringify(s)).toContain("35000");
  });

  it("runs the gym, notes, books and learning queries", async () => {
    const gym = await import("@/server/queries/gym");
    await gym.ensureGymSetup(state.userId);
    expect((await gym.listExercises(state.userId)).length).toBeGreaterThan(10);
    await gym.listTemplates(state.userId);
    await gym.listDatedSets(state.userId);
    await pg.insert(schema.notes).values({ userId: state.userId, title: "Groceries", text: "Milk and EGGS", tags: ["home"] });
    const { listNotes } = await import("@/server/queries/notes");
    expect(await listNotes(state.userId, { q: "eggs" })).toHaveLength(1);
    const { listBooks } = await import("@/server/queries/books");
    await listBooks(state.userId);
    const { listSessions, listSkills } = await import("@/server/queries/learning");
    await listSkills(state.userId);
    await listSessions(state.userId);
  });

  it("grants and revokes XP idempotently", async () => {
    const { grantXp, revokeXp } = await import("@/server/xp");
    const xp = async () => (await pg.query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }))!.xp;
    const before = await xp();
    await db.transaction(async (tx) => {
      await grantXp(tx, state.userId, "test", "k", 40);
      await grantXp(tx, state.userId, "test", "k", 40);
    });
    expect(await xp()).toBe(before + 40);
    await db.transaction((tx) => revokeXp(tx, state.userId, "test", "k"));
    expect(await xp()).toBe(before);
    await db.transaction((tx) => revokeXp(tx, state.userId, "test", "missing").then(() => revokeXp(tx, state.userId, "test", "k")));
    expect(await xp()).toBe(before);
  });

  it("builds the progress snapshot", async () => {
    const { getProgress } = await import("@/server/progress");
    const snapshot = await getProgress();
    expect(snapshot.user.id).toBe(state.userId);
  });

  it("exports and re-imports every table", async () => {
    const { exportUserData, importUserData } = await import("@/server/data-transfer");
    const first = JSON.parse(JSON.stringify(await exportUserData(state.userId)));
    expect(first.tables.transactions).toHaveLength(3);
    await importUserData(state.userId, first);
    const second = JSON.parse(JSON.stringify(await exportUserData(state.userId)));
    expect(second.tables).toEqual(first.tables);
  });

  it("round-trips JSON columns and settings through validation", async () => {
    const { exportUserData, importUserData } = await import("@/server/data-transfer");
    const userId = state.userId;
    const [habit] = await pg
      .insert(schema.habits)
      .values({ userId, name: "Stretch", type: "duration", target: 10, unit: "min", startDate: "2026-10-01", frequency: { kind: "weekdays", days: [1, 3] } })
      .returning();
    const [ex] = await pg.insert(schema.exercises).values({ userId, name: "Deadlift", muscle: "back" }).returning();
    await pg.insert(schema.workoutTemplates).values({ userId, name: "Import check", items: [{ exerciseId: ex.id, sets: 3 }] });
    await pg.insert(schema.notes).values({ userId, title: "Ideas", content: { type: "doc", content: [] }, text: "", tags: ["work"] });
    await pg.insert(schema.reminders).values({ userId, kind: "habit", refId: habit.id, title: "Stretch", time: "07:15", days: [1, 3], url: `/habits/${habit.id}` });
    await pg.insert(schema.goals).values({ userId, title: "Streak", metric: { type: "habit_streak", habitId: habit.id }, target: 30, deadline: "2026-12-31" });
    const place = { name: "Pune", lat: 18.52, lon: 73.85, tz: "Asia/Kolkata" };
    await pg
      .update(schema.users)
      .set({ settings: { currency: "INR", units: "kg", weekStartsOn: 1, birth: { date: "1995-04-01", time: "06:30", place }, currentPlace: place } })
      .where(eq(schema.users.id, userId));

    const first = JSON.parse(JSON.stringify(await exportUserData(userId)));
    await importUserData(userId, first);
    const second = JSON.parse(JSON.stringify(await exportUserData(userId)));
    expect(second).toEqual({ ...first, exportedAt: second.exportedAt });
    expect(second.tables.workout_templates.find((x: { name: string }) => x.name === "Import check").items).toEqual([{ exerciseId: ex.id, sets: 3 }]);
  });

  it("refuses a bad file before deleting anything", async () => {
    const { exportUserData, importUserData } = await import("@/server/data-transfer");
    const before = JSON.parse(JSON.stringify(await exportUserData(state.userId)));
    const bad = structuredClone(before);
    bad.tables.transactions.push({ ...bad.tables.transactions[0], id: "new", accountId: "someone-elses-account" });
    await expect(importUserData(state.userId, bad)).rejects.toThrow(/isn’t among this file’s accounts/);
    const after = JSON.parse(JSON.stringify(await exportUserData(state.userId)));
    expect(after.tables).toEqual(before.tables);
  });
});
