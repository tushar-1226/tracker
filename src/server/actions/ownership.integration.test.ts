import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// Two users on a real (in-process) Postgres. Every action that writes by id must refuse the other
// user's ids and leave their rows alone, and still work for the owner.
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
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

const pg = drizzle(new PGlite(), { schema });
const s = schema;
const ids = { a: "", b: "", habit: "", book: "", workout: "", exercise: "", rule: "", goal: "", skill: "" };

const as = (who: "a" | "b") => void (state.userId = ids[who]);
/** Runs an action; a redirect (which throws) counts as success. */
const run = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (!String((e as { digest?: string }).digest ?? "").startsWith("NEXT_REDIRECT")) throw e;
  }
};
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/** A's rows, read straight from the database. */
async function snapshot() {
  const [habit, logs, book, reading, workout, sets, rule, goal, contributions, skill] = await Promise.all([
    pg.query.habits.findFirst({ where: eq(s.habits.id, ids.habit) }),
    pg.select().from(s.habitLogs).where(eq(s.habitLogs.habitId, ids.habit)),
    pg.query.books.findFirst({ where: eq(s.books.id, ids.book) }),
    pg.select().from(s.readingLogs).where(eq(s.readingLogs.bookId, ids.book)),
    pg.query.workouts.findFirst({ where: eq(s.workouts.id, ids.workout) }),
    pg.select().from(s.workoutSets).where(eq(s.workoutSets.workoutId, ids.workout)),
    pg.query.recurringRules.findFirst({ where: eq(s.recurringRules.id, ids.rule) }),
    pg.query.savingsGoals.findFirst({ where: eq(s.savingsGoals.id, ids.goal) }),
    pg.select().from(s.goalContributions).where(eq(s.goalContributions.goalId, ids.goal)),
    pg.query.skills.findFirst({ where: eq(s.skills.id, ids.skill) }),
  ]);
  return { habit, logs, book, reading, workout, sets, rule, goal, contributions, skill };
}

describe("writes are scoped to the signed-in user", () => {
  beforeAll(async () => {
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [a, b] = await pg
      .insert(s.users)
      .values([
        { name: "A", email: "a@example.com", passwordHash: "x" },
        { name: "B", email: "b@example.com", passwordHash: "x" },
      ])
      .returning();
    ids.a = a.id;
    ids.b = b.id;

    const userId = a.id;
    const [habit] = await pg.insert(s.habits).values({ userId, name: "Read", type: "check", startDate: "2026-10-01" }).returning();
    await pg.insert(s.habitLogs).values({ userId, habitId: habit.id, date: "2026-11-01", value: 1 });
    const [book] = await pg.insert(s.books).values({ userId, title: "Dune", totalPages: 400, status: "reading" }).returning();
    await pg.insert(s.readingLogs).values({ userId, bookId: book.id, date: "2026-11-02", pages: 20 });
    const [exercise] = await pg.insert(s.exercises).values({ userId, name: "Squat", muscle: "legs" }).returning();
    const [workout] = await pg.insert(s.workouts).values({ userId, name: "Legs", date: "2026-11-02", startedAt: new Date() }).returning();
    await pg.insert(s.workoutSets).values({ userId, workoutId: workout.id, exerciseId: exercise.id, position: 0, setIndex: 0, reps: 5, weight: 100, done: true });
    const [account] = await pg.insert(s.accounts).values({ userId, name: "Bank" }).returning();
    const [rule] = await pg
      .insert(s.recurringRules)
      .values({ userId, type: "expense", amount: 500_00, accountId: account.id, every: "monthly", startDate: "2026-11-15", nextDate: "2026-11-15" })
      .returning();
    const [goal] = await pg.insert(s.savingsGoals).values({ userId, name: "Laptop", target: 1_000_00 }).returning();
    const [skill] = await pg.insert(s.skills).values({ userId, name: "Piano" }).returning();
    Object.assign(ids, { habit: habit.id, book: book.id, workout: workout.id, exercise: exercise.id, rule: rule.id, goal: goal.id, skill: skill.id });
  });

  it("refuses another user's ids and changes nothing", async () => {
    const habits = await import("./habits");
    const books = await import("./books");
    const gym = await import("./gym");
    const money = await import("./money");
    const learning = await import("./learning");
    const before = await snapshot();

    as("b");
    const attempts: [string, () => Promise<unknown>][] = [
      ["saveHabit", () => habits.saveHabit(undefined, form({ id: ids.habit, name: "Hijacked", type: "check", freqKind: "daily" }))],
      ["setHabitValue", () => habits.setHabitValue(ids.habit, "2026-11-01", 0)],
      ["setHabitArchived", () => habits.setHabitArchived(ids.habit, true)],
      ["deleteHabit", () => habits.deleteHabit(ids.habit)],
      ["setBookStatus", () => books.setBookStatus(ids.book, "finished")],
      ["updateBook", () => books.updateBook(ids.book, { title: "Hijacked" })],
      ["logReading", () => books.logReading(ids.book, "add", 5)],
      ["deleteBook", () => books.deleteBook(ids.book)],
      ["saveWorkout", () => gym.saveWorkout(ids.workout, { name: "Hijacked", note: null, date: "2026-11-02", exercises: [] })],
      ["finishWorkout", () => gym.finishWorkout(ids.workout)],
      ["deleteWorkout", () => gym.deleteWorkout(ids.workout)],
      ["contributeToGoal", () => money.contributeToGoal(ids.goal, "2000", 1, "2026-11-02")],
      ["saveSkill", () => learning.saveSkill(undefined, form({ id: ids.skill, name: "Hijacked" }))],
      ["archiveSkill", () => learning.archiveSkill(ids.skill)],
    ];
    for (const [name, attempt] of attempts) {
      await expect(attempt(), name).rejects.toThrow(/not found/i);
    }
    // These two return quietly instead of throwing.
    await money.setRecurringActive(ids.rule, false);
    await money.deleteRecurring(ids.rule);

    expect(await snapshot()).toEqual(before);
  });

  it("still lets the owner change and delete their own rows", async () => {
    const habits = await import("./habits");
    const books = await import("./books");
    const gym = await import("./gym");
    const money = await import("./money");
    const learning = await import("./learning");
    as("a");

    await habits.saveHabit(undefined, form({ id: ids.habit, name: "Read more", type: "check", freqKind: "daily" }));
    await habits.setHabitValue(ids.habit, "2026-11-01", 0);
    await habits.setHabitArchived(ids.habit, true);
    await books.updateBook(ids.book, { title: "Dune Messiah" });
    await books.logReading(ids.book, "add", 5);
    await books.setBookStatus(ids.book, "finished");
    await gym.saveWorkout(ids.workout, {
      name: "Heavy legs",
      note: null,
      date: "2026-11-02",
      exercises: [{ exerciseId: ids.exercise, sets: [{ reps: 3, weight: 120, distance: null, durationSec: null, done: true }] }],
    });
    await gym.finishWorkout(ids.workout);
    await money.setRecurringActive(ids.rule, false);
    await money.contributeToGoal(ids.goal, "2000", 1, "2026-11-02");
    await learning.saveSkill(undefined, form({ id: ids.skill, name: "Guitar" }));
    await learning.archiveSkill(ids.skill);

    const after = await snapshot();
    expect(after.habit?.name).toBe("Read more");
    expect(after.habit?.archivedAt).toBeInstanceOf(Date);
    expect(after.logs).toHaveLength(0);
    expect(after.book?.title).toBe("Dune Messiah");
    expect(after.book?.status).toBe("finished");
    expect(after.reading[0].pages).toBe(25);
    expect(after.workout?.name).toBe("Heavy legs");
    expect(after.workout?.finishedAt).toBeInstanceOf(Date);
    expect(after.sets.map((x) => x.reps)).toEqual([3]);
    expect(after.rule?.active).toBe(false);
    expect(after.goal?.completedAt).toBeInstanceOf(Date);
    expect(after.skill?.name).toBe("Guitar");
    expect(after.skill?.archivedAt).toBeInstanceOf(Date);

    await run(habits.deleteHabit(ids.habit));
    await run(books.deleteBook(ids.book));
    await run(gym.deleteWorkout(ids.workout));
    await money.deleteRecurring(ids.rule);
    const gone = await snapshot();
    expect([gone.habit, gone.book, gone.workout, gone.rule]).toEqual([undefined, undefined, undefined, undefined]);
    expect([gone.reading, gone.sets]).toEqual([[], []]);
  });

  it("deletes only your own body-weight entries", async () => {
    const gym = await import("./gym");
    const [entry] = await pg.insert(s.bodyMetrics).values({ userId: ids.a, date: "2026-11-01", weight: 72.5 }).returning();
    as("b");
    await gym.deleteBodyMetric(entry.id);
    expect(await pg.query.bodyMetrics.findFirst({ where: eq(s.bodyMetrics.id, entry.id) })).toBeTruthy();
    as("a");
    await gym.deleteBodyMetric(entry.id);
    expect(await pg.query.bodyMetrics.findFirst({ where: eq(s.bodyMetrics.id, entry.id) })).toBeUndefined();
  });

  it("clears birth details and the partner, each without touching other settings", async () => {
    const horoscope = await import("./horoscope");
    const place = { name: "Pune", lat: 18.52, lon: 73.85, tz: "Asia/Kolkata" };
    const birth = { date: "1995-04-01", time: "06:30", place };
    await pg
      .update(s.users)
      .set({ settings: { currency: "INR", birth, currentPlace: place, partner: { name: "Ravi", birth } } })
      .where(eq(s.users.id, ids.a));
    as("a");

    await horoscope.clearPartner();
    let settings = (await pg.query.users.findFirst({ where: eq(s.users.id, ids.a) }))!.settings;
    expect(settings.partner).toBeUndefined();
    expect(settings.birth).toEqual(birth);

    await horoscope.clearBirthDetails();
    settings = (await pg.query.users.findFirst({ where: eq(s.users.id, ids.a) }))!.settings;
    expect(settings).toEqual({ currency: "INR", currentPlace: place });
  });
});
