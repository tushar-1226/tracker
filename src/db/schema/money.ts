import { bigint, boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { ACCOUNT_TYPES, CATEGORY_KINDS, REPEAT_EVERY, TXN_TYPES } from "./enums";
import { users } from "./users";
import { workspaces } from "./workspaces";

// All amounts are integers in minor units (paise) to avoid float rounding. They are bigint: an integer column tops
// out at 2,147,483,647 paise (about ₹2.15 crore), less than a home or a loan. Read as JS numbers, exact up to
// 2^53; parseAmount caps a single amount at 1e13 paise (₹1,000 crore).
const money = (name: string) => bigint(name, { mode: "number" });

export type { CategoryKind } from "./enums";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const owner = () =>
  text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
const workspace = () => text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" });
const createdAt = () =>
  timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow();

export const accounts = pgTable("accounts", {
  id: id(),
  userId: owner(),
  workspaceId: workspace(),
  name: text("name").notNull(),
  type: text("type", { enum: ACCOUNT_TYPES }).notNull().default("bank"),
  /** Signed: negative for money owed (cards, loans). */
  openingBalance: money("opening_balance").notNull().default(0),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const categories = pgTable("categories", {
  id: id(),
  userId: owner(),
  workspaceId: workspace(),
  name: text("name").notNull(),
  kind: text("kind", { enum: CATEGORY_KINDS }).notNull(),
  icon: text("icon").notNull().default("circle"),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const recurringRules = pgTable("recurring_rules", {
  id: id(),
  userId: owner(),
  workspaceId: workspace(),
  type: text("type", { enum: TXN_TYPES }).notNull(),
  amount: money("amount").notNull(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  toAccountId: text("to_account_id").references(() => accounts.id, { onDelete: "cascade" }),
  categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
  note: text("note"),
  every: text("every", { enum: REPEAT_EVERY }).notNull(),
  /** Day-of-month / weekday anchor comes from this first date. */
  startDate: text("start_date").notNull(),
  /** Next occurrence not yet turned into a transaction. */
  nextDate: text("next_date").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    userId: owner(),
    workspaceId: workspace(),
    type: text("type", { enum: TXN_TYPES }).notNull(),
    /** Always positive; `type` gives the direction. */
    amount: money("amount").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    toAccountId: text("to_account_id").references(() => accounts.id, { onDelete: "cascade" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    date: text("date").notNull(),
    note: text("note"),
    recurringId: text("recurring_id").references(() => recurringRules.id, { onDelete: "set null" }),
    /** Who actually paid in a shared workspace (defaults to userId). */
    paidByUserId: text("paid_by_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Set for entries made on the device, so an offline retry can't create a duplicate. */
    clientId: text("client_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("transactions_user_date_idx").on(t.userId, t.date),
    uniqueIndex("transactions_client_uq").on(t.userId, t.clientId),
    // One generated transaction per rule occurrence.
    uniqueIndex("transactions_recurring_uq").on(t.recurringId, t.date),
  ],
);

/** A standing monthly limit for an expense category. */
export const budgets = pgTable(
  "budgets",
  {
    id: id(),
    userId: owner(),
    workspaceId: workspace(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    amount: money("amount").notNull(),
  },
  (t) => [uniqueIndex("budgets_category_uq").on(t.categoryId)],
);

export const savingsGoals = pgTable("savings_goals", {
  id: id(),
  userId: owner(),
  workspaceId: workspace(),
  name: text("name").notNull(),
  icon: text("icon").notNull().default("piggy-bank"),
  target: money("target").notNull(),
  deadline: text("deadline"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const goalContributions = pgTable(
  "goal_contributions",
  {
    id: id(),
    goalId: text("goal_id")
      .notNull()
      .references(() => savingsGoals.id, { onDelete: "cascade" }),
    userId: owner(),
    /** Negative to withdraw. */
    amount: money("amount").notNull(),
    date: text("date").notNull(),
  },
  (t) => [index("goal_contributions_goal_idx").on(t.goalId)],
);

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type RecurringRule = typeof recurringRules.$inferSelect;
export type SavingsGoal = typeof savingsGoals.$inferSelect;
