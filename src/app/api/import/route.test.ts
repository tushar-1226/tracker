import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ userId: "u1" as string | null, imported: [] as unknown[] }));
vi.mock("@/lib/auth/dal", () => ({ sessionUserId: async () => state.userId }));
vi.mock("@/server/data-transfer", () => ({
  importUserData: async (_: string, file: unknown) => {
    state.imported.push(file);
    return { habits: 0 };
  },
}));

const { POST } = await import("./route");
const MB = 1024 * 1024;

beforeEach(() => {
  state.userId = "u1";
  state.imported = [];
});

/** 51 MB streamed in 1 MB chunks, with no Content-Length header. */
function chunkedOverLimit() {
  const chunk = new Uint8Array(MB).fill(0x20);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent++ < 51) c.enqueue(chunk);
      else c.close();
    },
  });
  return new Request("http://localhost/api/import", { method: "POST", body, duplex: "half" } as RequestInit);
}

it("rejects a chunked body over 50 MB without importing it", async () => {
  const res = await POST(chunkedOverLimit());
  expect(res.status).toBe(413);
  expect(state.imported).toHaveLength(0);
});

it("imports a normal file", async () => {
  const res = await POST(new Request("http://localhost/api/import", { method: "POST", body: JSON.stringify({ app: "track" }) }));
  expect(res.status).toBe(200);
  expect(state.imported).toEqual([{ app: "track" }]);
});

it("still rejects bad JSON and missing sessions", async () => {
  expect((await POST(new Request("http://localhost/api/import", { method: "POST", body: "{nope" }))).status).toBe(400);
  state.userId = null;
  expect((await POST(new Request("http://localhost/api/import", { method: "POST", body: "{}" }))).status).toBe(401);
});
