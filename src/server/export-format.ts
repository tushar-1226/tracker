import "server-only";
import { type Column, getTableColumns, getTableName } from "drizzle-orm";
import { type PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { z } from "zod";
import * as t from "@/db/schema";
import { isDay } from "@/lib/dates";
import { isTime } from "@/lib/reminders";
import { frequencySchema } from "@/lib/validators/habits";
import { appPathSchema } from "@/lib/validators/app-path";
import { birthSchema, partnerSchema, placeSchema } from "@/lib/validators/horoscope";
import { dashboardLayoutSchema, prefsSchema } from "@/lib/validators/settings";

/** Every per-user table, parents before children (insert order; deletes run in reverse). */
export const TABLES = [
  t.categories,
  t.accounts,
  t.recurringRules,
  t.transactions,
  t.budgets,
  t.savingsGoals,
  t.goalContributions,
  t.habits,
  t.habitLogs,
  t.exercises,
  t.workouts,
  t.workoutSets,
  t.workoutTemplates,
  t.bodyMetrics,
  t.skills,
  t.studySessions,
  t.resources,
  t.tils,
  t.books,
  t.readingLogs,
  t.highlights,
  t.notes,
  t.journalEntries,
  t.goals,
  t.goalMilestones,
  t.achievementsUnlocked,
  t.reminders,
  t.xpEvents,
] as const satisfies (PgTable & { userId: unknown })[];

export const EXPORT_VERSION = 1;

export type ExportRow = Record<string, unknown>;
export type ExportFile = {
  app: "track";
  version: number;
  exportedAt: string;
  user: { name: string; settings: t.UserSettings; xp: number };
  tables: Record<string, ExportRow[]>;
};

// ---------- Column rules ----------
// Most of each row's schema comes from the Drizzle table: type, null/required, enum values and foreign
// keys. What Drizzle can't know at runtime is listed here: which text columns hold dates or times, and
// the shape of each JSON column (a test checks every jsonb column has one).

const INT4 = { min: -2_147_483_648, max: 2_147_483_647 };
const day = z.string().refine(isDay, { error: "expected a date like 2026-01-31" });
const time = z.string().refine(isTime, { error: "expected a time like 21:30" });

const TEXT_FORMATS: Record<string, z.ZodType> = {
  "books.started_at": day,
  "books.finished_at": day,
  "reminders.time": time,
  "reminders.url": appPathSchema,
};
const isDayColumn = (col: Column) => col.name === "date" || col.name === "deadline" || col.name.endsWith("_date");

const goalMetricSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("manual") }),
  z.object({ type: z.literal("habit_streak"), habitId: z.string() }),
  z.object({ type: z.literal("exercise_1rm"), exerciseId: z.string() }),
  z.object({ type: z.literal("body_weight") }),
  z.object({ type: z.literal("study_hours"), skillId: z.string() }),
  z.object({ type: z.literal("books_year") }),
  z.object({ type: z.literal("savings_goal"), goalId: z.string() }),
  z.object({ type: z.literal("net_worth") }),
]) satisfies z.ZodType<import("@/lib/progress/goals").GoalMetric>;

export const JSON_SHAPES: Record<string, z.ZodType> = {
  "habits.frequency": frequencySchema,
  "notes.content": z.record(z.string(), z.unknown()),
  "notes.tags": z.array(z.string().max(100)).max(100),
  "workout_templates.items": z.array(z.object({ exerciseId: z.string(), sets: z.int().min(1).max(100) })).max(100) satisfies z.ZodType<t.TemplateItem[]>,
  "reminders.days": z.array(z.int().min(0).max(6)).max(7),
  "goals.metric": goalMetricSchema,
};

const settingsSchema = prefsSchema.extend({
  birth: birthSchema.optional(),
  currentPlace: placeSchema.optional(),
  partner: partnerSchema.optional(),
  dashboardWidgets: dashboardLayoutSchema.optional(),
});

function columnSchema(table: string, col: Column): z.ZodType {
  const key = `${table}.${col.name}`;
  let s: z.ZodType;
  switch (col.columnType) {
    case "PgText":
      s = col.enumValues?.length ? z.enum(col.enumValues as [string, ...string[]]) : (TEXT_FORMATS[key] ?? (isDayColumn(col) ? day : z.string()));
      break;
    case "PgInteger":
      s = z.int().min(INT4.min).max(INT4.max);
      break;
    case "PgBigInt53": // money in paise; z.int() keeps it a safe (exact) JS integer
      s = z.int();
      break;
    case "PgDoublePrecision":
      s = z.number();
      break;
    case "PgBoolean":
      s = z.boolean();
      break;
    case "PgTimestamp":
      s = z.iso.datetime({ offset: true });
      break;
    case "PgJsonb":
      s = JSON_SHAPES[key] ?? z.json();
      break;
    default:
      throw new Error(`export-format: no rule for ${key} (${col.columnType})`);
  }
  if (!col.notNull) s = s.nullable();
  // Left out, a column with a default (or a nullable one) gets the database's value.
  if (!col.notNull || col.hasDefault) s = s.optional();
  return s;
}

type TableRules = {
  name: string;
  row: z.ZodType<ExportRow>;
  /** Foreign keys to other imported tables: [column key, referenced table, referenced column key]. */
  refs: [string, string, string][];
};

const keyOf = (table: PgTable, col: Column) => Object.entries(getTableColumns(table)).find(([, c]) => c === col)?.[0];

const RULES: TableRules[] = TABLES.map((table) => {
  const name = getTableName(table);
  const shape: Record<string, z.ZodType> = {};
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    // Always replaced with the importing user's id.
    shape[key] = key === "userId" ? z.unknown().optional() : columnSchema(name, col);
  }
  const refs: TableRules["refs"] = [];
  for (const fk of getTableConfig(table).foreignKeys) {
    const { columns, foreignColumns, foreignTable } = fk.reference();
    if (foreignTable === t.users) continue;
    refs.push([keyOf(table, columns[0])!, getTableName(foreignTable), keyOf(foreignTable, foreignColumns[0])!]);
  }
  return { name, row: z.object(shape) as unknown as z.ZodType<ExportRow>, refs };
});

const TABLE_NAMES = RULES.map((r) => r.name) as [string, ...string[]];

const fileSchema = z.object({
  app: z.literal("track", { error: "not a Track export" }),
  version: z.int().min(1).max(EXPORT_VERSION, { error: "made by a newer version of Track" }),
  exportedAt: z.string().optional(),
  user: z
    .object({
      name: z.string().optional(),
      settings: settingsSchema.default({}),
      xp: z.int().min(0).max(INT4.max).default(0),
    })
    .default({ settings: {}, xp: 0 }),
  tables: z.partialRecord(z.enum(TABLE_NAMES), z.array(z.unknown())),
});

// ---------- Parsing ----------

export class ImportError extends Error {}

const MAX_SHOWN = 5;

function where(path: PropertyKey[]) {
  return path.map((p, i) => (typeof p === "number" ? `[${p + 1}]` : i ? `.${String(p)}` : String(p))).join("");
}

function fail(problems: string[]): never {
  const more = problems.length > MAX_SHOWN ? ` (and ${problems.length - MAX_SHOWN} more)` : "";
  throw new ImportError(`This file can’t be imported: ${problems.slice(0, MAX_SHOWN).join("; ")}${more}.`);
}

/**
 * Checks an uploaded export against the database schema and returns it with every row cleaned up
 * (unknown fields dropped). Throws ImportError with a readable list of problems. Also checks that every
 * reference between rows points at a row in the same file, so an import can't link to someone else's data.
 */
export function parseExportFile(input: unknown): ExportFile {
  if (typeof input !== "object" || input === null || (input as { app?: unknown }).app !== "track") {
    throw new ImportError("This doesn’t look like a Track export.");
  }
  const top = fileSchema.safeParse(input);
  if (!top.success) fail(top.error.issues.map((i) => `${where(i.path)}: ${i.message}`));

  const problems: string[] = [];
  const tables: Record<string, ExportRow[]> = {};
  for (const { name, row } of RULES) {
    const rows = top.data.tables[name] ?? [];
    tables[name] = [];
    rows.forEach((r, i) => {
      const parsed = row.safeParse(r);
      if (parsed.success) tables[name].push(parsed.data);
      else for (const issue of parsed.error.issues) problems.push(`${where([name, i, ...issue.path])}: ${issue.message}`);
    });
  }
  if (problems.length) fail(problems);

  // References: a foreign key must point at a row in this file (or be empty).
  const ids = (table: string, key: string) => new Set((tables[table] ?? []).map((r) => r[key]).filter((v) => v != null));
  for (const { name, refs } of RULES) {
    for (const [key, target, targetKey] of refs) {
      if (!(target in tables)) continue;
      const known = ids(target, targetKey);
      tables[name].forEach((r, i) => {
        if (r[key] != null && !known.has(r[key])) problems.push(`${where([name, i, key])}: "${String(r[key])}" isn’t among this file’s ${target}`);
      });
    }
  }
  // Template items name exercises inside JSON, which no foreign key covers; starting a workout trusts them.
  const exercises = ids("exercises", "id");
  tables.workout_templates.forEach((r, i) => {
    (r.items as t.TemplateItem[]).forEach((item, j) => {
      if (!exercises.has(item.exerciseId)) problems.push(`${where(["workout_templates", i, "items", j, "exerciseId"])}: "${item.exerciseId}" isn’t among this file’s exercises`);
    });
  });
  if (problems.length) fail(problems);

  const { user } = top.data;
  return {
    app: "track",
    version: top.data.version,
    exportedAt: top.data.exportedAt ?? "",
    user: { name: user.name ?? "", settings: user.settings, xp: user.xp },
    tables,
  };
}
