import { CommandPaletteProvider } from "@/components/layout/command-palette";
import { AppHeader } from "@/components/layout/app-header";
import { Dock } from "@/components/layout/dock";
import { SectionScope } from "@/components/layout/section-scope";
import { SidebarRail } from "@/components/layout/sidebar-rail";
import { TimezoneSync } from "@/components/layout/timezone-sync";
import { getCurrentUser } from "@/lib/auth/dal";
import { OutboxSync } from "@/components/pwa/outbox-sync";
import { AchievementToaster } from "@/components/progress/achievement-toaster";
import { todayIn } from "@/lib/dates";
import { levelFromXp } from "@/lib/progress/levels";
import { listUnlocked, syncProgressIfDue } from "@/server/progress";
import { getTimeZone } from "@/server/today";
import { getUserWorkspaces, resolveActiveWorkspaceId } from "@/server/workspaces";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, timeZone] = await Promise.all([getCurrentUser(), getTimeZone()]);
  const today = todayIn(timeZone);
  const [synced, workspaces] = await Promise.all([syncProgressIfDue(), getUserWorkspaces(user.id)]);
  const activeWorkspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);
  const level = levelFromXp(user.xp);
  const unseen = (synced?.unlocked ?? (await listUnlocked(user.id)))
    .filter((u) => !u.seenAt)
    .sort((a, b) => a.unlockedAt.getTime() - b.unlockedAt.getTime() || a.tier - b.tier)
    .map(({ id, key, tier }) => ({ id, key, tier }));

  return (
    <CommandPaletteProvider>
      <SectionScope>
        <OutboxSync />
        <TimezoneSync serverTimeZone={timeZone} storedTimeZone={user.settings.timeZone} />
        <div className="md:flex md:min-h-dvh">
          <SidebarRail
            userName={user.name}
            level={level.level}
            levelProgress={level.progress}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            today={today}
            units={user.settings.units ?? "kg"}
          />
          <div className="min-w-0 flex-1">
            <AppHeader
              userName={user.name}
              level={level.level}
              levelProgress={level.progress}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              today={today}
              units={user.settings.units ?? "kg"}
            />
            <main className="min-h-dvh pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-14">
              <div className="mx-auto w-full max-w-6xl px-4 pt-5 md:px-8 md:pt-8">{children}</div>
            </main>
          </div>
        </div>
        <Dock userName={user.name} level={level.level} levelProgress={level.progress} />
        <AchievementToaster unlocks={unseen} />
      </SectionScope>
    </CommandPaletteProvider>
  );
}
