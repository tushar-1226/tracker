import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * One row per failed login, per throttle key ("ip:…" and "email:…"). Kept in Postgres because serverless
 * instances share no memory. Rows older than a day are pruned on the next failure.
 */
export const loginFailures = pgTable(
  "login_failures",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    key: text("key").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_failures_key_at_idx").on(t.key, t.at)],
);
