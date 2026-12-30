"use client";

import { Check, ChevronDown, User, Users } from "lucide-react";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { switchWorkspace } from "@/server/actions/workspaces";
import type { WorkspaceSummary } from "@/server/workspaces";
import { DropdownMenu } from "radix-ui";

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  className,
}: {
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (!workspaces.length) return null;

  const active = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;

  const choose = (id: string | null) => {
    if (id === (active?.id ?? null)) return;
    startTransition(async () => {
      await switchWorkspace(id);
      router.refresh();
    });
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          disabled={pending}
          aria-label="Switch space"
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-border bg-subtle px-3 text-xs font-bold text-foreground shadow-[2px_2px_0_0_var(--shadow-color)] transition-transform active:translate-y-0.5 active:shadow-none disabled:opacity-60",
            className,
          )}
        >
          {active ? <Users className="size-3.5 text-tint" /> : <User className="size-3.5 text-muted" />}
          <span className="max-w-[7.5rem] truncate">{active ? active.name : "Personal"}</span>
          <ChevronDown className="size-3 text-muted" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="z-50 min-w-[200px] rounded-xl border-2 border-border bg-surface p-1.5 shadow-[4px_4px_0_0_var(--shadow-color)] animate-[fade-in_150ms_ease-out]"
        >
          <DropdownMenu.Item
            onSelect={() => choose(null)}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm outline-none transition-colors hover:bg-subtle focus:bg-subtle"
          >
            <span className="flex items-center gap-2">
              <User className="size-4 text-muted" />
              Personal
            </span>
            {!active && <Check className="size-4 text-tint" />}
          </DropdownMenu.Item>
          {workspaces.map((w) => (
            <DropdownMenu.Item
              key={w.id}
              onSelect={() => choose(w.id)}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm outline-none transition-colors hover:bg-subtle focus:bg-subtle"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Users className="size-4 shrink-0 text-tint" />
                <span className="truncate">{w.name}</span>
              </span>
              {active?.id === w.id && <Check className="size-4 shrink-0 text-tint" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
