import "server-only";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { bodyMetrics, habits as habitsTable, journalEntries, notes, readingLogs, tils, transactions } from "@/db/schema";
import type { UserSettings } from "@/db/schema/users";
import { type Day, WEEKDAY_SHORT, addDays, dayOfWeek, eachDay, startOfWeek } from "@/lib/dates";
import { fromDisplayWeight } from "@/lib/fitness";
import { dayCompletion, isDone } from "@/lib/habits/stats";
import { type HabitView, logMap } from "@/lib/habits/view";
import { formatMoney, parseAmount } from "@/lib/money/math";
import type { LifeParts } from "@/lib/progress/life-score";
import { applyHabitValue } from "@/server/habit-core";
import { getHoroscope, horoscopeLine } from "@/server/horoscope";
import { getProgress } from "@/server/progress";
import { markProgressChanged } from "@/server/progress-changed";
import { ensureMoneySetup, listAccounts, listCategories, spentOn } from "@/server/queries/money";
import { searchAll } from "@/server/actions/search";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

export type ChatRole = "user" | "assistant";
export type ChatTurn = { role: ChatRole; content: string };

export type ChatCard = {
  label: string;
  value: string;
  href: string;
};

export type ChatbotMode = "built-in" | "gemini" | "openai";

export type ChatbotResponse = {
  reply: string;
  mode: ChatbotMode;
  cards?: ChatCard[];
  suggestions?: string[];
};

export type MiniTrackSnapshot = {
  today: Day;
  currency: string;
  units: "kg" | "lb";
  lifeScore: number;
  lifeParts: LifeParts;
  lifeSeries: { date: Day; label: string; score: number }[];
  habitSeries: { date: Day; label: string; done: number; due: number }[];
  spendSeries: { date: Day; label: string; spent: number }[];
  habits: HabitView[];
  accounts: { id: string; name: string; type: string }[];
  spentToday: number;
  netWorth: number;
  monthlyBudgetLimit: number;
  latestWeight: number | null;
  studyToday: number;
  pagesToday: number;
  readingNow: { id: string; title: string; pagesRead: number; totalPages: number | null } | null;
  todayMood: number | null;
};

/** Loads compact habits, quick-log accounts, and 7-day graph series for the floating mini Track popup. */
export async function getMiniTrackSnapshot(user: UserLike, today: Day): Promise<MiniTrackSnapshot> {
  const workspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);
  const start7 = addDays(today, -6);
  const txnScope = workspaceId
    ? eq(transactions.workspaceId, workspaceId)
    : and(eq(transactions.userId, user.id), isNull(transactions.workspaceId));

  const [snapshot, accountsList, spendRows] = await Promise.all([
    getProgress(),
    listAccounts(user.id, workspaceId),
    db
      .select({ date: transactions.date, total: sql<number>`sum(${transactions.amount})` })
      .from(transactions)
      .where(and(txnScope, eq(transactions.type, "expense"), gte(transactions.date, start7), lte(transactions.date, today)))
      .groupBy(transactions.date),
  ]);

  const { habits, sessions, bookData, entries } = snapshot.summaryHistory;
  const habitItems = habits.map((h) => ({ habit: h, logs: logMap(h) }));
  const spendByDay = new Map(spendRows.map((r) => [r.date, Number(r.total)]));
  const days = eachDay(start7, today);
  const lifeMap = new Map(snapshot.life.series.map((s) => [s.date, s.score ?? 0]));

  const studyToday = sessions.filter((s) => s.date === today).reduce((s, x) => s + x.minutes, 0);
  const pagesToday = bookData.logs.filter((l) => l.date === today).reduce((s, l) => s + l.pages, 0);
  const readingNow = bookData.books.find((b) => b.status === "reading") ?? null;
  const todayJournal = entries.find((e) => e.date === today) ?? null;

  return {
    today,
    currency: user.settings.currency ?? "INR",
    units: user.settings.units ?? "kg",
    lifeScore: snapshot.life.today ?? 0,
    lifeParts: snapshot.life.parts,
    lifeSeries: days.map((d) => ({ date: d, label: WEEKDAY_SHORT[dayOfWeek(d)], score: lifeMap.get(d) ?? 0 })),
    habitSeries: days.map((d) => {
      const c = dayCompletion(habitItems, d);
      return { date: d, label: WEEKDAY_SHORT[dayOfWeek(d)], done: c.done, due: c.due };
    }),
    spendSeries: days.map((d) => ({ date: d, label: WEEKDAY_SHORT[dayOfWeek(d)], spent: spendByDay.get(d) ?? 0 })),
    habits,
    accounts: accountsList.filter((a) => !a.archivedAt).map((a) => ({ id: a.id, name: a.name, type: a.type })),
    spentToday: spendByDay.get(today) ?? 0,
    netWorth: Math.round(snapshot.lookups.netWorth * 100),
    monthlyBudgetLimit: snapshot.money.totalLimit,
    latestWeight: snapshot.lookups.latestWeight,
    studyToday,
    pagesToday,
    readingNow: readingNow
      ? { id: readingNow.id, title: readingNow.title, pagesRead: readingNow.pagesRead, totalPages: readingNow.totalPages }
      : null,
    todayMood: todayJournal?.mood ?? null,
  };
}

export type ParsedCommand =
  | { kind: "txn"; type: "expense" | "income"; amountMinor: number; note: string }
  | { kind: "habit_done"; query: string }
  | { kind: "weight"; value: number }
  | { kind: "til"; text: string }
  | { kind: "note"; title: string; text: string }
  | { kind: "reading"; pages: number }
  | { kind: "mood"; mood: number }
  | null;

const MOOD_WORDS: Record<string, number> = {
  awful: 1,
  terrible: 1,
  bad: 2,
  low: 2,
  okay: 3,
  ok: 3,
  meh: 3,
  fine: 3,
  good: 4,
  happy: 4,
  great: 5,
  amazing: 5,
  awesome: 5,
};

/** Parses short chat commands like "spent 250 chai", "done reading", "weight 71.5", "read 20 pages". */
export function parseChatCommand(raw: string): ParsedCommand {
  const msg = raw.trim();
  if (!msg) return null;

  // Expense / income: "spent 250 coffee", "expense 1200 groceries", "paid 500 auto", "income 5000 freelance"
  const txnMatch = msg.match(/^(?:log\s+)?(spent|spend|expense|paid|income|earned|received)\s+[₹$€£]?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:on|for|from)?\s*(.*)$/i);
  if (txnMatch) {
    const verb = txnMatch[1].toLowerCase();
    const amountMinor = parseAmount(txnMatch[2]);
    if (amountMinor) {
      const type = verb === "income" || verb === "earned" || verb === "received" ? "income" : "expense";
      return { kind: "txn", type, amountMinor, note: txnMatch[3].trim().slice(0, 140) };
    }
  }

  // Habit done: "done reading", "complete walk", "check meditation"
  const habitMatch = msg.match(/^(?:done|complete|completed|check|mark)\s+(?:habit\s+)?(.+)$/i);
  if (habitMatch && habitMatch[1].trim().length >= 2) {
    return { kind: "habit_done", query: habitMatch[1].trim() };
  }

  // Weight: "weight 71.5", "log weight 71.5 kg"
  const weightMatch = msg.match(/^(?:log\s+)?weight\s+(\d+(?:\.\d{1,2})?)\s*(?:kg|lb|lbs)?$/i);
  if (weightMatch) {
    const v = Number(weightMatch[1]);
    if (Number.isFinite(v) && v > 15 && v < 400) return { kind: "weight", value: v };
  }

  // Reading: "read 20 pages", "log reading 15"
  const readMatch = msg.match(/^(?:log\s+)?read(?:ing)?\s+(\d{1,4})(?:\s*pages?)?$/i);
  if (readMatch) {
    const pages = Number(readMatch[1]);
    if (Number.isFinite(pages) && pages > 0 && pages <= 2000) return { kind: "reading", pages };
  }

  // TIL: "til ..."
  const tilMatch = msg.match(/^til[:\s]+(.+)$/i);
  if (tilMatch && tilMatch[1].trim().length >= 2) {
    return { kind: "til", text: tilMatch[1].trim().slice(0, 500) };
  }

  // Note: "note ..."
  const noteMatch = msg.match(/^(?:new\s+)?note[:\s]+(.+)$/i);
  if (noteMatch && noteMatch[1].trim().length >= 2) {
    const body = noteMatch[1].trim();
    const firstLine = body.split("\n")[0].slice(0, 80);
    return { kind: "note", title: firstLine, text: body.slice(0, 10_000) };
  }

  // Mood: "mood 4" or "mood good"
  const moodMatch = msg.match(/^(?:log\s+)?mood\s+(1|2|3|4|5|awful|terrible|bad|low|okay|ok|meh|fine|good|happy|great|amazing|awesome)$/i);
  if (moodMatch) {
    const token = moodMatch[1].toLowerCase();
    const mood = Number(token) || MOOD_WORDS[token];
    if (mood >= 1 && mood <= 5) return { kind: "mood", mood };
  }

  return null;
}

export function configuredAiProvider(): ChatbotMode {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "built-in";
}

type UserLike = {
  id: string;
  name: string;
  activeWorkspaceId: string | null;
  settings: UserSettings;
  xp: number;
};

export async function runChatbotTurn({
  user,
  today,
  message,
  history = [],
}: {
  user: UserLike;
  today: Day;
  message: string;
  history?: ChatTurn[];
}): Promise<ChatbotResponse> {
  const clean = message.trim();
  const currency = user.settings.currency ?? "INR";
  const units = user.settings.units ?? "kg";
  const money = (m: number) => formatMoney(m, currency);
  const workspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);

  // 1. Direct write commands (always handled deterministically & cleanly)
  const cmd = parseChatCommand(clean);
  if (cmd) {
    return executeCommand({ cmd, userId: user.id, workspaceId, today, units, money });
  }

  // 2. Load live Track snapshot for answers & optional LLM grounding
  const [snapshot, spentToday] = await Promise.all([
    getProgress(),
    spentOn(user.id, today, workspaceId),
  ]);
  const { habits, workouts, sessions, bookData, entries } = snapshot.summaryHistory;
  const habitItems = habits.map((h) => ({ habit: h, logs: logMap(h) }));
  const habitTally = dayCompletion(habitItems, today);
  const pendingHabits = habits.filter((h) => h.type !== "quit" && !isDone(h, h.logs[today]));
  const studyToday = sessions.filter((s) => s.date === today).reduce((s, x) => s + x.minutes, 0);
  const pagesToday = bookData.logs.filter((l) => l.date === today).reduce((s, l) => s + l.pages, 0);
  const readingNow = bookData.books.find((b) => b.status === "reading") ?? null;
  const todayJournal = entries.find((e) => e.date === today) ?? null;
  const weekStart = startOfWeek(today, user.settings.weekStartsOn ?? 1);
  const workoutsWeek = workouts.filter((w) => w.finishedAt && w.date >= weekStart && w.date <= addDays(weekStart, 6)).length;

  const lower = clean.toLowerCase();

  // Search query: "search ...", "find ..."
  const searchMatch = clean.match(/^(?:search|find|lookup)\s+(.+)$/i);
  if (searchMatch) {
    const q = searchMatch[1].trim();
    const hits = await searchAll(q);
    if (!hits.length) {
      return {
        reply: `I couldn't find anything matching "${q}" across your notes, journal, transactions, books, or habits.`,
        mode: "built-in",
        suggestions: ["How is my day going?", "What habits are left?"],
      };
    }
    return {
      reply: `Found ${hits.length} match${hits.length === 1 ? "" : "es"} for "${q}":`,
      mode: "built-in",
      cards: hits.slice(0, 6).map((h) => ({ label: h.kind.toUpperCase(), value: h.title, href: h.href })),
      suggestions: ["Today's summary", "Spent today & budget"],
    };
  }

  // Optional AI provider for open-ended questions (when GEMINI_API_KEY or OPENAI_API_KEY is configured)
  const provider = configuredAiProvider();
  const isTrackShortcut = /^(help|summary|today|status|habits?|streaks?|money|spend|spent|budget|net worth|gym|workout|weight|books?|read|reading|goals?|xp|horoscope|sky)\b/i.test(lower);
  if (provider !== "built-in" && !isTrackShortcut) {
    const contextPrompt = [
      `You are Track Assistant inside ${user.name}'s personal life tracker app. Today is ${today}.`,
      `Stats: Life Score ${snapshot.life.today ?? 0}/100, Habits ${habitTally.done}/${habitTally.due} done (${pendingHabits.map((h) => h.name).join(", ") || "none left"}),`,
      `Spent today ${money(spentToday)}, Monthly budget limit ${money(snapshot.money.totalLimit)}, Net worth ${money(Math.round(snapshot.lookups.netWorth * 100))},`,
      `Workouts this week ${workoutsWeek}/${user.settings.workoutTarget ?? 3}, Latest weight ${snapshot.lookups.latestWeight ?? "not logged"} ${units},`,
      `Study today ${studyToday} min, Pages read today ${pagesToday}${readingNow ? ` (reading "${readingNow.title}")` : ""},`,
      `Today mood ${todayJournal?.mood ?? "not logged"}/5, Active goals: ${snapshot.goals.map((g) => `${g.title} (${Math.round(g.progress * 100)}%)`).join("; ") || "none"}.`,
      `Keep replies concise, warm, and actionable. Mention quick chat commands like "spent 200 coffee", "done <habit>", "weight 70", "read 15 pages", or "til ..." if helpful.`,
    ].join(" ");

    const llmReply = await callOptionalLlm(provider, contextPrompt, history, clean);
    if (llmReply) {
      return {
        reply: llmReply,
        mode: provider,
        suggestions: ["Today's summary", "What habits are left?", "Spent today & budget"],
      };
    }
  }

  // Built-in Track Q&A responses
  if (/^(hi|hello|hey|namaste|yo|help|\?)/i.test(lower) || /\bwhat can you do\b/i.test(lower)) {
    return {
      reply: `Hey ${user.name}! Ask me about your day, or log things right here in chat:\n• "spent 250 chai" or "income 5000 freelance"\n• "done <habit name>"\n• "weight 71.5" or "read 20 pages"\n• "mood good", "til <insight>", or "note <text>"\n• "search <keyword>"`,
      mode: "built-in",
      suggestions: ["How is my day going?", "What habits are left?", "Spent today & budget", "Today's sky"],
    };
  }

  if (/\b(habit|streak|routine|pending|left)\b/i.test(lower)) {
    const leftNames = pendingHabits.slice(0, 6).map((h) => h.name);
    const reply =
      habitTally.due === 0
        ? "You don't have any habits due today."
        : pendingHabits.length === 0
          ? `All ${habitTally.due} habits due today are done! Nice consistency.`
          : `${habitTally.done}/${habitTally.due} habits done today. Still left: ${leftNames.join(", ")}${pendingHabits.length > 6 ? ` (+${pendingHabits.length - 6} more)` : ""}. Reply "done <habit>" to check one off.`;
    return {
      reply,
      mode: "built-in",
      cards: [{ label: "Habits today", value: `${habitTally.done}/${habitTally.due} done`, href: "/habits" }],
      suggestions: pendingHabits[0] ? [`done ${pendingHabits[0].name}`, "How is my day going?"] : ["How is my day going?"],
    };
  }

  if (/\b(money|spend|spent|expense|budget|net worth|balance|saving)\b/i.test(lower)) {
    const netWorth = Math.round(snapshot.lookups.netWorth * 100);
    const limit = snapshot.money.totalLimit;
    return {
      reply: `You've spent ${money(spentToday)} today. Total net worth is ${money(netWorth)}${limit > 0 ? `, against a monthly budget of ${money(limit)}` : ""}.`,
      mode: "built-in",
      cards: [
        { label: "Spent today", value: money(spentToday), href: "/money" },
        { label: "Net worth", value: money(netWorth), href: "/budget" },
      ],
      suggestions: ["spent 150 coffee", "How is my day going?"],
    };
  }

  if (/\b(gym|workout|lift|exercise|weight|fitness)\b/i.test(lower)) {
    const target = user.settings.workoutTarget ?? 3;
    const latestW = snapshot.lookups.latestWeight;
    return {
      reply: `You've completed ${workoutsWeek} of ${target} workouts this week.${latestW !== null ? ` Latest logged weight: ${latestW} ${units}.` : " No body weight logged yet."}`,
      mode: "built-in",
      cards: [
        { label: "Workouts this week", value: `${workoutsWeek} / ${target}`, href: "/gym" },
        { label: "Body weight", value: latestW !== null ? `${latestW} ${units}` : "Not set", href: "/gym" },
      ],
      suggestions: ["weight 70", "How is my day going?"],
    };
  }

  if (/\b(book|read|reading|page|study|learn|til)\b/i.test(lower)) {
    return {
      reply: `Today: ${studyToday} min studied and ${pagesToday} pages read.${readingNow ? ` Currently reading "${readingNow.title}" (${readingNow.pagesRead}/${readingNow.totalPages ?? "?"} pages).` : ""}`,
      mode: "built-in",
      cards: [
        { label: "Reading today", value: `${pagesToday} pages`, href: readingNow ? `/books/${readingNow.id}` : "/books" },
        { label: "Study today", value: `${studyToday} min`, href: "/learning" },
      ],
      suggestions: readingNow ? ["read 15 pages", "til Learned something cool"] : ["til Learned something cool"],
    };
  }

  if (/\b(horoscope|sky|astro|panchang|rahu)\b/i.test(lower)) {
    const h = getHoroscope(user.settings, today);
    if (!h) {
      return {
        reply: "Set your birth date and place in Horoscope settings to unlock your daily Vedic reading and Rahu Kaal.",
        mode: "built-in",
        cards: [{ label: "Horoscope", value: "Set birth details", href: "/horoscope" }],
        suggestions: ["How is my day going?"],
      };
    }
    return {
      reply: `${horoscopeLine(h)} (Day score: ${h.reading.score}/10).`,
      mode: "built-in",
      cards: [{ label: "Today's sky", value: `${h.reading.score}/10`, href: "/horoscope" }],
      suggestions: ["How is my day going?"],
    };
  }

  if (/\b(goal|xp|level|achievement|progress)\b/i.test(lower)) {
    const topGoals = snapshot.goals.slice(0, 3);
    return {
      reply: topGoals.length
        ? `You have ${snapshot.goals.length} active goal${snapshot.goals.length === 1 ? "" : "s"} and ${user.xp} XP:\n${topGoals.map((g) => `• ${g.title}: ${Math.round(g.progress * 100)}%`).join("\n")}`
        : `You have ${user.xp} XP and no active goals yet.`,
      mode: "built-in",
      cards: [
        { label: "Goals", value: `${snapshot.goals.length} active`, href: "/goals" },
        { label: "Total XP", value: `${user.xp} XP`, href: "/progress" },
      ],
      suggestions: ["How is my day going?"],
    };
  }

  // Default / summary: "How is my day going?", "summary", "today"
  const score = snapshot.life.today ?? 0;
  return {
    reply: `Here is your ${today} snapshot: Life Score ${score}/100, ${habitTally.done}/${habitTally.due} habits done, ${money(spentToday)} spent, ${studyToday} min studied, and ${pagesToday} pages read.${pendingHabits.length ? ` Next up: ${pendingHabits[0].name}.` : ""}`,
    mode: "built-in",
    cards: [
      { label: "Life Score", value: `${score} / 100`, href: "/progress" },
      { label: "Habits", value: `${habitTally.done}/${habitTally.due} done`, href: "/habits" },
      { label: "Spent today", value: money(spentToday), href: "/money" },
      { label: "Workouts", value: `${workoutsWeek}/${user.settings.workoutTarget ?? 3} wk`, href: "/gym" },
    ],
    suggestions: ["What habits are left?", "Spent today & budget", "spent 150 coffee", "mood good"],
  };
}

async function executeCommand({
  cmd,
  userId,
  workspaceId,
  today,
  units,
  money,
}: {
  cmd: NonNullable<ParsedCommand>;
  userId: string;
  workspaceId: string | null;
  today: Day;
  units: "kg" | "lb";
  money: (m: number) => string;
}): Promise<ChatbotResponse> {
  switch (cmd.kind) {
    case "txn": {
      await ensureMoneySetup(userId, workspaceId);
      const [accountsList, categoriesList] = await Promise.all([
        listAccounts(userId, workspaceId),
        listCategories(userId, workspaceId),
      ]);
      const account = accountsList.find((a) => !a.archivedAt && a.type !== "loan") ?? accountsList[0];
      if (!account) {
        return { reply: "Create an account in Money first so I know where to log it.", mode: "built-in", cards: [{ label: "Money", value: "Open Money", href: "/money" }] };
      }
      const noteLower = cmd.note.toLowerCase();
      const cat =
        categoriesList.find((c) => c.kind === cmd.type && noteLower && c.name.toLowerCase().includes(noteLower.split(" ")[0])) ??
        categoriesList.find((c) => c.kind === cmd.type && /other/i.test(c.name)) ??
        categoriesList.find((c) => c.kind === cmd.type) ??
        null;

      await db.insert(transactions).values({
        userId,
        workspaceId,
        type: cmd.type,
        amount: cmd.amountMinor,
        accountId: account.id,
        categoryId: cat?.id ?? null,
        paidByUserId: cmd.type === "expense" ? userId : null,
        date: today,
        note: cmd.note || null,
      });
      await markProgressChanged(userId);
      return {
        reply: `Logged ${cmd.type}: ${money(cmd.amountMinor)}${cmd.note ? ` (${cmd.note})` : ""} under ${account.name}${cat ? ` · ${cat.name}` : ""}.`,
        mode: "built-in",
        cards: [{ label: cmd.type === "income" ? "Income logged" : "Expense logged", value: money(cmd.amountMinor), href: "/money" }],
        suggestions: ["Spent today & budget", "How is my day going?"],
      };
    }

    case "habit_done": {
      const habitScope = workspaceId
        ? eq(habitsTable.workspaceId, workspaceId)
        : and(eq(habitsTable.userId, userId), isNull(habitsTable.workspaceId));
      const habitRows = await db
        .select()
        .from(habitsTable)
        .where(and(habitScope, isNull(habitsTable.archivedAt)));
      const q = cmd.query.toLowerCase();
      const match =
        habitRows.find((h) => h.name.toLowerCase() === q) ??
        habitRows.find((h) => h.name.toLowerCase().includes(q));
      if (!match) {
        return {
          reply: `I couldn't find an active habit matching "${cmd.query}".`,
          mode: "built-in",
          cards: [{ label: "Habits", value: "View all", href: "/habits" }],
          suggestions: ["What habits are left?"],
        };
      }
      if (match.type === "quit") {
        return {
          reply: `"${match.name}" is a quit habit — open Habits to check or log it directly.`,
          mode: "built-in",
          cards: [{ label: match.name, value: "Open habit", href: `/habits/${match.id}` }],
        };
      }
      const nextVal = Math.max(1, match.target);
      await applyHabitValue(userId, match, today, nextVal);
      await markProgressChanged(userId);
      return {
        reply: `Checked off "${match.name}" for today!`,
        mode: "built-in",
        cards: [{ label: "Habit done", value: match.name, href: `/habits/${match.id}` }],
        suggestions: ["What habits are left?", "How is my day going?"],
      };
    }

    case "weight": {
      const stored = fromDisplayWeight(cmd.value, units);
      await db
        .insert(bodyMetrics)
        .values({ userId, date: today, weight: stored })
        .onConflictDoUpdate({ target: [bodyMetrics.userId, bodyMetrics.date], set: { weight: stored } });
      await markProgressChanged(userId);
      return {
        reply: `Saved today's weight: ${cmd.value} ${units}.`,
        mode: "built-in",
        cards: [{ label: "Body weight", value: `${cmd.value} ${units}`, href: "/gym" }],
        suggestions: ["How are my workouts going?"],
      };
    }

    case "reading": {
      const current = await db.query.books.findFirst({
        where: (b, { and, eq }) => and(eq(b.userId, userId), eq(b.status, "reading")),
      });
      if (!current) {
        return {
          reply: "No book is marked as currently reading yet. Pick one in Books first!",
          mode: "built-in",
          cards: [{ label: "Books", value: "Open library", href: "/books" }],
        };
      }
      const existing = await db.query.readingLogs.findFirst({
        where: and(eq(readingLogs.bookId, current.id), eq(readingLogs.date, today)),
      });
      if (existing) {
        await db.update(readingLogs).set({ pages: existing.pages + cmd.pages }).where(and(eq(readingLogs.id, existing.id), eq(readingLogs.userId, userId)));
      } else {
        await db.insert(readingLogs).values({ userId, bookId: current.id, date: today, pages: cmd.pages });
      }
      await markProgressChanged(userId);
      return {
        reply: `Logged +${cmd.pages} pages on "${current.title}".`,
        mode: "built-in",
        cards: [{ label: current.title, value: `+${cmd.pages} pages`, href: `/books/${current.id}` }],
        suggestions: ["How is my day going?"],
      };
    }

    case "til": {
      await db.insert(tils).values({ userId, text: cmd.text, date: today });
      await markProgressChanged(userId);
      return {
        reply: `Saved TIL: "${cmd.text}".`,
        mode: "built-in",
        cards: [{ label: "Learning", value: "Open TILs", href: "/learning" }],
        suggestions: ["How is my day going?"],
      };
    }

    case "note": {
      const [row] = await db.insert(notes).values({ userId, title: cmd.title, text: cmd.text }).returning({ id: notes.id });
      return {
        reply: `Saved note "${cmd.title}".`,
        mode: "built-in",
        cards: [{ label: "Note created", value: cmd.title, href: `/notes/${row.id}` }],
        suggestions: ["How is my day going?"],
      };
    }

    case "mood": {
      await db
        .insert(journalEntries)
        .values({ userId, date: today, mood: cmd.mood, updatedAt: new Date() })
        .onConflictDoUpdate({ target: [journalEntries.userId, journalEntries.date], set: { mood: cmd.mood, updatedAt: new Date() } });
      await markProgressChanged(userId);
      return {
        reply: `Logged today's mood as ${cmd.mood}/5.`,
        mode: "built-in",
        cards: [{ label: "Journal", value: `Mood ${cmd.mood}/5`, href: "/journal" }],
        suggestions: ["How is my day going?"],
      };
    }
  }
}

async function callOptionalLlm(
  provider: "gemini" | "openai",
  systemPrompt: string,
  history: ChatTurn[],
  message: string,
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      if (provider === "gemini") {
        const key = process.env.GEMINI_API_KEY;
        const contents = [
          ...history.slice(-8).map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: h.content }],
          })),
          { role: "user", parts: [{ text: message }] },
        ];
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key!)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { maxOutputTokens: 350, temperature: 0.5 },
            }),
          },
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
      }

      const key = process.env.OPENAI_API_KEY;
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
            { role: "user", content: message },
          ],
          max_tokens: 350,
          temperature: 0.5,
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return json.choices?.[0]?.message?.content?.trim() || null;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}
