// The allowed values of the schema's text "enum" columns, as runtime lists. Passing them to
// `text(name, { enum })` keeps the column's TypeScript type and adds nothing to the SQL (no migration),
// but lets code that reads the schema — the import validator — know the allowed values.
// Kept free of imports so drizzle-kit can load the schema without the app's path aliases.

export const HABIT_TYPES = ["check", "count", "duration", "quit"] as const;
export type HabitType = (typeof HABIT_TYPES)[number];

export const ACCOUNT_TYPES = ["cash", "bank", "card", "savings", "investment", "loan"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CATEGORY_KINDS = ["income", "expense"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const TXN_TYPES = ["income", "expense", "transfer"] as const;
export type TxnType = (typeof TXN_TYPES)[number];

export const REPEAT_EVERY = ["weekly", "monthly", "yearly"] as const;
export type RepeatEvery = (typeof REPEAT_EVERY)[number];

export const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "legs", "glutes", "core", "full_body", "cardio"] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EXERCISE_KINDS = ["strength", "bodyweight", "cardio", "timed"] as const;
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];

export const RESOURCE_KINDS = ["course", "book", "video", "article", "other"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_STATUSES = ["todo", "doing", "done"] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

export const BOOK_STATUSES = ["want", "reading", "finished", "abandoned"] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export const REMINDER_KINDS = ["habit", "journal", "workout", "study", "reading", "spending", "summary", "horoscope", "custom"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
