import { PGlite } from "@electric-sql/pglite";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// Real jwt, session, DAL and settings action; the database is PGlite and the cookie jar is a Map.
const state = vi.hoisted(() => ({ db: undefined as unknown, jar: new Map<string, string>() }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => void state.jar.set(name, value),
    delete: (name: string) => void state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));

const pg = drizzle(new PGlite(), { schema });
let userId = "";

/** redirect() throws; the thrown error carries the destination. Null when it didn't redirect. */
const redirectedTo = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return null;
};

describe("session revocation", () => {
  beforeAll(async () => {
    vi.stubEnv("SESSION_SECRET", "test-secret-test-secret-test-secret");
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
    const [u] = await pg
      .insert(schema.users)
      .values({ name: "Asha", email: "asha@example.com", passwordHash: await bcrypt.hash("old password", 4) })
      .returning();
    userId = u.id;
  });

  const signIn = async (token: string) => state.jar.set("session", token);

  it("accepts a current cookie, and one issued before versions existed", async () => {
    const { encrypt } = await import("./jwt");
    const { verifySession, sessionUserId } = await import("./dal");
    await signIn(await encrypt({ userId, v: 0 }));
    expect(await verifySession()).toEqual({ userId });
    await signIn(await encrypt({ userId }));
    expect(await sessionUserId()).toBe(userId);
  });

  it("leaves sessions alone when the current password is wrong", async () => {
    const { encrypt } = await import("./jwt");
    const { changePassword } = await import("@/server/actions/settings");
    await signIn(await encrypt({ userId, v: 0 }));
    expect(await changePassword("not it", "new password")).toEqual({ error: "Current password is wrong" });
    const u = await pg.query.users.findFirst({ where: eq(schema.users.id, userId) });
    expect(u?.sessionVersion).toBe(0);
  });

  it("signs out other devices on password change, and keeps this one signed in", async () => {
    const { encrypt } = await import("./jwt");
    const { verifySession, getCurrentUser, sessionUserId } = await import("./dal");
    const { changePassword } = await import("@/server/actions/settings");

    const otherDevice = await encrypt({ userId, v: 0 });
    await signIn(await encrypt({ userId, v: 0 }));
    expect(await changePassword("old password", "new password")).toEqual({ ok: true });

    // This device: the action replaced its cookie with one at the new version.
    expect(await verifySession()).toEqual({ userId });
    expect((await getCurrentUser()).id).toBe(userId);

    // The other device: correctly signed, but revoked. Cleared (not /login, which the proxy bounces back).
    await signIn(otherDevice);
    expect(await redirectedTo(verifySession())).toContain("/api/session/clear");
    expect(await redirectedTo(getCurrentUser())).toContain("/api/session/clear");
    expect(await sessionUserId()).toBeNull();

    // So does a cookie from before versions existed.
    await signIn(await encrypt({ userId }));
    expect(await sessionUserId()).toBeNull();
  });

  it("sends a missing cookie to /login and a deleted user's cookie to be cleared", async () => {
    const { encrypt } = await import("./jwt");
    const { verifySession } = await import("./dal");
    state.jar.clear();
    expect(await redirectedTo(verifySession())).toMatch(/\/login/);
    await signIn(await encrypt({ userId: "no-such-user", v: 0 }));
    expect(await redirectedTo(verifySession())).toContain("/api/session/clear");
  });
});
