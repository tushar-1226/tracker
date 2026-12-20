import { describe, expect, it } from "vitest";
import { formatDate, isDay, toDate } from "./dates";

describe("formatDate", () => {
  const d = toDate("2026-09-04");

  it("formats without depending on ICU", () => {
    expect(formatDate(d, { month: "short", year: "numeric", timeZone: "UTC" })).toBe("Sep 2026");
    expect(formatDate(d, { weekday: "short", day: "numeric", timeZone: "UTC" })).toBe("Fri 4");
    expect(formatDate(d, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })).toBe("Fri, 4 Sep 2026");
    expect(formatDate(d, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })).toBe("Friday, 4 September");
  });

  it("speaks Hindi", () => {
    expect(formatDate(d, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }, "hi")).toBe("शुक्रवार, 4 सितंबर");
  });
});

describe("isDay", () => {
  it("accepts real days and rejects impossible ones without throwing", () => {
    expect(isDay("2026-02-28")).toBe(true);
    expect(isDay("2028-02-29")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-01-32", "2026-1-01", "", 20260101, null]) {
      expect(isDay(bad)).toBe(false);
    }
  });
});
