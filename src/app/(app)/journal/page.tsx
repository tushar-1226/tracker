import type { Metadata } from "next";
import { JournalView } from "@/components/journal/journal-view";
import { getCurrentUser } from "@/lib/auth/dal";
import { isDay } from "@/lib/dates";
import { computeCrossModuleInsights } from "@/lib/growth";
import { dayCompletion } from "@/lib/habits/stats";
import { logMap } from "@/lib/habits/view";
import { listWorkouts } from "@/server/queries/gym";
import { listHabits } from "@/server/queries/habits";
import { listEntries } from "@/server/queries/journal";
import { listSessions } from "@/server/queries/learning";
import { getToday } from "@/server/today";

export const metadata: Metadata = { title: "Journal" };

const MIN_EACH = 3;
void MIN_EACH;

export default async function JournalPage({ searchParams }: PageProps<"/journal">) {
  const user = await getCurrentUser();
  const [today, entries, params, workouts, habits, sessions] = await Promise.all([
    getToday(),
    listEntries(user.id),
    searchParams,
    listWorkouts(user.id),
    listHabits(user.id),
    listSessions(user.id),
  ]);
  const date = isDay(params.date) && params.date <= today ? params.date : today;

  const gymDays = new Set(workouts.filter((w) => w.finishedAt).map((w) => w.date));
  const studyDays = new Set(sessions.map((s) => s.date));
  const items = habits.map((h) => ({ habit: h, logs: logMap(h) }));
  const perfectDays = new Set(entries.map((e) => e.date).filter((d) => dayCompletion(items, d).ratio === 1));
  const insights = computeCrossModuleInsights({ entries, gymDays, studyDays, perfectDays });

  return (
    <JournalView
      today={today}
      date={date}
      entries={entries}
      insights={insights.slice(0, 4)}
      weekStartsOn={user.settings.weekStartsOn ?? 1}
    />
  );
}

