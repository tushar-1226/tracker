"use client";

import { ArrowRight, LoaderCircle, Ticket } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { Magnetic } from "@/components/motion/magnetic";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, signup } from "@/server/actions/auth";

export function AuthForm({
  initialMode,
  hasUser,
  inviteToken,
  invitePreview,
}: {
  initialMode: "login" | "signup";
  hasUser: boolean;
  inviteToken?: string;
  invitePreview?: { email: string | null; workspaceName: string | null } | null;
}) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [state, action, pending] = useActionState(mode === "login" ? login : signup, undefined);
  const errors = state?.errors;

  // Reaching the login screen means signed out: drop offline copies of personal pages.
  useEffect(() => {
    navigator.serviceWorker?.controller?.postMessage({ type: "track:clear-cache" });
  }, []);

  return (
    <Stagger className="w-full max-w-sm">
      <StaggerItem>
        <p className="mb-10 text-xl font-semibold tracking-tight lg:hidden">
          track<span className="text-muted">.</span>
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          {mode === "login" ? "Welcome back." : invitePreview?.workspaceName ? `Join ${invitePreview.workspaceName}.` : "Let’s set you up."}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {mode === "login"
            ? "Log in to keep your streaks alive."
            : hasUser
              ? "Create your account using an invite link or code."
              : "Create the owner account for this tracker."}
        </p>
        {mode === "signup" && invitePreview && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-subtle px-3.5 py-1.5 text-xs font-medium">
            <Ticket className="size-3.5 text-muted" />
            <span>{invitePreview.workspaceName ? `Invite to ${invitePreview.workspaceName}` : "Valid invite"}</span>
          </div>
        )}
      </StaggerItem>

      <form action={action} className="mt-10 space-y-5" noValidate>
        {mode === "signup" && hasUser && (
          <StaggerItem>
            <Field id="invite" label="Invite code" error={errors?.invite?.[0]}>
              <Input
                id="invite"
                name="invite"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                defaultValue={state?.values?.invite ?? inviteToken ?? ""}
                placeholder="Paste invite code"
                aria-invalid={!!errors?.invite}
              />
            </Field>
          </StaggerItem>
        )}
        {mode === "signup" && (
          <StaggerItem>
            <Field id="name" label="Name" error={errors?.name?.[0]}>
              <Input id="name" name="name" autoComplete="name" autoCapitalize="words" enterKeyHint="next" defaultValue={state?.values?.name} placeholder="Your name" aria-invalid={!!errors?.name} />
            </Field>
          </StaggerItem>
        )}
        <StaggerItem>
          <Field id="email" label="Email" error={errors?.email?.[0]}>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              defaultValue={state?.values?.email ?? invitePreview?.email ?? ""}
              placeholder="you@example.com"
              aria-invalid={!!errors?.email}
            />
          </Field>
        </StaggerItem>
        <StaggerItem>
          <Field id="password" label="Password" error={errors?.password?.[0]}>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="••••••••"
              aria-invalid={!!errors?.password}
            />
          </Field>
        </StaggerItem>

        {state?.message && (
          <p role="alert" className="rounded-xl bg-foreground/[0.035] px-4 py-3 text-sm">
            {state.message}
          </p>
        )}

        <StaggerItem className="pt-2">
          <Magnetic className="w-full">
            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <>
                  {mode === "login" ? "Log in" : "Create account"}
                  <ArrowRight />
                </>
              )}
            </Button>
          </Magnetic>
        </StaggerItem>
      </form>

      {hasUser && (
        <div className="mt-6 text-center text-sm text-muted">
          {mode === "login" ? (
            <button type="button" onClick={() => setMode("signup")} className="underline-offset-4 hover:text-foreground hover:underline">
              Have an invite code? Create an account
            </button>
          ) : (
            <button type="button" onClick={() => setMode("login")} className="underline-offset-4 hover:text-foreground hover:underline">
              Already have an account? Log in
            </button>
          )}
        </div>
      )}
    </Stagger>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-muted">— {error}</p>}
    </div>
  );
}
