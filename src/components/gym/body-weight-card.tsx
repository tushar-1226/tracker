"use client";

import { List, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { ChartCard } from "@/components/charts/chart-card";
import { LineChart } from "@/components/charts/line-chart";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type Day, toDate, formatDate } from "@/lib/dates";
import type { Units } from "@/lib/fitness";
import { enqueue, isOffline } from "@/lib/offline/outbox";
import { deleteBodyMetric, logBodyMetric } from "@/server/actions/gym";

const short = (d: Day) => formatDate(toDate(d), { day: "numeric", month: "short", timeZone: "UTC" });

/** Body weight trend (display units) with a quick log dialog and a list of entries to delete from. */
export function BodyWeightCard({
  points,
  units,
  today,
}: {
  points: { id: string; date: Day; weight: number; bodyFat: number | null }[];
  units: Units;
  today: Day;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  const [state, action, pending] = useActionState(async (prev: unknown, fd: FormData) => {
    const queue = () => {
      const fields = Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$ACTION"))) as Record<string, string>;
      enqueue({ kind: "weight", fields });
      emitTrackNotification({ title: "Weight saved on device", url: "/gym", tag: "body-weight" });
      setOpen(false);
      return { ok: true };
    };
    if (!navigator.onLine) return queue();
    try {
      const res = await logBodyMetric(prev, fd);
      if ("ok" in res) {
        emitTrackNotification({ title: "Weight logged", body: `${fd.get("weight")} ${units} saved.`, url: "/gym", tag: "body-weight" });
        setOpen(false);
      }
      return res;
    } catch (e) {
      if (isOffline(e)) return queue();
      throw e;
    }
  }, null);

  const latest = points.at(-1);
  const first = points[0];
  const change = latest && first && points.length > 1 ? Math.round((latest.weight - first.weight) * 10) / 10 : null;

  return (
    <ChartCard
      title="Body weight"
      className="h-full"
      subtitle={
        latest ? (
          <span>
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              {latest.weight} {units}
            </span>
            {change !== null && change !== 0 && (
              <span className="ml-2">
                {change > 0 ? "+" : ""}
                {change} {units} since {short(first.date)}
              </span>
            )}
          </span>
        ) : (
          "Log your weight to see the trend"
        )
      }
      table={{
        columns: ["Date", `Weight (${units})`, "Body fat"],
        rows: [...points].reverse().map((p) => [short(p.date), p.weight, p.bodyFat ? `${p.bodyFat}%` : "—"]),
      }}
    >
      {points.length > 1 ? (
        <LineChart
          ariaLabel="Body weight over time"
          labels={points.map((p) => short(p.date))}
          series={[{ name: "Weight", tone: "fg", values: points.map((p) => p.weight) }]}
          format={(v) => `${v} ${units}`}
          formatAxis={(v) => String(v)}
          height={160}
          baseline="fit"
        />
      ) : (
        <div className="flex h-24 items-center justify-center rounded-2xl bg-foreground/[0.035] text-sm text-muted">
          {points.length ? "One more entry and the line appears." : "No entries yet."}
        </div>
      )}
      <div className="mt-4 flex gap-2">
      <Dialog open={open} onOpenChange={(o) => (setOpen(o), o && setKey((k) => k + 1))}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="flex-1">
            <Plus /> Log weight
          </Button>
        </DialogTrigger>
        <DialogContent title="Log body metrics">
          <form key={key} action={action} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="bm-weight">Weight ({units})</Label>
                <Input id="bm-weight" name="weight" inputMode="decimal" defaultValue={latest?.weight ?? ""} autoFocus />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bm-fat">Body fat % (optional)</Label>
                <Input id="bm-fat" name="bodyFat" inputMode="decimal" defaultValue={latest?.bodyFat ?? ""} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bm-date">Date</Label>
              <Input id="bm-date" name="date" type="date" defaultValue={today} max={today} />
            </div>
            {state && "message" in state && <p className="text-xs text-muted">— {state.message}</p>}
            {state && "errors" in state && <p className="text-xs text-muted">— Check the values</p>}
            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending ? <LoaderCircle className="animate-spin" /> : "Save"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      {points.length > 0 && <EntriesDialog points={points} units={units} />}
      </div>
    </ChartCard>
  );
}

/** Every entry the chart shows, newest first, each with a delete button. Logging the same date again edits it. */
function EntriesDialog({ points, units }: { points: { id: string; date: Day; weight: number; bodyFat: number | null }[]; units: Units }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <List /> Entries
        </Button>
      </DialogTrigger>
      <DialogContent title="Weight entries" description="To change an entry, log that date again.">
        <ul className="-mx-1 max-h-[60vh] space-y-1 overflow-y-auto">
          {[...points].reverse().map((p) => (
            <EntryRow key={p.id} entry={p} units={units} />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function EntryRow({ entry, units }: { entry: { id: string; date: Day; weight: number; bodyFat: number | null }; units: Units }) {
  const [pending, startTransition] = useTransition();
  return (
    <li className="flex items-center gap-3 rounded-xl px-1 py-1.5 text-sm">
      <span className="w-16 text-muted">{short(entry.date)}</span>
      <span className="tabular flex-1 font-medium">
        {entry.weight} {units}
        {entry.bodyFat !== null && <span className="ml-2 font-normal text-muted">{entry.bodyFat}% fat</span>}
      </span>
      <button
        type="button"
        aria-label={`Delete the entry for ${short(entry.date)}`}
        disabled={pending}
        onClick={() => startTransition(() => deleteBodyMetric(entry.id))}
        className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-subtle hover:text-foreground disabled:opacity-50"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
      </button>
    </li>
  );
}
