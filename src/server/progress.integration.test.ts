import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// The progress snapshot runs on page loads, so its cost is counted here in SQL statements: each one is a round trip
// to the database, which is what makes a distant database slow. Before this was optimised, a page load with nothing
// changed sent 59 statements (33 writes, one after another) for this data, and the first sync 105.
const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "", today: "2026-11-20", action: false, statements: [] as string[] }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentUser: async () => (state.db as typeof pg).query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }),
  verifySession: async () => ({ userId: state.userId }),
}));
vi.mock("@/server/today", () => ({ getTimeZone: async () => "UTC", getToday: async () => state.today, requestTime: () => Date.now() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(state.action ? { "next-action": "abc123" } : {}) }));

const client = new PGlite();
const pg = drizzle(client, { schema, logger: { logQuery: (q) => void state.statements.push(q) } });

/** Moves the pinned clock on a minute, so "changed after the last sync" can be told apart. */
const tick = () => vi.setSystemTime(new Date(Date.now() + 60_000));
const isWrite = (q: string) => /^\s*(insert|update|delete)/i.test(q);
/** Runs fn and returns the SQL statements it sent, minus the mocked session lookup. */
async function statementsOf(fn: () => Promise<unknown>) {
  state.statements = [];
  await fn();
  return state.statements.filter((q) => !/^select .* from "users" .*limit/i.test(q) || isWrite(q));
}
async function xpState() {
  const u = await pg.query.users.findFirst({ where: eq(schema.users.id, state.userId) });
  const events = await client.query<{ source: string; n: number; xp: number }>("select source, count(*)::int n, sum(amount)::int xp from xp_events group by source order by source");
  const tiers = await client.query<{ n: number }>("select count(*)::int n from achievements_unlocked");
  return { xp: u!.xp, events: events.rows, tiers: tiers.rows[0].n };
}

describe("progress sync", () => {
  let expenseCat = "";
  let accountId = "";

  beforeAll(async () => {
    // build() reads the clock, so pin it (only Date: PGlite needs real timers).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [u] = await pg.insert(schema.users).values({ name: "T", email: "t@example.com", passwordHash: "x" }).returning();
    const userId = (state.userId = u.id);

    // Money: a budget, an expense on every day this month and last, so budget-day XP applies to 19 days.
    const { ensureMoneySetup, listCategories, listAccounts } = await import("@/server/queries/money");
    await ensureMoneySetup(userId);
    expenseCat = (await listCategories(userId)).find((c) => c.kind === "expense")!.id;
    accountId = (await listAccounts(userId))[0].id;
    await pg.insert(schema.budgets).values({ userId, categoryId: expenseCat, amount: 30_000_00 });
    const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10));
    await pg.insert(schema.transactions).values(
      [...days("2026-10-01", 31), ...days("2026-11-01", 19)].map((date) => ({ userId, type: "expense" as const, amount: 500_00, accountId, categoryId: expenseCat, date })),
    );
    // Habits checked daily for ~80 days, a journal, finished workouts: enough to reach several achievement tiers.
    const habits = await pg
      .insert(schema.habits)
      .values(["Read", "Walk"].map((name) => ({ userId, name, type: "check" as const, startDate: "2026-09-01" })))
      .returning();
    const habitDays = days("2026-09-01", 80);
    await pg.insert(schema.habitLogs).values(habits.flatMap((h) => habitDays.map((date) => ({ userId, habitId: h.id, date, value: 1 }))));
    await pg.insert(schema.journalEntries).values(days("2026-10-20", 31).map((date) => ({ userId, date, mood: 4 })));
    await pg.insert(schema.workouts).values(days("2026-10-01", 12).map((date) => ({ userId, name: "Lift", date, startedAt: new Date(date), finishedAt: new Date(date) })));
  });

  it("grants the same XP as before, in a few batched statements, and writes nothing when nothing changed", async () => {
    const { getProgress } = await import("@/server/progress");
    const first = await statementsOf(() => getProgress());
    console.log("first", first.length, first.filter(isWrite).length, JSON.stringify(await xpState()));
    // Same outcome as the old one-statement-per-item sync on this data.
    expect(await xpState()).toEqual({
      xp: 940,
      events: [
        { source: "achievement", n: 15, xp: 600 },
        { source: "budget-day", n: 19, xp: 190 },
        { source: "budget-month", n: 1, xp: 150 },
      ],
      tiers: 15,
    });
    expect(first.filter(isWrite).length).toBeLessThanOrEqual(5); // tiers, XP events, user XP, synced-at (was 85)

    const steady = await statementsOf(() => getProgress());
    console.log("steady", steady.length, steady.filter(isWrite).length);
    expect(steady.filter(isWrite)).toEqual([]); // was 33
    expect(steady.length).toBeLessThanOrEqual(26); // the snapshot's reads
    expect((await xpState()).xp).toBe(940);
  });

  it("lets the layout skip the snapshot until something can have changed", async () => {
    const { syncProgressIfDue } = await import("@/server/progress");
    const { markProgressChanged } = await import("@/server/progress-changed");

    expect(await statementsOf(() => syncProgressIfDue())).toEqual([]); // synced today, nothing changed

    state.action = true; // a server action (mutation) re-rendering the layout
    expect((await statementsOf(() => syncProgressIfDue())).length).toBeGreaterThan(10);
    state.action = false;

    tick();
    await markProgressChanged(state.userId); // e.g. "Mark done" from a notification
    tick();
    expect((await statementsOf(() => syncProgressIfDue())).length).toBeGreaterThan(10);
    expect(await statementsOf(() => syncProgressIfDue())).toEqual([]);
  });

  it("syncs on a new day, and revokes budget XP for a day that went over", async () => {
    const { syncProgressIfDue } = await import("@/server/progress");
    state.today = "2026-11-21"; // the 20th is now finished, and had no spending: within budget
    vi.setSystemTime(new Date("2026-11-21T12:00:00Z"));
    await syncProgressIfDue();
    expect((await xpState()).xp).toBe(950);

    await pg.insert(schema.transactions).values({ userId: state.userId, type: "expense", amount: 5_000_00, accountId, categoryId: expenseCat, date: "2026-11-05" });
    state.action = true;
    const writes = (await statementsOf(() => syncProgressIfDue())).filter(isWrite);
    state.action = false;
    expect(writes.length).toBeLessThanOrEqual(3);
    const after = await xpState();
    expect(after.xp).toBe(940);
    expect(after.events.find((e) => e.source === "budget-day")).toEqual({ source: "budget-day", n: 19, xp: 190 });
  });
});
