import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export type StoredPlace = { name: string; lat: number; lon: number; tz: string };

export const WIDGET_KINDS = [
  "level",
  "life_score",
  "habits",
  "streak",
  "money",
  "budget",
  "gym",
  "learning",
  "books",
  "journal",
  "notes",
  "goals",
  "progress",
  "horoscope",
  "week_compare",
] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];

export type DashboardWidgetConfig = {
  id: string;
  kind: WidgetKind;
  title?: string;
  span: 2 | 3 | 4 | 6;
  minimized?: boolean;
  /** Freeform canvas position & size in pixels (desktop canvas). */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  z?: number;
};

export type UserSettings = {
  currency?: string;
  weekStartsOn?: 0 | 1;
  units?: "kg" | "lb";
  /** Books to finish per year. */
  readingGoal?: number;
  /** Minutes of learning per day that count as a full day. */
  learningTarget?: number;
  /** Workouts per week that count as on track. */
  workoutTarget?: number;
  /** Vedic horoscope: birth details (time optional) and where you are now (for sunrise/Rahu Kaal). */
  birth?: { date: string; time: string | null; place: StoredPlace };
  currentPlace?: StoredPlace;
  /** Partner for the couple view and compatibility. */
  partner?: { name: string; birth: { date: string; time: string | null; place: StoredPlace } };
  /** Language for the horoscope section. */
  horoscopeLang?: "en" | "hinglish" | "hi";
  /** IANA zone, saved from the browser so reminders fire at local times. */
  timeZone?: string;
  /** Customizable dashboard canvas widgets. */
  dashboardWidgets?: DashboardWidgetConfig[];
};

export const USER_ROLES = ["owner", "member"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: USER_ROLES }).notNull().default("member"),
  /** Active shared workspace; null means Personal space. */
  activeWorkspaceId: text("active_workspace_id"),
  settings: jsonb("settings")
    .$type<UserSettings>()
    .notNull()
    .default({}),
  xp: integer("xp").notNull().default(0),
  /** Bumped on password change; session cookies issued at an older version stop working. */
  sessionVersion: integer("session_version").notNull().default(0),
  /**
   * When the progress snapshot (XP, achievements, goals) was last synced, and when data last changed outside a
   * server action (notification "Mark done", import, recurring transactions). Lets pages skip the snapshot when
   * nothing can have changed; see syncProgressIfDue.
   */
  progressSyncedAt: timestamp("progress_synced_at", { withTimezone: true }),
  progressChangedAt: timestamp("progress_changed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type User = typeof users.$inferSelect;
