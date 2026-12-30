"use client";

import { FileSpreadsheet, LoaderCircle, Upload } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { type CsvMapping, extractCsvTransactions, guessCsvMapping, parseCsv } from "@/lib/money/csv";
import { importCsvTransactions } from "@/server/actions/money";
import { useMoney } from "./money-context";

export function CsvImportDialog() {
  const { accounts, categories, money } = useMoney();
  const activeAccounts = accounts.filter((a) => !a.archived);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState<string>("");
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const headers = useMemo(() => (rows[0] ? (hasHeader ? rows[0] : rows[0].map((_, i) => `Column ${i + 1}`)) : []), [rows, hasHeader]);
  const dataRows = useMemo(() => (hasHeader ? rows.slice(1) : rows), [rows, hasHeader]);
  const preview = useMemo(() => (mapping ? extractCsvTransactions(dataRows, mapping) : []), [dataRows, mapping]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    const parsed = parseCsv(await file.text());
    setRows(parsed);
    if (parsed[0]) setMapping(guessCsvMapping(parsed[0]));
  };

  const submit = () => {
    if (!accountId || !preview.length) return;
    setResult(null);
    startTransition(async () => {
      try {
        const { inserted } = await importCsvTransactions({
          accountId,
          categoryId: categoryId || null,
          rows: preview.slice(0, 500),
        });
        setResult(`Imported ${inserted} transaction${inserted === 1 ? "" : "s"}.`);
        setTimeout(() => {
          setOpen(false);
          setRows([]);
          setMapping(null);
          setResult(null);
        }, 900);
      } catch (err) {
        setResult((err as Error).message || "Import failed");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileSpreadsheet /> Import CSV
        </Button>
      </DialogTrigger>
      <DialogContent title="Import bank CSV" description="Map columns and import up to 500 transactions at once.">
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-subtle/60 p-6 text-center transition-colors hover:bg-subtle">
            <Upload className="size-5" />
            <span className="text-sm font-bold">{rows.length ? `${rows.length} rows loaded — pick another file` : "Choose a .csv statement"}</span>
            <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
          </label>

          {rows.length > 0 && mapping && (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-bold">Account</span>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="h-10 w-full rounded-xl border-2 border-border bg-surface px-2.5 font-medium outline-none"
                  >
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Default category (optional)</span>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="h-10 w-full rounded-xl border-2 border-border bg-surface px-2.5 font-medium outline-none"
                  >
                    <option value="">Uncategorised</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.kind})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Date column</span>
                  <select
                    value={mapping.dateCol}
                    onChange={(e) => setMapping({ ...mapping, dateCol: Number(e.target.value) })}
                    className="h-10 w-full rounded-xl border-2 border-border bg-surface px-2.5 font-medium outline-none"
                  >
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Description column</span>
                  <select
                    value={mapping.noteCol}
                    onChange={(e) => setMapping({ ...mapping, noteCol: Number(e.target.value) })}
                    className="h-10 w-full rounded-xl border-2 border-border bg-surface px-2.5 font-medium outline-none"
                  >
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
                First row is a header
              </label>

              <div className="max-h-48 overflow-auto rounded-xl border-2 border-border bg-subtle/40 p-3 text-xs">
                <p className="mb-2 font-bold">
                  Ready to import: {preview.length} transaction{preview.length === 1 ? "" : "s"}
                </p>
                {preview.slice(0, 5).map((p, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 border-t border-border/20 py-1.5">
                    <span className="truncate">
                      <span className="font-mono text-muted">{p.date}</span> · {p.note || "—"}
                    </span>
                    <span className="tabular shrink-0 font-bold">
                      {p.type === "income" ? "+" : "−"}
                      {money(p.amountMinor)}
                    </span>
                  </div>
                ))}
              </div>

              {result && <p className="rounded-xl border-2 border-border bg-tint-soft px-3 py-2 text-xs font-bold">{result}</p>}

              <Button type="button" className="w-full" disabled={pending || !preview.length || !accountId} onClick={submit}>
                {pending ? <LoaderCircle className="animate-spin" /> : `Import ${Math.min(500, preview.length)} rows`}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
