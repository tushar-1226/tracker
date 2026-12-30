import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const state = vi.hoisted(() => ({ db: undefined as unknown, sessions: [] as string[], ip: "10.0.0.1" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": `${state.ip}, 10.9.9.9` }) }));
vi.mock("@/db", () => ({ db: new Proxy({}, { get: (_, p) => (state.db as Record<string | symbol, unknown>)[p] }) }));
vi.mock("@/lib/auth/session", () => ({
  createSession: async (id: string) => void state.sessions.push(id),
  deleteSession: async () => {},
}));

const pg = drizzle(new PGlite(), { schema });
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
/** redirect() throws; the thrown error carries the destination. */
const redirectedTo = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return null;
};

describe("auth actions", () => {
  beforeAll(async () => {
    state.db = pg;
    await migrate(pg, { migrationsFolder: "./drizzle" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    state.ip = "10.0.0.1";
  });

  it("refuses sign-up in production until OWNER_EMAIL is set", async () => {
    const { signup } = await import("./auth");
    vi.stubEnv("NODE_ENV", "production");
    const r = await signup(undefined, form({ name: "Asha", email: "asha@example.com", password: "correct horse" }));
    expect(r?.message).toMatch(/OWNER_EMAIL/);
    expect(await pg.select().from(schema.users)).toHaveLength(0);
  });

  it("only lets OWNER_EMAIL sign up, without revealing it", async () => {
    const { signup } = await import("./auth");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_EMAIL", " Asha@Example.com ");
    const r = await signup(undefined, form({ name: "Eve", email: "eve@example.com", password: "correct horse" }));
    expect(r?.message).toBe("Sign-up is closed.");
    expect(JSON.stringify(r)).not.toContain("asha");
    expect(await pg.select().from(schema.users)).toHaveLength(0);
  });

  it("keeps what was typed (but not the password) when validation fails", async () => {
    const { signup } = await import("./auth");
    const r = await signup(undefined, form({ name: "Asha", email: "asha@example.com", password: "short" }));
    expect(r?.errors?.password).toBeTruthy();
    expect(r?.values).toEqual({ name: "Asha", email: "asha@example.com" });
    expect(JSON.stringify(r)).not.toContain("short");
  });

  it("creates the first account, signs in and redirects", async () => {
    const { signup } = await import("./auth");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OWNER_EMAIL", "asha@example.com");
    const to = await redirectedTo(signup(undefined, form({ name: "Asha", email: " Asha@Example.com ", password: "correct horse" })));
    expect(to).toContain("NEXT_REDIRECT");
    expect(to).toContain("/");
    expect(state.sessions).toHaveLength(1);
    const [u] = await pg.select().from(schema.users);
    expect(u.email).toBe("asha@example.com");
    expect(u.passwordHash).not.toContain("correct horse");
  });

  it("refuses a second account", async () => {
    const { signup } = await import("./auth");
    const r = await signup(undefined, form({ name: "B", email: "b@example.com", password: "another pass" }));
    expect(r?.message).toMatch(/already exists/);
  });

  it("logs in regardless of email case, and rejects a wrong password", async () => {
    const { login } = await import("./auth");
    const before = state.sessions.length;
    expect(await redirectedTo(login(undefined, form({ email: "ASHA@example.com", password: "correct horse" })))).toContain("NEXT_REDIRECT");
    expect(state.sessions).toHaveLength(before + 1);
    const bad = await login(undefined, form({ email: "asha@example.com", password: "nope" }));
    expect(bad?.message).toBe("Wrong email or password");
    expect(bad?.values?.email).toBe("asha@example.com");
    expect(state.sessions).toHaveLength(before + 1);
  });

  it("blocks an IP after too many wrong passwords, even with the right one, but not other IPs", async () => {
    const { login } = await import("./auth");
    const { IP_LIMIT } = await import("@/server/login-throttle");
    state.ip = "203.0.113.7";
    for (let i = 0; i < IP_LIMIT; i++) {
      expect((await login(undefined, form({ email: "asha@example.com", password: `guess ${i}` })))?.message).toBe("Wrong email or password");
    }
    const blocked = await login(undefined, form({ email: "asha@example.com", password: "correct horse" }));
    expect(blocked?.message).toMatch(/Too many attempts\. Try again in 15 minutes\./);

    state.ip = "198.51.100.2";
    expect(await redirectedTo(login(undefined, form({ email: "asha@example.com", password: "correct horse" })))).toContain("NEXT_REDIRECT");

    state.ip = "203.0.113.7";
    expect((await login(undefined, form({ email: "asha@example.com", password: "correct horse" })))?.message).toMatch(/Too many attempts/);
  }, 30_000);

  it("blocks an email guessed at from many IPs", async () => {
    const { login } = await import("./auth");
    const { EMAIL_LIMIT } = await import("@/server/login-throttle");
    for (let i = 0; i < EMAIL_LIMIT; i++) {
      state.ip = `192.0.2.${i}`;
      await login(undefined, form({ email: "asha@example.com", password: `guess ${i}` }));
    }
    state.ip = "192.0.2.250";
    expect((await login(undefined, form({ email: "asha@example.com", password: "correct horse" })))?.message).toMatch(/Too many attempts/);
  }, 60_000);

  it("lets failures expire after the window and prunes old rows", async () => {
    const t = await import("@/server/login-throttle");
    const keys = t.throttleKeys("192.0.2.99", "window@example.com");
    const start = new Date("2026-01-01T00:00:00Z");
    for (let i = 0; i < t.IP_LIMIT; i++) await t.recordLoginFailure(keys, new Date(start.getTime() + i * 1000));
    const until = await t.loginBlockedUntil(keys, new Date(start.getTime() + t.IP_LIMIT * 1000));
    // Ten failures: allowed again once the oldest leaves the window.
    expect(until?.getTime()).toBe(start.getTime() + t.LOGIN_WINDOW_MS);
    expect(await t.loginBlockedUntil(keys, until!)).toBeNull();

    await t.recordLoginFailure(["ip:other"], new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000));
    const left = await pg.select().from(schema.loginFailures).where(inArray(schema.loginFailures.key, keys));
    expect(left).toHaveLength(0);
  });

  it("shows a friendly message instead of crashing when the database fails", async () => {
    const { login } = await import("./auth");
    const real = state.db;
    state.db = new Proxy({}, { get: () => { throw new Error("connection refused"); } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await login(undefined, form({ email: "asha@example.com", password: "correct horse" }));
    state.db = real;
    spy.mockRestore();
    expect(r?.message).toMatch(/Something went wrong/);
  });

  it("allows invited users to sign up and join a shared workspace, then blocks reuse of the invite", async () => {
    const { signup } = await import("./auth");
    const [owner] = await pg.select().from(schema.users);
    const [ws] = await pg.insert(schema.workspaces).values({ name: "Household", createdBy: owner.id }).returning();
    await pg.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId: owner.id, role: "owner" });
    await pg.insert(schema.invites).values({
      token: "inv-household-1",
      email: "partner@example.com",
      workspaceId: ws.id,
      workspaceRole: "member",
      invitedBy: owner.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const wrongEmail = await signup(undefined, form({ name: "Other", email: "other@example.com", password: "correct horse", invite: "inv-household-1" }));
    expect(wrongEmail?.message).toMatch(/different email/);

    const to = await redirectedTo(signup(undefined, form({ name: "Partner", email: "partner@example.com", password: "correct horse", invite: "inv-household-1" })));
    expect(to).toContain("NEXT_REDIRECT");

    const members = await pg.select().from(schema.workspaceMembers);
    expect(members).toHaveLength(2);

    const reused = await signup(undefined, form({ name: "Again", email: "partner2@example.com", password: "correct horse", invite: "inv-household-1" }));
    expect(reused?.message).toMatch(/invalid or has expired/);
  });
});
