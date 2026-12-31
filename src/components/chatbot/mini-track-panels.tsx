"use client";

import { ArrowUpRight, BookOpen, Check, LoaderCircle, Scale, Smile, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Ring } from "@/components/charts/ring";
import { HabitControl } from "@/components/habits/habit-control";
import { HabitIcon } from "@/components/habits/icons";
import { useHabitLogs } from "@/components/habits/use-habit-logs";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isDone } from "@/lib/habits/stats";
import { haptic } from "@/lib/mobile";
import { formatMoney } from "@/lib/money/math";
import { enqueue, isOffline } from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";
import { logReading } from "@/server/actions/books";
import { logBodyMetric } from "@/server/actions/gym";
import { saveEntry } from "@/server/actions/journal";
import { saveTransaction } from "@/server/actions/money";
import type { MiniTrackSnapshot } from "@/server/chatbot/engine";

const MOODS = [
  [1, "Low"],
  [2, "Meh"],
  [3, "Okay"],
  [4, "Good"],
  [5, "Great"],
] as const;

/** Compact 1-tap tracker right inside the floating chatbot popup. */
export function MiniTrackTab({
  mini,
  onMutated,
}: {
  mini: MiniTrackSnapshot;
  onMutated: () => void;
}) {
  const { habits, setValue: setHabitValue } = useHabitLogs(mini.habits);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [txnType, setTxnType] = useState<"expense" | "income">("expense");
  const [weight, setWeight] = useState("");
  const [pages, setPages] = useState("");
  const [mood, setMood] = useState<number | null>(mini.todayMood);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const money = (m: number) => formatMoney(m, mini.currency);
  const defaultAccount = mini.accounts[0]?.id ?? "";

  const logTxn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount.trim() || !defaultAccount) return;
    haptic(12);
    startTransition(async () => {
      const clientId = crypto.randomUUID();
      const fields: Record<string, string> = {
        type: txnType,
        amount: amount.trim(),
        accountId: defaultAccount,
        date: mini.today,
        note: note.trim(),
      };
      const queue = () => {
        enqueue({ id: clientId, kind: "transaction", fields });
        setAmount("");
        setNote("");
        setStatus("Saved on device");
        emitTrackNotification({ title: "Saved on device", url: "/money", tag: "mini-txn" });
      };
      if (!navigator.onLine) return queue();
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.set(k, v);
      fd.set("clientId", clientId);
      try {
        const res = await saveTransaction(undefined, fd);
        if (res?.ok) {
          setAmount("");
          setNote("");
          setStatus(`Logged ${txnType}!`);
          emitTrackNotification({
            title: txnType === "income" ? "Income added" : "Expense logged",
            body: fields.note || undefined,
            url: "/money",
            tag: "mini-txn",
          });
          onMutated();
        } else {
          setStatus(res?.errors?.amount?.[0] ?? "Check amount");
        }
      } catch (err) {
        if (isOffline(err)) return queue();
        setStatus("Could not save transaction");
      }
    });
  };

  const logWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weight.trim()) return;
    haptic(10);
    startTransition(async () => {
      const fields = { date: mini.today, weight: weight.trim() };
      const queue = () => {
        enqueue({ kind: "weight", fields });
        setWeight("");
        setStatus("Saved on device");
      };
      if (!navigator.onLine) return queue();
      const fd = new FormData();
      fd.set("date", fields.date);
      fd.set("weight", fields.weight);
      try {
        await logBodyMetric(undefined, fd);
        setWeight("");
        setStatus("Weight saved!");
        emitTrackNotification({ title: "Weight logged", body: `${fields.weight} ${mini.units}`, url: "/gym", tag: "mini-weight" });
        onMutated();
      } catch (err) {
        if (isOffline(err)) return queue();
        setStatus("Check weight value");
      }
    });
  };

  const saveMood = (nextMood: number) => {
    haptic(10);
    setMood(nextMood);
    startTransition(async () => {
      const entry = { mood: nextMood, energy: null, sleepHours: null, gratitude: null, content: null };
      if (!navigator.onLine) {
        enqueue({ kind: "journal", date: mini.today, entry });
        setStatus("Saved on device");
        return;
      }
      try {
        await saveEntry(mini.today, entry);
        setStatus(`Mood ${nextMood}/5 saved`);
        emitTrackNotification({ title: "Mood logged", body: `${nextMood}/5 for today`, url: "/journal", tag: "mini-mood" });
        onMutated();
      } catch (err) {
        if (isOffline(err)) enqueue({ kind: "journal", date: mini.today, entry });
      }
    });
  };

  return (
    <div className="h-full space-y-4 overflow-y-auto p-3.5" data-lenis-prevent>
      {status && (
        <div className="flex items-center justify-between rounded-xl border-2 border-border bg-tint-soft px-3 py-1.5 text-xs font-bold">
          <span>{status}</span>
          <button type="button" onClick={() => setStatus(null)} className="text-muted">
            ×
          </button>
        </div>
      )}

      {/* Habits */}
      <section className="space-y-2 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-black tracking-wider uppercase">Today’s Habits</p>
          <Link href="/habits" className="inline-flex items-center gap-0.5 text-[11px] font-bold">
            Open <ArrowUpRight className="size-3" />
          </Link>
        </div>
        {habits.length === 0 ? (
          <p className="text-xs text-muted">No active habits yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {habits.slice(0, 6).map((h) => {
              const done = isDone(h, h.logs[mini.today]);
              return (
                <li key={h.id} className="flex items-center gap-2 rounded-xl border border-border/30 bg-surface px-2.5 py-1.5">
                  <span className="icon-chip size-7">
                    <HabitIcon name={h.icon} className="size-3.5" />
                  </span>
                  <span className={cn("min-w-0 flex-1 truncate text-xs font-bold", done && h.type !== "quit" && "text-muted line-through")}>
                    {h.name}
                  </span>
                  <HabitControl
                    habit={h}
                    value={h.logs[mini.today]}
                    onChange={(v) => {
                      setHabitValue(h.id, mini.today, v);
                      onMutated();
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Quick Money */}
      <section className="space-y-2 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase">
            <Wallet className="size-3.5 text-tint" /> Quick Money · {money(mini.spentToday)} today
          </p>
          <div className="flex gap-1">
            {(["expense", "income"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTxnType(t)}
                className={cn(
                  "rounded-md border border-border px-2 py-0.5 text-[10px] font-extrabold uppercase",
                  txnType === t ? "bg-tint text-on-tint" : "bg-surface text-foreground",
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <form onSubmit={logTxn} className="flex gap-1.5">
          <Input
            type="number"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="h-10 w-24 text-xs"
          />
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (chai, metro…)"
            className="h-10 min-w-0 flex-1 text-xs"
          />
          <Button type="submit" size="sm" className="h-10 px-3" disabled={pending || !amount.trim() || !defaultAccount}>
            {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          </Button>
        </form>
      </section>

      {/* Mood + Weight + Reading */}
      <section className="space-y-2.5 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase">
          <Smile className="size-3.5 text-tint" /> Mood Check-In
        </p>
        <div className="grid grid-cols-5 gap-1.5">
          {MOODS.map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => saveMood(val)}
              className={cn(
                "min-h-9 rounded-lg border-2 border-border text-[11px] font-extrabold transition-transform active:translate-y-0.5",
                mood === val ? "bg-tint text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)]" : "bg-surface",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={logWeight} className="flex items-center gap-1.5 pt-1">
          <Scale className="size-4 shrink-0 text-muted" />
          <Input
            type="number"
            step="0.1"
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder={mini.latestWeight !== null ? `Weight (${mini.latestWeight} ${mini.units})` : `Weight (${mini.units})`}
            className="h-9 min-w-0 flex-1 text-xs"
          />
          <Button type="submit" size="sm" variant="outline" className="h-9" disabled={pending || !weight.trim()}>
            Save
          </Button>
        </form>

        {mini.readingNow && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(pages);
              if (!Number.isFinite(n) || n <= 0) return;
              haptic(10);
              startTransition(async () => {
                if (!navigator.onLine) {
                  enqueue({ kind: "reading", bookId: mini.readingNow!.id, mode: "add", value: n, date: mini.today });
                  setPages("");
                  setStatus("Saved on device");
                  return;
                }
                await logReading(mini.readingNow!.id, "add", n, mini.today);
                setPages("");
                setStatus(`+${n} pages logged!`);
                emitTrackNotification({ title: "Reading logged", body: `+${n} pages · ${mini.readingNow!.title}`, url: `/books/${mini.readingNow!.id}`, tag: "mini-read" });
                onMutated();
              });
            }}
            className="flex items-center gap-1.5"
          >
            <BookOpen className="size-4 shrink-0 text-muted" />
            <Input
              type="number"
              min={1}
              value={pages}
              onChange={(e) => setPages(e.target.value)}
              placeholder={`Pages (${mini.readingNow.title})`}
              className="h-9 min-w-0 flex-1 text-xs"
            />
            <Button type="submit" size="sm" variant="outline" className="h-9" disabled={pending || !pages.trim()}>
              +Pages
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}

/** Tap-interactive 7-day charts & Life Score ring inside the floating chatbot popup. */
export function MiniGraphsTab({ mini }: { mini: MiniTrackSnapshot }) {
  const [habitIdx, setHabitIdx] = useState(mini.habitSeries.length - 1);
  const [spendIdx, setSpendIdx] = useState(mini.spendSeries.length - 1);
  const [lifeIdx, setLifeIdx] = useState(mini.lifeSeries.length - 1);

  const money = (m: number) => formatMoney(m, mini.currency);
  const maxSpend = Math.max(100, ...mini.spendSeries.map((d) => d.spent));
  const weekSpent = mini.spendSeries.reduce((s, d) => s + d.spent, 0);

  const selectedHabit = mini.habitSeries[habitIdx] ?? mini.habitSeries.at(-1);
  const selectedSpend = mini.spendSeries[spendIdx] ?? mini.spendSeries.at(-1);
  const selectedLife = mini.lifeSeries[lifeIdx] ?? mini.lifeSeries.at(-1);

  const parts = [
    ["Habits", mini.lifeParts.habits],
    ["Money", mini.lifeParts.money],
    ["Gym", mini.lifeParts.fitness],
    ["Learn", mini.lifeParts.learning],
    ["Read", mini.lifeParts.reading],
    ["Mind", mini.lifeParts.mind],
  ] as const;

  return (
    <div className="h-full space-y-3.5 overflow-y-auto p-3.5" data-lenis-prevent>
      {/* Life Score Ring + Module Breakdown */}
      <section className="flex items-center gap-4 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <Ring value={mini.lifeScore / 100} size={88} stroke={9}>
          <span className="tabular text-xl font-black">{mini.lifeScore}</span>
          <span className="text-[9px] font-bold text-muted">/100</span>
        </Ring>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-1.5">
          {parts.map(([label, v]) => (
            <div key={label} className="space-y-0.5">
              <div className="flex justify-between text-[10px] font-bold">
                <span>{label}</span>
                <span className="tabular text-muted">{v == null ? "—" : `${Math.round(v * 100)}%`}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full border border-border/50 bg-surface">
                <div className="h-full bg-tint" style={{ width: `${Math.round((v ?? 0) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 7-Day Habits Chart */}
      <section className="space-y-2 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-black tracking-wider uppercase">7-Day Habits</span>
          {selectedHabit && (
            <span className="tabular font-bold text-muted">
              {selectedHabit.label}: {selectedHabit.done}/{selectedHabit.due}
            </span>
          )}
        </div>
        <div className="grid h-24 grid-cols-7 items-end gap-1.5 pt-2">
          {mini.habitSeries.map((d, idx) => {
            const pct = d.due > 0 ? Math.round((d.done / d.due) * 100) : 0;
            const active = idx === habitIdx;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => {
                  haptic(6);
                  setHabitIdx(idx);
                }}
                className="flex h-full flex-col items-center justify-end gap-1"
              >
                <div className="flex w-full flex-1 items-end rounded-lg bg-surface p-0.5 border border-border/40">
                  <div
                    className={cn("w-full rounded-md transition-all", active ? "bg-tint" : "bg-foreground/70")}
                    style={{ height: `${Math.max(pct, d.done > 0 ? 12 : 4)}%` }}
                  />
                </div>
                <span className={cn("text-[10px] font-bold", active ? "text-foreground" : "text-muted")}>{d.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 7-Day Spend Chart */}
      <section className="space-y-2 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-black tracking-wider uppercase">7-Day Spend · {money(weekSpent)}</span>
          {selectedSpend && (
            <span className="tabular font-bold text-muted">
              {selectedSpend.label}: {money(selectedSpend.spent)}
            </span>
          )}
        </div>
        <div className="grid h-24 grid-cols-7 items-end gap-1.5 pt-2">
          {mini.spendSeries.map((d, idx) => {
            const pct = Math.round((d.spent / maxSpend) * 100);
            const active = idx === spendIdx;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => {
                  haptic(6);
                  setSpendIdx(idx);
                }}
                className="flex h-full flex-col items-center justify-end gap-1"
              >
                <div className="flex w-full flex-1 items-end rounded-lg bg-surface p-0.5 border border-border/40">
                  <div
                    className={cn("w-full rounded-md transition-all", active ? "bg-tint" : "bg-foreground/70")}
                    style={{ height: `${Math.max(pct, d.spent > 0 ? 12 : 4)}%` }}
                  />
                </div>
                <span className={cn("text-[10px] font-bold", active ? "text-foreground" : "text-muted")}>{d.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 7-Day Life Score Trend */}
      <section className="space-y-2 rounded-2xl border-2 border-border bg-subtle/40 p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-black tracking-wider uppercase">7-Day Life Score</span>
          {selectedLife && (
            <span className="tabular font-bold text-muted">
              {selectedLife.label}: {selectedLife.score}/100
            </span>
          )}
        </div>
        <div className="grid h-20 grid-cols-7 items-end gap-1.5 pt-1">
          {mini.lifeSeries.map((d, idx) => {
            const active = idx === lifeIdx;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => {
                  haptic(6);
                  setLifeIdx(idx);
                }}
                className="flex h-full flex-col items-center justify-end gap-1"
              >
                <div className="flex w-full flex-1 items-end rounded-lg bg-surface p-0.5 border border-border/40">
                  <div
                    className={cn("w-full rounded-md transition-all", active ? "bg-tint" : "bg-foreground/70")}
                    style={{ height: `${Math.max(d.score, d.score > 0 ? 10 : 4)}%` }}
                  />
                </div>
                <span className={cn("text-[10px] font-bold", active ? "text-foreground" : "text-muted")}>{d.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
