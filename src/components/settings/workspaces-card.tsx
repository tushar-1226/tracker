"use client";

import { Check, Copy, KeyRound, LogOut, Plus, Share2, Shield, Ticket, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardLabel } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { WorkspaceRole } from "@/db/schema";
import {
  acceptWorkspaceInvite,
  createInvite,
  createPasswordReset,
  createWorkspace,
  deleteWorkspace,
  leaveWorkspace,
  removeWorkspaceMember,
  renameWorkspace,
  revokeInvite,
  switchWorkspace,
  updateMemberRole,
} from "@/server/actions/workspaces";
import type { WorkspaceSummary } from "@/server/workspaces";

type PendingInvite = {
  id: string;
  token: string;
  email: string | null;
  workspaceRole?: WorkspaceRole;
  expiresAt: Date;
};

type WorkspaceDetails = {
  role: WorkspaceRole;
  members: { userId: string; name: string; email: string; role: WorkspaceRole; joinedAt: Date }[];
  pendingInvites: PendingInvite[];
} | null;

type AppUser = { id: string; name: string; email: string; role: string };

export function WorkspacesCard({
  currentUserId,
  userRole,
  workspaces,
  activeWorkspaceId,
  activeDetails,
  appInvites,
  appUsers = [],
}: {
  currentUserId: string;
  userRole: string;
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  activeDetails: WorkspaceDetails;
  appInvites: PendingInvite[];
  appUsers?: AppUser[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [wsName, setWsName] = useState("");
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const [renameText, setRenameText] = useState(activeWs?.name ?? "");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteWsId, setInviteWsId] = useState<string>(activeWorkspaceId ?? "");
  const [joinCode, setJoinCode] = useState("");
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copyLink = async (token: string, key = "last") => {
    const url = `${window.location.origin}/login?invite=${encodeURIComponent(token)}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const shareUrl = async (url: string, key = "last") => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Join my track. workspace", url });
        return;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(url);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    setError(null);
    startTransition(async () => {
      const res = await createWorkspace({ name: wsName.trim() });
      if ("error" in res && res.error) return setError(res.error);
      setWsName("");
      router.refresh();
    });
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWs || !renameText.trim()) return;
    setError(null);
    startTransition(async () => {
      const res = await renameWorkspace(activeWs.id, renameText.trim());
      if ("error" in res && res.error) return setError(res.error);
      router.refresh();
    });
  };

  const handleCreateInvite = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createInvite({
        email: inviteEmail.trim() || undefined,
        workspaceId: inviteWsId || null,
      });
      if ("error" in res && res.error) return setError(res.error);
      if ("token" in res && res.token) {
        const url = `${window.location.origin}/login?invite=${encodeURIComponent(res.token)}`;
        setLastLink(url);
        setInviteEmail("");
        router.refresh();
      }
    });
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinCode.trim();
    if (!raw) return;
    const token = raw.includes("invite=") ? new URL(raw).searchParams.get("invite") ?? raw : raw;
    setError(null);
    startTransition(async () => {
      const res = await acceptWorkspaceInvite(token);
      if ("error" in res && res.error) return setError(res.error);
      setJoinCode("");
      router.refresh();
    });
  };

  return (
    <Card className="space-y-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <CardLabel>Multi-user &amp; Workspaces</CardLabel>
          <p className="mt-1 text-sm text-muted">
            Switch between your Personal space and shared workspaces (households or teams), or invite others.
          </p>
        </div>
        <Users className="size-5 shrink-0 text-tint" />
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-foreground/[0.04] px-3.5 py-2.5 text-sm">
          {error}
        </p>
      )}

      {/* Workspace list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-2xl bg-subtle/60 px-4 py-3">
          <div>
            <p className="text-sm font-medium">Personal</p>
            <p className="text-xs text-muted">Private to your account</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={activeWorkspaceId === null ? "primary" : "soft"}
            disabled={pending || activeWorkspaceId === null}
            onClick={() => startTransition(async () => { await switchWorkspace(null); router.refresh(); })}
          >
            {activeWorkspaceId === null ? "Active" : "Switch"}
          </Button>
        </div>

        {workspaces.map((w) => {
          const active = activeWorkspaceId === w.id;
          return (
            <div key={w.id} className="flex items-center justify-between gap-3 rounded-2xl bg-subtle/60 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{w.name}</p>
                <p className="text-xs text-muted">
                  {w.role} · {w.memberCount} member{w.memberCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {w.role !== "owner" && (
                  <button
                    type="button"
                    aria-label={`Leave ${w.name}`}
                    disabled={pending}
                    onClick={() => startTransition(async () => { await leaveWorkspace(w.id); router.refresh(); })}
                    className="inline-flex size-8 items-center justify-center rounded-full bg-surface text-muted transition-colors hover:text-foreground"
                  >
                    <LogOut className="size-3.5" />
                  </button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={active ? "primary" : "soft"}
                  disabled={pending || active}
                  onClick={() => startTransition(async () => { await switchWorkspace(w.id); setRenameText(w.name); router.refresh(); })}
                >
                  {active ? "Active" : "Switch"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Active workspace admin details */}
      {activeWs && activeDetails && (
        <div className="space-y-4 rounded-2xl bg-subtle/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Manage {activeWs.name}</p>
            {activeDetails.role === "owner" && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="soft"
                    disabled={pending}
                    onClick={() => startTransition(async () => { await deleteWorkspace(activeWs.id); setConfirmDelete(false); router.refresh(); })}
                  >
                    Confirm delete
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs text-muted hover:text-foreground"
                >
                  Delete workspace
                </button>
              )
            )}
          </div>

          {(activeDetails.role === "owner" || activeDetails.role === "admin") && (
            <form onSubmit={handleRename} className="flex gap-2">
              <Input
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                placeholder={activeWs.name}
                maxLength={40}
              />
              <Button type="submit" size="sm" variant="soft" disabled={pending || !renameText.trim() || renameText.trim() === activeWs.name}>
                Rename
              </Button>
            </form>
          )}

          <div className="space-y-1.5">
            <p className="text-xs text-muted">Members ({activeDetails.members.length})</p>
            {activeDetails.members.map((m) => (
              <div key={m.userId} className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {m.name} {m.userId === currentUserId && <span className="text-muted">(you)</span>}
                  </p>
                  <p className="truncate text-muted">{m.email}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-subtle px-2 py-0.5 font-medium">{m.role}</span>
                  {activeDetails.role === "owner" && m.userId !== currentUserId && m.role !== "owner" && (
                    <button
                      type="button"
                      title={m.role === "admin" ? "Demote to member" : "Promote to admin"}
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          await updateMemberRole(activeWs.id, m.userId, m.role === "admin" ? "member" : "admin");
                          router.refresh();
                        })
                      }
                      className="inline-flex size-7 items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
                    >
                      <Shield className="size-3.5" />
                    </button>
                  )}
                  {(activeDetails.role === "owner" || activeDetails.role === "admin") &&
                    m.userId !== currentUserId &&
                    m.role !== "owner" &&
                    !(activeDetails.role === "admin" && m.role === "admin") && (
                      <button
                        type="button"
                        aria-label={`Remove ${m.name}`}
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            await removeWorkspaceMember(activeWs.id, m.userId);
                            router.refresh();
                          })
                        }
                        className="inline-flex size-7 items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
                      >
                        <UserMinus className="size-3.5" />
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>

          {activeDetails.pendingInvites.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted">Pending workspace invites</p>
              {activeDetails.pendingInvites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs">
                  <span className="truncate">{inv.email ?? "Anyone with link"}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shareUrl(`${window.location.origin}/login?invite=${encodeURIComponent(inv.token)}`, inv.id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-full bg-subtle px-3 py-1 font-medium"
                    >
                      <Share2 className="size-3.5" />
                      {copiedId === inv.id ? "Copied" : "Share"}
                    </button>
                    <button
                      type="button"
                      aria-label="Revoke invite"
                      onClick={() => startTransition(async () => { await revokeInvite(inv.id); router.refresh(); })}
                      className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create workspace */}
      <form onSubmit={handleCreateWorkspace} className="flex gap-2">
        <Input
          value={wsName}
          onChange={(e) => setWsName(e.target.value)}
          placeholder="New workspace (e.g. Household, Team)"
          maxLength={40}
        />
        <Button type="submit" variant="soft" disabled={pending || !wsName.trim()}>
          <Plus className="size-4" /> Create
        </Button>
      </form>

      {/* Invite someone */}
      {(userRole === "owner" || workspaces.some((w) => w.role === "owner" || w.role === "admin")) && (
        <div className="space-y-3 border-t border-hairline pt-5">
          <div className="flex items-center gap-2 text-sm font-medium">
            <UserPlus className="size-4 text-tint" />
            Invite a person
          </div>
          <form onSubmit={handleCreateInvite} className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Optional: restrict to email"
            />
            <select
              value={inviteWsId}
              onChange={(e) => setInviteWsId(e.target.value)}
              aria-label="Invite target"
              className="h-11 rounded-2xl bg-subtle px-3 text-sm outline-none"
            >
              {userRole === "owner" && <option value="">Personal account only</option>}
              {workspaces
                .filter((w) => w.role === "owner" || w.role === "admin")
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    Join {w.name}
                  </option>
                ))}
            </select>
            <Button type="submit" disabled={pending}>
              Generate link
            </Button>
          </form>

          {lastLink && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-subtle px-3.5 py-2.5 text-xs">
              <span className="truncate font-mono">{lastLink}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shareUrl(lastLink, "last")}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-surface px-3 py-1 font-medium shadow-soft"
                >
                  <Share2 className="size-3.5 text-tint" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(lastLink);
                    setCopiedId("last");
                    setTimeout(() => setCopiedId(null), 2000);
                  }}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-surface px-3 py-1 font-medium shadow-soft"
                >
                  {copiedId === "last" ? <Check className="size-3.5 text-tint" /> : <Copy className="size-3.5" />}
                  {copiedId === "last" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          )}

          {appInvites.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-xs text-muted">Pending app invites</p>
              {appInvites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 rounded-xl bg-subtle/50 px-3 py-2 text-xs">
                  <span className="truncate">{inv.email ?? "Anyone with link"}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyLink(inv.token, inv.id)}
                      className="min-h-9 rounded-full bg-surface px-3 py-1 font-medium"
                    >
                      {copiedId === inv.id ? "Copied" : "Copy link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => shareUrl(`${window.location.origin}/login?invite=${encodeURIComponent(inv.token)}`, inv.id)}
                      aria-label="Share invite"
                      className="inline-flex size-9 items-center justify-center rounded-full bg-surface text-foreground"
                    >
                      <Share2 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Revoke invite"
                      onClick={() => startTransition(async () => { await revokeInvite(inv.id); router.refresh(); })}
                      className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Owner password recovery links */}
      {userRole === "owner" && appUsers.length > 1 && (
        <div className="space-y-2 border-t-2 border-border/20 pt-5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <KeyRound className="size-4 text-tint" />
            Password recovery
          </div>
          <p className="text-xs text-muted">Issue a 24-hour one-time password reset link for any member.</p>
          <div className="space-y-1.5">
            {appUsers
              .filter((u) => u.id !== currentUserId)
              .map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 rounded-xl border-2 border-border/30 bg-subtle/40 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{u.name}</p>
                    <p className="truncate text-muted">{u.email}</p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await createPasswordReset(u.id);
                        if ("error" in res && res.error) return setError(res.error);
                        if ("token" in res && res.token) {
                          const url = `${window.location.origin}/login?reset=${encodeURIComponent(res.token)}`;
                          setLastLink(url);
                          await navigator.clipboard.writeText(url);
                          setCopiedId(`reset-${u.id}`);
                          setTimeout(() => setCopiedId(null), 2000);
                        }
                      })
                    }
                    className="shrink-0 rounded-lg border-2 border-border bg-surface px-2.5 py-1 font-bold"
                  >
                    {copiedId === `reset-${u.id}` ? "Reset link copied" : "Copy reset link"}
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Join existing workspace with code */}
      <form onSubmit={handleJoin} className="flex gap-2 border-t border-hairline pt-5">
        <Input
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value)}
          placeholder="Have a workspace invite link or code?"
        />
        <Button type="submit" variant="soft" disabled={pending || !joinCode.trim()}>
          <Ticket className="size-4" /> Join
        </Button>
      </form>
    </Card>
  );
}
