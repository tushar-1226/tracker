import type { Metadata } from "next";
import { DashboardCanvas, type DashboardCanvasData } from "@/components/dashboard/dashboard-canvas";
import { getCurrentUser } from "@/lib/auth/dal";
import { addDays, startOfWeek } from "@/lib/dates";
import { levelFromXp } from "@/lib/progress/levels";
import { getHoroscope } from "@/server/horoscope";
import { getProgress } from "@/server/progress";
import { spentOn } from "@/server/queries/money";
import { getPeriodSummaries } from "@/server/summary";
import { getToday } from "@/server/today";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const [today, workspaceId] = await Promise.all([
    getToday(),
    resolveActiveWorkspaceId(user.id, user.activeWorkspaceId),
  ]);
  const weekStartsOn = user.settings.weekStartsOn ?? 1;
  const weekStart = startOfWeek(today, weekStartsOn);

  // One batch. The progress snapshot loads the habits, workouts, sessions and books this page shows, and the
  // weekly summaries reuse them instead of loading the full history twice more; their money queries start now.
  const progressSnapshot = getProgress();
  const [snapshot, spentToday, [thisWeek, lastWeek]] = await Promise.all([
    progressSnapshot,
    spentOn(user.id, today, workspaceId),
    getPeriodSummaries(
      user.id,
      user.settings,
      [
        [weekStart, today],
        [addDays(weekStart, -7), addDays(weekStart, -1)],
      ],
      progressSnapshot.then((p) => p.summaryHistory),
      workspaceId,
    ),
  ]);

  const { habits, workouts, sessions, bookData: library, entries } = snapshot.summaryHistory;
  const studyToday = sessions.filter((s) => s.date === today).reduce((sum, s) => sum + s.minutes, 0);
  const pagesToday = library.logs.filter((l) => l.date === today).reduce((sum, l) => sum + l.pages, 0);
  const readingNow = library.books.find((b) => b.status === "reading") ?? null;
  const todayJournal = entries.find((e) => e.date === today) ?? null;
  const unlocked = [...snapshot.unlocked]
    .sort((a, b) => b.unlockedAt.getTime() - a.unlockedAt.getTime())
    .slice(0, 3)
    .map(({ key, tier }) => ({ key, tier }));

  const data: DashboardCanvasData = {
    userName: user.name,
    today,
    weekStartsOn,
    currency: user.settings.currency ?? "INR",
    units: user.settings.units ?? "kg",
    xp: user.xp,
    level: levelFromXp(user.xp),
    unlocked,
    lifeScore: snapshot.life.today ?? 0,
    lifeParts: snapshot.life.parts,
    habits,
    spentToday,
    monthlyBudgetLimit: snapshot.money.totalLimit,
    netWorth: Math.round(snapshot.lookups.netWorth * 100),
    workoutsThisWeek: workouts.filter((w) => w.finishedAt && w.date >= weekStart && w.date <= addDays(weekStart, 6)).length,
    workoutTarget: user.settings.workoutTarget ?? 3,
    trainedToday: workouts.some((w) => w.finishedAt && w.date === today),
    latestWeight: snapshot.lookups.latestWeight,
    studyToday,
    learningTarget: user.settings.learningTarget ?? 30,
    pagesToday,
    readingNow: readingNow
      ? { id: readingNow.id, title: readingNow.title, totalPages: readingNow.totalPages, pagesRead: readingNow.pagesRead }
      : null,
    todayJournal: todayJournal
      ? {
          mood: todayJournal.mood,
          energy: todayJournal.energy,
          sleepHours: todayJournal.sleepHours,
          gratitude: todayJournal.gratitude,
          content: todayJournal.content,
        }
      : null,
    goals: snapshot.goals.map((g) => ({
      id: g.id,
      title: g.title,
      progress: g.progress,
      current: g.current,
      target: g.target,
    })),
    horoscope: getHoroscope(user.settings, today),
    thisWeek,
    lastWeek,
    initialWidgets: user.settings.dashboardWidgets,
  };

  return <DashboardCanvas data={data} />;
}
