import { beforeEach, describe, expect, it, vi } from "vitest";

const selectMock = vi.fn();

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: selectMock,
        }),
      }),
    }),
  },
}));

describe("isTransientDbError", () => {
  it("matches nested Connection terminated errors and transient SQLSTATE codes", async () => {
    const { isTransientDbError } = await import("./reminders");
    const wrapped = Object.assign(new Error("Failed query"), {
      cause: Object.assign(new Error("Connection terminated due to connection timeout"), {
        cause: new Error("Connection terminated unexpectedly"),
      }),
    });
    expect(isTransientDbError(wrapped)).toBe(true);
    expect(isTransientDbError({ code: "57P01", message: "admin shutdown" })).toBe(true);
    expect(isTransientDbError(new Error("column foo does not exist"))).toBe(false);
  });
});

describe("runReminders", () => {
  beforeEach(() => {
    selectMock.mockReset();
  });

  it("retries once when the initial query fails with a transient connection timeout", async () => {
    const transient = Object.assign(new Error("Failed query"), {
      cause: new Error("Connection terminated due to connection timeout"),
    });
    selectMock.mockRejectedValueOnce(transient).mockResolvedValueOnce([]);
    const { runReminders } = await import("./reminders");
    await expect(runReminders(new Date("2026-12-30T12:00:00Z"))).resolves.toBe(0);
    expect(selectMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-transient database errors", async () => {
    selectMock.mockRejectedValueOnce(new Error("syntax error at or near SELECT"));
    const { runReminders } = await import("./reminders");
    await expect(runReminders(new Date("2026-12-30T12:00:00Z"))).rejects.toThrow(/syntax error/);
    expect(selectMock).toHaveBeenCalledTimes(1);
  });
});
