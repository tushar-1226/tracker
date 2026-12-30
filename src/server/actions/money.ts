"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  budgets,
  categories,
  goalContributions,
  recurringRules,
  savingsGoals,
  transactions,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { addDays, isDay } from "@/lib/dates";
import { LIABILITY_TYPES, occurrence, occurrencesUntil, parseAmount } from "@/lib/money/math";
import {
  type FormState,
  accountSchema,
  categorySchema,
  goalSchema,
  transactionSchema,
} from "@/lib/validators/money";
import { notifyBudgetCrossing } from "@/server/budget-alerts";
import { getToday } from "@/server/today";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

const fail = (error: z.ZodError): FormState => ({
  errors: z.flattenError(error).fieldErrors as Record<string, string[]>,
});

async function moneyCtx() {
  const user = await getCurrentUser();
  const workspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);
  return { user, userId: user.id, workspaceId };
}

async function assertOwnsAccounts(userId: string, workspaceId: string | null, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  if (!wanted.length) return;
  const scope = workspaceId ? eq(accounts.workspaceId, workspaceId) : and(eq(accounts.userId, userId), isNull(accounts.workspaceId));
  const found = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(scope, inArray(accounts.id, wanted)));
  if (found.length !== wanted.length) throw new Error("Account not found");
}

async function assertOwnsCategory(userId: string, workspaceId: string | null, id: string | null) {
  if (!id) return;
  const scope = workspaceId ? eq(categories.workspaceId, workspaceId) : and(eq(categories.userId, userId), isNull(categories.workspaceId));
  const found = await db.query.categories.findFirst({
    where: and(eq(categories.id, id), scope),
  });
  if (!found) throw new Error("Category not found");
}

// ---------- Transactions ----------

export async function saveTransaction(_s: FormState, formData: FormData): Promise<FormState> {
  const { user, userId, workspaceId } = await moneyCtx();
  const parsed = transactionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);
  const { repeat, paidByUserId: rawPaidBy, ...t } = parsed.data;
  const paidByUserId = t.type === "expense" ? (rawPaidBy ?? userId) : null;

  await assertOwnsAccounts(userId, workspaceId, [t.accountId, t.toAccountId]);
  await assertOwnsCategory(userId, workspaceId, t.categoryId);

  const id = formData.get("id");
  if (typeof id === "string" && id) {
    const res = await db
      .update(transactions)
      .set({ ...t, paidByUserId })
      .where(and(eq(transactions.id, id), workspaceId ? eq(transactions.workspaceId, workspaceId) : eq(transactions.userId, userId)))
      .returning({ id: transactions.id });
    if (!res.length) return { message: "Transaction not found" };
  } else if (repeat !== "none") {
    await db.transaction(async (tx) => {
      const [rule] = await tx
        .insert(recurringRules)
        .values({ ...t, userId, workspaceId, every: repeat, startDate: t.date, nextDate: occurrence(t.date, repeat, 1) })
        .returning({ id: recurringRules.id });
      await tx.insert(transactions).values({ ...t, userId, workspaceId, paidByUserId, recurringId: rule.id });
    });
  } else {
    const rawClientId = formData.get("clientId");
    const clientId = typeof rawClientId === "string" && /^[\w-]{8,64}$/.test(rawClientId) ? rawClientId : null;
    const inserted = await db
      .insert(transactions)
      .values({ ...t, userId, workspaceId, paidByUserId, clientId })
      .onConflictDoNothing()
      .returning({ id: transactions.id });
    // A replayed offline entry that already landed inserts nothing, and must not alert twice.
    if (inserted.length) await notifyBudgetCrossing(userId, t, user.settings.currency ?? "INR");
  }

  refresh();
  return { ok: true };
}

export async function deleteTransaction(id: string) {
  const { userId, workspaceId } = await moneyCtx();
  await db
    .delete(transactions)
    .where(and(eq(transactions.id, id), workspaceId ? eq(transactions.workspaceId, workspaceId) : eq(transactions.userId, userId)));
  refresh();
}

// ---------- Recurring ----------

export async function setRecurringActive(id: string, active: boolean) {
  const { userId, workspaceId } = await moneyCtx();
  const rule = await db.query.recurringRules.findFirst({
    where: and(eq(recurringRules.id, id), workspaceId ? eq(recurringRules.workspaceId, workspaceId) : and(eq(recurringRules.userId, userId), isNull(recurringRules.workspaceId))),
  });
  if (!rule) return;
  // Resuming skips what was missed while paused instead of back-filling it.
  const today = await getToday();
  const nextDate = active
    ? occurrencesUntil(rule.startDate, rule.every, rule.nextDate, addDays(today, -1)).next
    : rule.nextDate;
  await db
    .update(recurringRules)
    .set({ active, nextDate })
    .where(and(eq(recurringRules.id, id), workspaceId ? eq(recurringRules.workspaceId, workspaceId) : eq(recurringRules.userId, userId)));
  refresh();
}

/** Stops a rule for good; past transactions stay. */
export async function deleteRecurring(id: string) {
  const { userId, workspaceId } = await moneyCtx();
  await db.transaction(async (tx) => {
    const rule = await tx.query.recurringRules.findFirst({
      where: and(eq(recurringRules.id, id), workspaceId ? eq(recurringRules.workspaceId, workspaceId) : and(eq(recurringRules.userId, userId), isNull(recurringRules.workspaceId))),
    });
    if (!rule) return;
    await tx
      .update(transactions)
      .set({ recurringId: null })
      .where(and(eq(transactions.recurringId, id), workspaceId ? eq(transactions.workspaceId, workspaceId) : eq(transactions.userId, userId)));
    await tx
      .delete(recurringRules)
      .where(and(eq(recurringRules.id, id), workspaceId ? eq(recurringRules.workspaceId, workspaceId) : eq(recurringRules.userId, userId)));
  });
  refresh();
}

// ---------- Accounts ----------

export async function saveAccount(_s: FormState, formData: FormData): Promise<FormState> {
  const { userId, workspaceId } = await moneyCtx();
  const parsed = accountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);
  const { name, type, balance } = parsed.data;
  // Cards and loans are entered as "amount owed" and stored negative.
  const openingBalance = LIABILITY_TYPES.includes(type) ? -Math.abs(balance) : balance;

  const id = formData.get("id");
  if (typeof id === "string" && id) {
    await db
      .update(accounts)
      .set({ name, type, openingBalance })
      .where(and(eq(accounts.id, id), workspaceId ? eq(accounts.workspaceId, workspaceId) : eq(accounts.userId, userId)));
  } else {
    await db.insert(accounts).values({ userId, workspaceId, name, type, openingBalance });
  }
  refresh();
  return { ok: true };
}

export async function setAccountArchived(id: string, archived: boolean) {
  const { userId, workspaceId } = await moneyCtx();
  await db
    .update(accounts)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(accounts.id, id), workspaceId ? eq(accounts.workspaceId, workspaceId) : eq(accounts.userId, userId)));
  refresh();
}

// ---------- Categories ----------

export async function saveCategory(_s: FormState, formData: FormData): Promise<FormState> {
  const { userId, workspaceId } = await moneyCtx();
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);
  await db.insert(categories).values({ ...parsed.data, userId, workspaceId, position: 1000 });
  refresh();
  return { ok: true };
}

export async function archiveCategory(id: string) {
  const { userId, workspaceId } = await moneyCtx();
  await db
    .update(categories)
    .set({ archivedAt: new Date() })
    .where(and(eq(categories.id, id), workspaceId ? eq(categories.workspaceId, workspaceId) : eq(categories.userId, userId)));
  refresh();
}

// ---------- Budgets ----------

/** Sets (or clears, with an empty amount) a category's monthly limit. */
export async function setBudget(categoryId: string, input: string) {
  const { userId, workspaceId } = await moneyCtx();
  await assertOwnsCategory(userId, workspaceId, categoryId);
  const amount = parseAmount(input);
  if (amount === null) {
    await db
      .delete(budgets)
      .where(and(eq(budgets.categoryId, categoryId), workspaceId ? eq(budgets.workspaceId, workspaceId) : eq(budgets.userId, userId)));
  } else {
    await db
      .insert(budgets)
      .values({ userId, workspaceId, categoryId, amount })
      .onConflictDoUpdate({ target: budgets.categoryId, set: { amount } });
  }
  refresh();
}

// ---------- Savings goals ----------

export async function saveGoal(_s: FormState, formData: FormData): Promise<FormState> {
  const { userId, workspaceId } = await moneyCtx();
  const parsed = goalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error);

  const id = formData.get("id");
  if (typeof id === "string" && id) {
    await db
      .update(savingsGoals)
      .set(parsed.data)
      .where(and(eq(savingsGoals.id, id), workspaceId ? eq(savingsGoals.workspaceId, workspaceId) : eq(savingsGoals.userId, userId)));
  } else {
    await db.insert(savingsGoals).values({ ...parsed.data, userId, workspaceId });
  }
  refresh();
  return { ok: true };
}

export async function contributeToGoal(goalId: string, input: string, direction: 1 | -1, date: string) {
  const { userId, workspaceId } = await moneyCtx();
  const amount = parseAmount(input);
  if (amount === null || !isDay(date)) throw new Error("Invalid contribution");
  const goal = await db.query.savingsGoals.findFirst({
    where: and(eq(savingsGoals.id, goalId), workspaceId ? eq(savingsGoals.workspaceId, workspaceId) : and(eq(savingsGoals.userId, userId), isNull(savingsGoals.workspaceId))),
  });
  if (!goal) throw new Error("Goal not found");

  await db.transaction(async (tx) => {
    await tx.insert(goalContributions).values({ goalId, userId, amount: amount * direction, date });
    const all = await tx
      .select({ amount: goalContributions.amount })
      .from(goalContributions)
      .where(eq(goalContributions.goalId, goalId));
    const saved = all.reduce((s, c) => s + c.amount, 0);
    const reached = saved >= goal.target;
    if (reached !== !!goal.completedAt) {
      await tx
        .update(savingsGoals)
        .set({ completedAt: reached ? new Date() : null })
        .where(and(eq(savingsGoals.id, goalId), workspaceId ? eq(savingsGoals.workspaceId, workspaceId) : eq(savingsGoals.userId, userId)));
    }
  });
  refresh();
}

export async function deleteGoal(id: string) {
  const { userId, workspaceId } = await moneyCtx();
  await db.transaction(async (tx) => {
    await tx
      .delete(goalContributions)
      .where(and(eq(goalContributions.goalId, id), workspaceId ? sql`exists (select 1 from ${savingsGoals} where ${savingsGoals.id} = ${id} and ${savingsGoals.workspaceId} = ${workspaceId})` : eq(goalContributions.userId, userId)));
    await tx
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), workspaceId ? eq(savingsGoals.workspaceId, workspaceId) : eq(savingsGoals.userId, userId)));
  });
  refresh();
}

const csvBatchSchema = z
  .array(
    z.object({
      date: z.string().refine(isDay),
      note: z.string().max(140),
      type: z.enum(["expense", "income"]),
      amountMinor: z.number().int().positive().max(1e13),
    }),
  )
  .min(1)
  .max(500);

/** Imports parsed CSV bank statement rows into an account, deduplicated by content hash. */
export async function importCsvTransactions(input: {
  accountId: string;
  categoryId: string | null;
  rows: z.input<typeof csvBatchSchema>;
}) {
  const { userId, workspaceId } = await moneyCtx();
  const rows = csvBatchSchema.parse(input.rows);
  await assertOwnsAccounts(userId, workspaceId, [input.accountId]);
  await assertOwnsCategory(userId, workspaceId, input.categoryId);

  const { createHash } = await import("node:crypto");
  const values = rows.map((r, idx) => {
    const hash = createHash("sha1").update(`${input.accountId}|${r.date}|${r.type}|${r.amountMinor}|${r.note}|${idx}`).digest("hex").slice(0, 24);
    return {
      userId,
      workspaceId,
      accountId: input.accountId,
      categoryId: input.categoryId,
      type: r.type,
      amount: r.amountMinor,
      date: r.date,
      note: r.note || null,
      paidByUserId: r.type === "expense" ? userId : null,
      clientId: `csv_${hash}`,
    };
  });

  const inserted = await db.insert(transactions).values(values).onConflictDoNothing().returning({ id: transactions.id });
  refresh();
  return { inserted: inserted.length };
}
