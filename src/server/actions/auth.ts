"use server";

import bcrypt from "bcryptjs";
import { count, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, deleteSession } from "@/lib/auth/session";
import { clearLoginFailures, clientIp, loginBlockedUntil, recordLoginFailure, throttleKeys } from "@/server/login-throttle";
import {
  type AuthFormState,
  loginSchema,
  signupSchema,
} from "@/lib/validators/auth";

const TRY_AGAIN = "Something went wrong on our side. Please try again in a moment.";

const tooMany = (until: Date) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
};

/**
 * Who may create the owner account. With OWNER_EMAIL set, only that address. Without it, anyone in
 * development, and nobody in production: otherwise the first stranger to open a fresh deploy owns it.
 */
function signupRefusal(email: string): string | null {
  const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (owner) return email === owner ? null : "Sign-up is closed.";
  if (process.env.NODE_ENV === "production") return "Sign-up is turned off. Set OWNER_EMAIL on the server to create the owner account.";
  return null;
}

/** Postgres unique_violation, which drizzle may wrap in a DrizzleQueryError. */
const isUniqueViolation = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string } | undefined)?.code === "23505");

const typed = (formData: FormData) => ({
  name: typeof formData.get("name") === "string" ? (formData.get("name") as string) : undefined,
  email: typeof formData.get("email") === "string" ? (formData.get("email") as string) : undefined,
});

export async function login(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const values = typed(formData);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };

  const { email, password } = parsed.data;
  try {
    const keys = throttleKeys(clientIp(await headers()), email);
    // Refuse before checking the password, so a blocked attacker learns nothing from further tries.
    const blockedUntil = await loginBlockedUntil(keys);
    if (blockedUntil) return { message: tooMany(blockedUntil), values };

    const user = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      await recordLoginFailure(keys);
      return { message: "Wrong email or password", values };
    }
    await clearLoginFailures(keys);
    await createSession(user.id, user.sessionVersion);
  } catch (e) {
    console.error("login failed:", e);
    return { message: TRY_AGAIN, values };
  }
  // redirect() works by throwing, so it must stay outside the try/catch.
  redirect("/");
}

/** Track is a personal app: signup is only allowed to create the first (owner) account. */
export async function signup(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const values = typed(formData);
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };

  const { name, email, password } = parsed.data;
  const refusal = signupRefusal(email);
  if (refusal) return { message: refusal, values };
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    // The lock makes "no account yet? create one" atomic: two sign-ups at once can't both get in.
    const userId = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('track:signup'))`);
      const [{ n }] = await tx.select({ n: count() }).from(users);
      if (n > 0) return null;
      const [user] = await tx.insert(users).values({ name, email, passwordHash }).returning({ id: users.id });
      return user.id;
    });
    if (!userId) return { message: "An account already exists. Log in instead.", values };
    await createSession(userId, 0);
  } catch (e) {
    if (isUniqueViolation(e)) return { message: "An account with this email already exists. Log in instead.", values };
    console.error("signup failed:", e);
    return { message: TRY_AGAIN, values };
  }
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
