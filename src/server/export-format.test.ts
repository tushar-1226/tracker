import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ImportError, JSON_SHAPES, TABLES, parseExportFile } from "./export-format";

const at = "2026-11-01T10:00:00.000Z";
const valid = () => ({
  app: "track",
  version: 1,
  exportedAt: at,
  user: {
    name: "Asha",
    xp: 120,
    settings: {
      currency: "INR",
      units: "kg",
      timeZone: "Asia/Kolkata",
      birth: { date: "1995-04-01", time: "06:30", place: { name: "Pune", lat: 18.52, lon: 73.85, tz: "Asia/Kolkata" } },
    },
  },
  tables: {
    accounts: [{ id: "acc1", name: "Bank", type: "bank", createdAt: at }],
    transactions: [{ id: "tx1", type: "expense", amount: 250_00, accountId: "acc1", date: "2026-11-01", createdAt: at }],
    exercises: [{ id: "ex1", name: "Squat", muscle: "legs", kind: "strength" }],
    workout_templates: [{ id: "tpl1", name: "Legs", items: [{ exerciseId: "ex1", sets: 3 }] }],
    habits: [{ id: "h1", name: "Read", type: "check", startDate: "2026-10-01", frequency: { kind: "weekdays", days: [1, 3, 5] } }],
    reminders: [{ id: "r1", kind: "habit", refId: "h1", title: "Read", time: "21:30", days: [1, 2], url: "/habits/h1" }],
    goals: [{ id: "g1", title: "Streak", metric: { type: "habit_streak", habitId: "h1" }, target: 30, deadline: "2026-12-31" }],
  },
});

/** The error message for a file, or null if it parses. */
const problem = (file: unknown) => {
  try {
    parseExportFile(file);
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(ImportError);
    return (e as Error).message;
  }
};
const withRow = (table: string, row: Record<string, unknown>) => {
  const f = valid() as { tables: Record<string, unknown[]> };
  f.tables[table] = [...(f.tables[table] ?? []), row];
  return f;
};

describe("parseExportFile", () => {
  it("accepts a valid export, drops unknown fields and the time zone, and fills in missing tables", () => {
    const f = withRow("notes", { id: "n1", title: "Hi", content: { type: "doc" }, tags: ["a"], surprise: true });
    const out = parseExportFile(f);
    expect(out.tables.notes).toEqual([{ id: "n1", title: "Hi", content: { type: "doc" }, tags: ["a"] }]);
    expect(out.tables.books).toEqual([]);
    expect(out.user.settings).not.toHaveProperty("timeZone");
    expect(out.user.settings.birth?.place.name).toBe("Pune");
    expect(out.user.xp).toBe(120);
  });

  it("refuses files that aren't Track exports, are from a newer version, or have unknown tables", () => {
    expect(problem({ hello: 1 })).toMatch(/doesn’t look like a Track export/);
    expect(problem(null)).toMatch(/doesn’t look like a Track export/);
    expect(problem({ ...valid(), version: 2 })).toMatch(/version: made by a newer version/);
    expect(problem({ ...valid(), tables: { ...valid().tables, passwords: [] } })).toMatch(/tables: Unrecognized key: "passwords"/);
    expect(problem({ ...valid(), tables: { habits: "lots" } })).toMatch(/tables\.habits/);
  });

  it("checks each column's type, enum, format and whether it may be null or left out", () => {
    const base = { id: "tx2", type: "expense", accountId: "acc1", date: "2026-11-02" };
    expect(problem(withRow("transactions", { ...base, amount: "250" }))).toMatch(/transactions\[2\]\.amount: .*expected number, received string/);
    expect(problem(withRow("transactions", { ...base, amount: 1.5 }))).toMatch(/transactions\[2\]\.amount/);
    // Money is bigint: ₹3 crore is fine; beyond exact JS integers is not.
    expect(problem(withRow("transactions", { ...base, amount: 3_00_00_000_00 }))).toBeNull();
    expect(problem(withRow("transactions", { ...base, amount: 2 ** 53 }))).toMatch(/transactions\[2\]\.amount/);
    expect(problem(withRow("habits", { id: "h2", name: "x", type: "check", startDate: "2026-10-01", frequency: { kind: "daily" }, position: 2 ** 31 }))).toMatch(/habits\[2\]\.position/);
    expect(problem(withRow("transactions", { ...base, amount: 1, type: "gift" }))).toMatch(/transactions\[2\]\.type: .*"income"\|"expense"\|"transfer"/);
    expect(problem(withRow("transactions", { ...base, amount: 1, date: "2026-13-01" }))).toMatch(/transactions\[2\]\.date: expected a date like/);
    expect(problem(withRow("transactions", { ...base, amount: 1, createdAt: "yesterday" }))).toMatch(/transactions\[2\]\.createdAt/);
    expect(problem(withRow("habits", { id: "h2", name: null, type: "check", startDate: "2026-10-01", frequency: { kind: "daily" } }))).toMatch(/habits\[2\]\.name/);
    expect(problem(withRow("habits", { id: "h2", type: "check", startDate: "2026-10-01", frequency: { kind: "daily" } }))).toMatch(/habits\[2\]\.name/);
    expect(problem(withRow("goals", { id: "g2", title: "x", metric: { type: "manual" }, target: 1, deadline: "soon" }))).toMatch(/goals\[2\]\.deadline/);
    expect(problem(withRow("reminders", { id: "r2", kind: "custom", title: "x", time: "25:00" }))).toMatch(/reminders\[2\]\.time: expected a time/);
  });

  it("checks the shape of JSON columns", () => {
    expect(problem(withRow("habits", { id: "h2", name: "x", type: "check", startDate: "2026-10-01", frequency: { kind: "monthly" } }))).toMatch(/habits\[2\]\.frequency/);
    expect(problem(withRow("reminders", { id: "r2", kind: "custom", title: "x", time: "09:00", days: [9] }))).toMatch(/reminders\[2\]\.days\[1\]/);
    expect(problem(withRow("goals", { id: "g2", title: "x", metric: { type: "lottery" }, target: 1 }))).toMatch(/goals\[2\]\.metric/);
    expect(problem(withRow("notes", { id: "n1", tags: "a,b" }))).toMatch(/notes\[1\]\.tags/);
    expect(problem(withRow("workout_templates", { id: "tpl2", name: "x", items: [{ exerciseId: "ex1", sets: 0 }] }))).toMatch(/workout_templates\[2\]\.items\[1\]\.sets/);
  });

  it("only allows reminder links inside the app", () => {
    for (const url of ["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)"]) {
      expect(problem(withRow("reminders", { id: "r2", kind: "custom", title: "x", time: "09:00", url }))).toMatch(/reminders\[2\]\.url: expected a path in the app/);
    }
  });

  it("refuses references to rows that aren't in the file, including exercises named inside templates", () => {
    expect(problem(withRow("transactions", { id: "tx2", type: "expense", amount: 1, accountId: "someone-elses", date: "2026-11-02" }))).toBe(
      "This file can’t be imported: transactions[2].accountId: \"someone-elses\" isn’t among this file’s accounts.",
    );
    expect(problem(withRow("workout_templates", { id: "tpl2", name: "x", items: [{ exerciseId: "ex9", sets: 3 }] }))).toMatch(
      /workout_templates\[2\]\.items\[1\]\.exerciseId: "ex9" isn’t among this file’s exercises/,
    );
    // Nullable references may be empty.
    expect(problem(withRow("transactions", { id: "tx2", type: "expense", amount: 1, accountId: "acc1", categoryId: null, date: "2026-11-02" }))).toBeNull();
  });

  it("checks settings, and shows at most five problems", () => {
    expect(problem({ ...valid(), user: { ...valid().user, settings: { currency: "BTC" } } })).toMatch(/user\.settings\.currency/);
    expect(problem({ ...valid(), user: { ...valid().user, xp: -5 } })).toMatch(/user\.xp/);
    const f = valid() as { tables: Record<string, unknown[]> };
    f.tables.tils = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, text: 1, date: "2026-11-01" }));
    expect(problem(f)).toMatch(/\(and 3 more\)\.$/);
  });

  it("has a JSON shape for every JSON column", () => {
    const missing = TABLES.flatMap((table) =>
      Object.values(getTableColumns(table))
        .filter((c) => c.columnType === "PgJsonb")
        .map((c) => `${getTableName(table)}.${c.name}`)
        .filter((key) => !(key in JSON_SHAPES)),
    );
    expect(missing).toEqual([]);
  });
});
