import { CommandPaletteProvider } from "@/components/layout/command-palette";
import { ChatbotDock } from "@/components/chatbot/chatbot-dock";
import { AppHeader } from "@/components/layout/app-header";
import { AppMain } from "@/components/layout/app-main";
import { Dock } from "@/components/layout/dock";
import { SectionScope } from "@/components/layout/section-scope";
import { SidebarRail } from "@/components/layout/sidebar-rail";
import { TimezoneSync } from "@/components/layout/timezone-sync";
import { getCurrentUser } from "@/lib/auth/dal";
import { NotificationToast } from "@/components/pwa/notification-toast";
import { OutboxSync } from "@/components/pwa/outbox-sync";
import { AchievementToaster } from "@/components/progress/achievement-toaster";
import { todayIn } from "@/lib/dates";
import { levelFromXp } from "@/lib/progress/levels";
import { listUnseenUnlocked, syncProgressIfDue } from "@/server/progress";
import { getTimeZone } from "@/server/today";
import { getUserWorkspaces } from "@/server/workspaces";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, timeZone] = await Promise.all([getCurrentUser(), getTimeZone()]);
  const today = todayIn(timeZone);
  const [synced, workspaces, unseenRows] = await Promise.all([
    syncProgressIfDue(),
    getUserWorkspaces(user.id),
    listUnseenUnlocked(user.id),
  ]);
  const activeWorkspaceId =
    user.activeWorkspaceId && workspaces.some((w) => w.id === user.activeWorkspaceId) ? user.activeWorkspaceId : null;
  const level = levelFromXp(user.xp);
  const unseen = (synced ? synced.unlocked.filter((u) => !u.seenAt) : unseenRows)
    .sort((a, b) => a.unlockedAt.getTime() - b.unlockedAt.getTime() || a.tier - b.tier)
    .map(({ id, key, tier }) => ({ id, key, tier }));

  return (
    <CommandPaletteProvider>
      <SectionScope>
        <OutboxSync />
        <NotificationToast />
        <TimezoneSync serverTimeZone={timeZone} storedTimeZone={user.settings.timeZone} />
        <div className="min-h-dvh">
          <SidebarRail
            userName={user.name}
            level={level.level}
            levelProgress={level.progress}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            today={today}
            units={user.settings.units ?? "kg"}
          />
          <AppHeader
            userName={user.name}
            level={level.level}
            levelProgress={level.progress}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            today={today}
            units={user.settings.units ?? "kg"}
          />
          <AppMain>{children}</AppMain>
        </div>
        <Dock userName={user.name} level={level.level} levelProgress={level.progress} />
        <ChatbotDock userId={user.id} userName={user.name} />
        <AchievementToaster unlocks={unseen} />
      </SectionScope>
    </CommandPaletteProvider>
  );
}
