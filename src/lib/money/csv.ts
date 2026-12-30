import { isDay, type Day } from "@/lib/dates";
import { parseAmount } from "@/lib/money/math";

export type CsvRowPreview = {
  date: Day;
  note: string;
  type: "expense" | "income";
  amountMinor: number;
};

/** Parses RFC-4180 CSV text into rows of trimmed string cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

/** Normalizes common bank statement date formats to YYYY-MM-DD, or returns null. */
export function normalizeCsvDate(raw: string): Day | null {
  const clean: string = raw.trim().split(/[ T]/)[0];
  if (isDay(clean as Day)) return clean as Day;

  // YYYY/MM/DD
  const ymd = clean.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymd) {
    const d = `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
    return isDay(d) ? d : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return isDay(d) ? d : null;
  }
  return null;
}

export type CsvMapping = {
  dateCol: number;
  noteCol: number;
  amountCol: number | null;
  debitCol: number | null;
  creditCol: number | null;
};

/** Guesses column indexes from the header row. */
export function guessCsvMapping(headers: string[]): CsvMapping {
  const low = headers.map((h) => h.toLowerCase());
  const find = (...keys: string[]) => low.findIndex((h) => keys.some((k) => h.includes(k)));
  const dateCol = Math.max(0, find("date", "txn", "posted"));
  const noteCol = Math.max(0, find("description", "narration", "memo", "particular", "note", "merchant", "payee"));
  const debitIdx = find("debit", "withdrawal", "dr", "out");
  const creditIdx = find("credit", "deposit", "cr", "in");
  const amountIdx = find("amount", "amt", "value");

  return {
    dateCol,
    noteCol: noteCol === dateCol && headers.length > 1 ? 1 : noteCol,
    amountCol: debitIdx >= 0 && creditIdx >= 0 ? null : amountIdx >= 0 ? amountIdx : headers.length > 2 ? 2 : null,
    debitCol: debitIdx >= 0 ? debitIdx : null,
    creditCol: creditIdx >= 0 ? creditIdx : null,
  };
}

/** Converts parsed CSV data rows into normalized transactions using `mapping`. */
export function extractCsvTransactions(dataRows: string[][], mapping: CsvMapping): CsvRowPreview[] {
  const out: CsvRowPreview[] = [];
  for (const r of dataRows) {
    const date = normalizeCsvDate(r[mapping.dateCol] ?? "");
    if (!date) continue;
    const note = (r[mapping.noteCol] ?? "").slice(0, 140);

    let type: "expense" | "income" | null = null;
    let amountMinor: number | null = null;

    if (mapping.amountCol !== null) {
      const raw = (r[mapping.amountCol] ?? "").replace(/[,\s]/g, "").replace(/^[^\d+-]+/, "");
      const neg = raw.startsWith("-") || /^\(.*\)$/.test(raw);
      const clean = raw.replace(/[()+-]/g, "");
      const parsed = parseAmount(clean);
      if (parsed && parsed > 0) {
        amountMinor = parsed;
        type = neg ? "expense" : "income";
      }
    } else {
      const debitRaw = mapping.debitCol !== null ? (r[mapping.debitCol] ?? "").replace(/[,\s]/g, "").replace(/^[^\d.]+/, "") : "";
      const creditRaw = mapping.creditCol !== null ? (r[mapping.creditCol] ?? "").replace(/[,\s]/g, "").replace(/^[^\d.]+/, "") : "";
      const debit = debitRaw ? parseAmount(debitRaw) : null;
      const credit = creditRaw ? parseAmount(creditRaw) : null;
      if (debit && debit > 0) {
        type = "expense";
        amountMinor = debit;
      } else if (credit && credit > 0) {
        type = "income";
        amountMinor = credit;
      }
    }

    if (type && amountMinor) out.push({ date, note, type, amountMinor });
  }
  return out;
}
