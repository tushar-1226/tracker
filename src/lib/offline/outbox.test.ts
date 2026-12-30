import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("offline outbox", () => {
  const store = new Map<string, string>();
  const listeners = new Set<() => void>();

  beforeEach(() => {
    store.clear();
    listeners.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    vi.stubGlobal("window", {
      addEventListener: (_e: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_e: string, cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => {
        listeners.forEach((cb) => cb());
        return true;
      },
    });
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deduplicates idempotent habit, weight, and journal entries per day while keeping distinct items", async () => {
    const { enqueue, getOutbox, dequeue } = await import("./outbox");

    enqueue({ kind: "habit", habitId: "h1", date: "2026-12-30", value: 1 });
    enqueue({ kind: "habit", habitId: "h1", date: "2026-12-30", value: 2 });
    enqueue({ kind: "weight", fields: { date: "2026-12-30", weight: "70" } });
    enqueue({ kind: "weight", fields: { date: "2026-12-30", weight: "70.5" } });
    enqueue({ kind: "journal", date: "2026-12-30", entry: { mood: 4, energy: null, sleepHours: null, gratitude: "a", content: null } });
    enqueue({ kind: "journal", date: "2026-12-30", entry: { mood: 5, energy: null, sleepHours: null, gratitude: "b", content: null } });
    const tilId = enqueue({ kind: "til", text: "Wake lock API", skillId: null });
    enqueue({ kind: "reading", bookId: "b1", mode: "add", value: 15, date: "2026-12-30" });

    const items = getOutbox();
    expect(items).toHaveLength(5);
    expect(items.find((i) => i.kind === "habit")).toMatchObject({ value: 2 });
    expect(items.find((i) => i.kind === "weight")).toMatchObject({ fields: { weight: "70.5" } });
    expect(items.find((i) => i.kind === "journal")).toMatchObject({ entry: { mood: 5, gratitude: "b" } });

    dequeue(tilId);
    expect(getOutbox()).toHaveLength(4);
  });
});
