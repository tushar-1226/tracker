"use client";

import { ArrowRight, KeyRound, LoaderCircle, Ticket } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { Magnetic } from "@/components/motion/magnetic";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, resetPasswordWithToken, signup } from "@/server/actions/auth";

export function AuthForm({
  initialMode,
  hasUser,
  inviteToken,
  invitePreview,
  resetToken,
  resetEmail,
}: {
  initialMode: "login" | "signup" | "reset";
  hasUser: boolean;
  inviteToken?: string;
  invitePreview?: { email: string | null; workspaceName: string | null } | null;
  resetToken?: string;
  resetEmail?: string | null;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "reset">(initialMode);
  const [state, action, pending] = useActionState(
    mode === "login" ? login : mode === "reset" ? resetPasswordWithToken : signup,
    undefined,
  );
  const errors = state?.errors;

  useEffect(() => {
    navigator.serviceWorker?.controller?.postMessage({ type: "track:clear-cache" });
  }, []);

  return (
    <Stagger className="w-full max-w-sm">
      <StaggerItem>
        <p className="mb-10 text-xl font-black tracking-tight lg:hidden">
          track<span className="text-tint">.</span>
        </p>
        <h1 className="text-4xl font-black tracking-tight">
          {mode === "login"
            ? "Welcome back."
            : mode === "reset"
              ? "New password."
              : invitePreview?.workspaceName
                ? `Join ${invitePreview.workspaceName}.`
                : "Let’s set you up."}
        </h1>
        <p className="mt-2 text-sm font-medium text-muted">
          {mode === "login"
            ? "Log in to keep your streaks alive."
            : mode === "reset"
              ? resetEmail
                ? `Choose a fresh password for ${resetEmail}.`
                : "Choose a new password for your account."
              : hasUser
                ? "Create your account using an invite link or code."
                : "Create the owner account for this tracker."}
        </p>
        {mode === "signup" && invitePreview && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-xl border-2 border-border bg-tint-soft px-3.5 py-1.5 text-xs font-bold">
            <Ticket className="size-3.5" />
            <span>{invitePreview.workspaceName ? `Invite to ${invitePreview.workspaceName}` : "Valid invite"}</span>
          </div>
        )}
        {mode === "reset" && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-xl border-2 border-border bg-tint-soft px-3.5 py-1.5 text-xs font-bold">
            <KeyRound className="size-3.5" />
            <span>{resetEmail ? "Valid reset link" : "Reset link invalid or expired"}</span>
          </div>
        )}
      </StaggerItem>

      <form action={action} className="mt-8 space-y-5" noValidate>
        {mode === "reset" && <input type="hidden" name="token" value={resetToken ?? ""} />}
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
        {mode !== "reset" && (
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
        )}
        <StaggerItem>
          <Field id="password" label={mode === "reset" ? "New password" : "Password"} error={errors?.password?.[0]}>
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
          <p role="alert" className="rounded-xl border-2 border-border bg-subtle px-4 py-3 text-sm font-semibold">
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
                  {mode === "login" ? "Log in" : mode === "reset" ? "Update password" : "Create account"}
                  <ArrowRight />
                </>
              )}
            </Button>
          </Magnetic>
        </StaggerItem>
      </form>

      {hasUser && (
        <div className="mt-6 text-center text-sm font-medium text-muted">
          {mode === "login" ? (
            <button type="button" onClick={() => setMode("signup")} className="underline-offset-4 hover:text-foreground hover:underline">
              Have an invite code? Create an account
            </button>
          ) : (
            <button type="button" onClick={() => setMode("login")} className="underline-offset-4 hover:text-foreground hover:underline">
              Back to log in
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
      {error && <p className="text-xs font-semibold text-muted">— {error}</p>}
    </div>
  );
}
