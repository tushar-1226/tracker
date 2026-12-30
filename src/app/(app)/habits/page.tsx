import type { Metadata } from "next";
import { HabitsBoard } from "@/components/habits/habits-board";
import { getCurrentUser } from "@/lib/auth/dal";
import { listArchivedHabits, listHabits } from "@/server/queries/habits";
import { getToday } from "@/server/today";
import { resolveActiveWorkspaceId } from "@/server/workspaces";

export const metadata: Metadata = { title: "Habits" };

export default async function HabitsPage({ searchParams }: PageProps<"/habits">) {
  const user = await getCurrentUser();
  const workspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);
  const [habits, archived, today, params] = await Promise.all([
    listHabits(user.id, workspaceId),
    listArchivedHabits(user.id, workspaceId),
    getToday(),
    searchParams,
  ]);

  return (
    <HabitsBoard
      habits={habits}
      archived={archived}
      today={today}
      weekStartsOn={user.settings.weekStartsOn ?? 1}
      openNew={params.new === "1"}
    />
  );
}
