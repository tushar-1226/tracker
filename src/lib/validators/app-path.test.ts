import { describe, expect, it, vi } from "vitest";
import { isAppPath } from "./app-path";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/auth/dal", () => ({ verifySession: async () => ({ userId: "u1" }), getCurrentUser: async () => ({ id: "u1" }) }));
vi.mock("@/server/push", () => ({ pushConfigured: () => false, sendToUser: async () => 0 }));
vi.mock("next/cache", () => ({ refresh: () => {} }));

const OFF_SITE = ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "javascript:alert(1)", "habits", "", " /habits"];

describe("isAppPath", () => {
  it("accepts paths in the app", () => {
    for (const p of ["/", "/habits", "/habits/abc-123", "/money?add=expense", "/notes#top", "/a//b"]) expect(isAppPath(p), p).toBe(true);
  });

  it("rejects anything a browser would open on another site, and non-paths", () => {
    for (const p of OFF_SITE) expect(isAppPath(p), JSON.stringify(p)).toBe(false);
    expect(isAppPath(null)).toBe(false);
  });
});

describe("saveReminder", () => {
  it("refuses an off-site link before touching the database", async () => {
    const { saveReminder } = await import("@/server/actions/notifications");
    const base = { kind: "custom" as const, refId: null, title: "Stretch", body: null, time: "07:00", days: [] };
    for (const url of OFF_SITE) await expect(saveReminder({ ...base, url }), JSON.stringify(url)).rejects.toThrow(/path in the app/);
  });
});
