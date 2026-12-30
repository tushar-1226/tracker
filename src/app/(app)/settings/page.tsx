import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { PageHeader } from "@/components/module/page-header";
import { InstallCard, NotificationsCard } from "@/components/settings/notifications-card";
import { AccountCard, DataCard, PreferencesCard } from "@/components/settings/preferences-card";
import { RemindersCard } from "@/components/settings/reminders-card";
import { WorkspacesCard } from "@/components/settings/workspaces-card";
import { db } from "@/db";
import { habits, pushSubscriptions, reminders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { getPendingAppInvites, getUserWorkspaces, getWorkspaceDetails, listAppUsers, resolveActiveWorkspaceId } from "@/server/workspaces";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  const activeWorkspaceId = await resolveActiveWorkspaceId(user.id, user.activeWorkspaceId);
  const [rows, habitRows, [{ devices }], workspaces, appInvites, activeDetails, appUsers] = await Promise.all([
    db.select().from(reminders).where(eq(reminders.userId, user.id)).orderBy(asc(reminders.time)),
    db
      .select({ id: habits.id, name: habits.name })
      .from(habits)
      .where(and(activeWorkspaceId ? eq(habits.workspaceId, activeWorkspaceId) : eq(habits.userId, user.id), isNull(habits.archivedAt)))
      .orderBy(asc(habits.position)),
    db.select({ devices: count() }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id)),
    getUserWorkspaces(user.id),
    user.role === "owner" ? getPendingAppInvites(user.id) : Promise.resolve([]),
    activeWorkspaceId ? getWorkspaceDetails(user.id, activeWorkspaceId) : Promise.resolve(null),
    user.role === "owner" ? listAppUsers() : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="Preferences, notifications, reminders and your data." />
      <div className="grid gap-4 md:grid-cols-2">
        <NotificationsCard deviceCount={devices} />
        <InstallCard />
      </div>
      <div className="mt-4">
        <PreferencesCard settings={user.settings} />
      </div>
      <div className="mt-4">
        <RemindersCard
          timeZone={user.settings.timeZone ?? "your time zone"}
          habits={habitRows}
          reminders={rows.map((r) => ({ id: r.id, kind: r.kind, refId: r.refId, title: r.title, body: r.body, url: r.url, time: r.time, days: r.days, enabled: r.enabled }))}
        />
      </div>
      <div className="mt-4">
        <WorkspacesCard
          currentUserId={user.id}
          userRole={user.role}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          activeDetails={activeDetails}
          appInvites={appInvites}
          appUsers={appUsers}
        />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <AccountCard name={user.name} email={user.email} />
        <DataCard />
      </div>
    </>
  );
}
