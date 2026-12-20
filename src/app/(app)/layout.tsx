import { CommandPaletteProvider } from "@/components/layout/command-palette";
import { AppHeader } from "@/components/layout/app-header";
import { Dock } from "@/components/layout/dock";
import { SectionScope } from "@/components/layout/section-scope";
import { TimezoneSync } from "@/components/layout/timezone-sync";
import { getCurrentUser } from "@/lib/auth/dal";
import { OutboxSync } from "@/components/pwa/outbox-sync";
import { AchievementToaster } from "@/components/progress/achievement-toaster";
import { levelFromXp } from "@/lib/progress/levels";
import { listUnlocked, syncProgressIfDue } from "@/server/progress";
import { getTimeZone } from "@/server/today";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, timeZone] = await Promise.all([getCurrentUser(), getTimeZone()]);
  // Syncs XP, achievements and goals when anything can have changed them (every mutation re-renders this
  // layout); otherwise skips the snapshot. The level comes straight from the stored XP total.
  const synced = await syncProgressIfDue();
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
        <AppHeader userName={user.name} level={level.level} levelProgress={level.progress} />
        <main className="min-h-dvh pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-8 md:pt-10">{children}</div>
        </main>
        <Dock userName={user.name} level={level.level} levelProgress={level.progress} />
        <AchievementToaster unlocks={unseen} />
      </SectionScope>
    </CommandPaletteProvider>
  );
}
