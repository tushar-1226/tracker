import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// Measures what the dashboard costs the database: statements, and round trips. Each query gets an artificial
// delay; queries sent together overlap, so elapsed time ÷ delay ≈ the number of rounds that wait on each other.
const DELAY = 40;
const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "", statements: [] as string[] }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentUser: async () => (state.db as typeof pg).query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) }),
  verifySession: async () => ({ userId: state.userId }),
}));
vi.mock("@/server/today", () => ({ getTimeZone: async () => "UTC", getToday: async () => "2026-11-20", requestTime: () => Date.now() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

const client = new PGlite();
const pg = drizzle(client, { schema, logger: { logQuery: (q) => void state.statements.push(q) } });

/** Delays every query by DELAY before it runs, like a network round trip. */
function withLatency() {
  const query = client.query.bind(client);
  client.query = (async (...args: Parameters<typeof query>) => {
    await new Promise((r) => setTimeout(r, DELAY));
    return query(...args);
  }) as typeof client.query;
  return () => void (client.query = query);
}

describe("dashboard data loading", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [u] = await pg.insert(schema.users).values({ name: "T", email: "t@example.com", passwordHash: "x" }).returning();
    const userId = (state.userId = u.id);
    const { ensureMoneySetup, listCategories, listAccounts } = await import("@/server/queries/money");
    await ensureMoneySetup(userId);
    const cat = (await listCategories(userId)).find((c) => c.kind === "expense")!;
    const [account] = await listAccounts(userId);
    await pg.insert(schema.budgets).values({ userId, categoryId: cat.id, amount: 30_000_00 });
    const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10));
    await pg.insert(schema.transactions).values(days("2026-11-01", 20).map((date) => ({ userId, type: "expense" as const, amount: 500_00, accountId: account.id, categoryId: cat.id, date })));
    const habits = await pg.insert(schema.habits).values(["Read", "Walk"].map((name) => ({ userId, name, type: "check" as const, startDate: "2026-09-01" }))).returning();
    await pg.insert(schema.habitLogs).values(habits.flatMap((h) => days("2026-09-01", 80).map((date) => ({ userId, habitId: h.id, date, value: 1 }))));
    await pg.insert(schema.workouts).values(days("2026-11-01", 6).map((date) => ({ userId, name: "Lift", date, startedAt: new Date(date), finishedAt: new Date(date) })));
    // First sync, so the measured load is the usual one (progress already up to date).
    const { getProgress } = await import("@/server/progress");
    await getProgress();
  });

  /** Runs a dashboard load and returns its statements and its time in ms. */
  async function load(latency: boolean) {
    const { default: DashboardPage } = await import("@/app/(app)/page");
    state.statements = [];
    const restore = latency ? withLatency() : () => {};
    const start = performance.now();
    try {
      await DashboardPage();
    } finally {
      restore();
    }
    return { statements: [...state.statements], ms: performance.now() - start };
  }

  it("loads in few statements and round trips", async () => {
    await load(false); // warm up module loading
    const base = await load(false);
    const delayed = await load(true);
    // PGlite runs queries one at a time, so subtract its own time to leave the waiting.
    const rounds = Math.round((delayed.ms - base.ms) / DELAY);
    const writes = delayed.statements.filter((q) => /^\s*(insert|update|delete)/i.test(q)).length;
    console.log(`dashboard: ${delayed.statements.length} statements (${writes} writes), ~${rounds} round trips`);
    expect(writes).toBe(0);
    // Before the dashboard reused the progress snapshot's lists: 65 statements, ~7 round trips.
    expect(delayed.statements.length).toBeLessThanOrEqual(33);
    expect(rounds).toBeLessThanOrEqual(6);
  });

  it("summarises the weeks exactly as loading each one separately does", async () => {
    const { getProgress } = await import("@/server/progress");
    const { getPeriodSummaries, getPeriodSummary } = await import("@/server/summary");
    const user = await pg.query.users.findFirst({ where: (u, { eq }) => eq(u.id, state.userId) });
    const weeks: [string, string][] = [
      ["2026-11-16", "2026-11-20"],
      ["2026-11-09", "2026-11-15"],
    ];
    const snapshot = await getProgress();
    const shared = await getPeriodSummaries(state.userId, user!.settings, weeks, snapshot.summaryHistory);
    const separate = await Promise.all(weeks.map(([from, to]) => getPeriodSummary(state.userId, from, to)));
    expect(shared).toEqual(separate);
    expect(shared[0].habits.done).toBeGreaterThan(0);
    expect(shared[0].money.spent).toBe(5 * 500_00);
  });
});
