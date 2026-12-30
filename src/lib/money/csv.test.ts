import { describe, expect, it } from "vitest";
import { extractCsvTransactions, guessCsvMapping, normalizeCsvDate, parseCsv } from "./csv";

describe("CSV bank statement parser", () => {
  it("parses quoted cells and CRLF line endings", () => {
    const rows = parseCsv('Date,Description,Amount\r\n"2026-12-01","Coffee, ""Latte""",-250.50\r\n2026-12-02,Salary,50000');
    expect(rows).toEqual([
      ["Date", "Description", "Amount"],
      ["2026-12-01", 'Coffee, "Latte"', "-250.50"],
      ["2026-12-02", "Salary", "50000"],
    ]);
  });

  it("normalizes DD/MM/YYYY and YYYY-MM-DD dates", () => {
    expect(normalizeCsvDate("30/12/2026")).toBe("2026-12-30");
    expect(normalizeCsvDate("05-01-2026 14:22:00")).toBe("2026-01-05");
    expect(normalizeCsvDate("2026-12-30")).toBe("2026-12-30");
    expect(normalizeCsvDate("not-a-date")).toBeNull();
  });

  it("extracts signed amounts and separate debit/credit columns", () => {
    const signed = parseCsv("Date,Narration,Amount\n30/12/2026,Uber,-340.00\n29/12/2026,Refund,120.50");
    const m1 = guessCsvMapping(signed[0]);
    expect(extractCsvTransactions(signed.slice(1), m1)).toEqual([
      { date: "2026-12-30", note: "Uber", type: "expense", amountMinor: 34000 },
      { date: "2026-12-29", note: "Refund", type: "income", amountMinor: 12050 },
    ]);

    const split = parseCsv("Txn Date,Particulars,Debit,Credit\n30/12/2026,Groceries,1250,\n29/12/2026,Bonus,,5000");
    const m2 = guessCsvMapping(split[0]);
    expect(extractCsvTransactions(split.slice(1), m2)).toEqual([
      { date: "2026-12-30", note: "Groceries", type: "expense", amountMinor: 125000 },
      { date: "2026-12-29", note: "Bonus", type: "income", amountMinor: 500000 },
    ]);
  });
});
