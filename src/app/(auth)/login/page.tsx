import type { Metadata } from "next";
import { connection } from "next/server";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { hasAnyUser } from "@/server/queries/users";
import { getInvitePreview, getPasswordResetPreview } from "@/server/workspaces";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; reset?: string }>;
}) {
  await connection();
  const [{ invite: inviteParam, reset: resetParam }, hasUser] = await Promise.all([searchParams, hasAnyUser()]);
  const inviteToken = inviteParam?.trim() || undefined;
  const resetToken = resetParam?.trim() || undefined;
  const [invite, reset] = await Promise.all([
    inviteToken ? getInvitePreview(inviteToken) : Promise.resolve(null),
    resetToken ? getPasswordResetPreview(resetToken) : Promise.resolve(null),
  ]);
  const mode = resetToken ? "reset" : !hasUser || inviteToken ? "signup" : "login";

  return (
    <div className="relative grid min-h-dvh lg:grid-cols-2">
      <ThemeToggle className="fixed top-4 right-4 z-10" />

      <section className="relative m-4 hidden overflow-hidden rounded-2xl border-2 border-border bg-[#facc15] p-12 text-[#111111] shadow-[6px_6px_0_0_var(--shadow-color)] lg:flex lg:flex-col lg:justify-between">
        <p className="inline-flex w-fit items-center gap-2 rounded-xl border-2 border-[#111111] bg-white px-3.5 py-1.5 text-lg font-black tracking-tight shadow-[3px_3px_0_0_#111111]">
          track<span className="text-[#8b5cf6]">.</span>
        </p>
        <div>
          <h2 className="text-6xl leading-[1.0] font-black tracking-tight">
            Small days,
            <br />
            tracked honestly,
            <br />
            <span className="inline-block bg-[#111111] px-3 py-1 text-[#facc15]">add up.</span>
          </h2>
          <p className="mt-8 max-w-sm border-t-2 border-[#111111] pt-4 text-sm font-bold">
            Habits, money, gym, learning, books and notes — one bold place to see real progress.
          </p>
        </div>
        <Grid />
      </section>

      <section className="flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-md rounded-2xl border-2 border-border bg-surface p-7 shadow-[6px_6px_0_0_var(--shadow-color)] sm:p-10">
          <AuthForm
            initialMode={mode}
            hasUser={hasUser}
            inviteToken={inviteToken}
            invitePreview={invite ? { email: invite.email, workspaceName: invite.workspaceName } : null}
            resetToken={resetToken}
            resetEmail={reset?.email ?? null}
          />
        </div>
      </section>
    </div>
  );
}

/** Decorative contribution grid in grayscale. */
function Grid() {
  const cells = Array.from({ length: 7 * 26 }, (_, i) => {
    const v = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    return Math.abs(v);
  });
  return (
    <div className="grid w-fit grid-flow-col grid-rows-7 gap-1" aria-hidden>
      {cells.map((v, i) => (
        <span key={i} className="size-2.5 rounded-[2px] border border-[#111111]/40 bg-[#111111]" style={{ opacity: 0.12 + v * 0.85 }} />
      ))}
    </div>
  );
}
