"use client";

import { Dumbbell, GraduationCap, NotebookPen, Plus, Receipt, Scale, StickyNote, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import type { Day } from "@/lib/dates";
import { enqueue, isOffline } from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";
import { logBodyMetric, startWorkout } from "@/server/actions/gym";
import { addTil } from "@/server/actions/learning";
import { createNote } from "@/server/actions/notes";

export function QuickAdd({
  today,
  units,
  className,
}: {
  today: Day;
  units: "kg" | "lb";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"jump" | "weight" | "til">("jump");
  const [weight, setWeight] = useState("");
  const [til, setTil] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const submitWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weight.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const fields = { date: today, weight: weight.trim() };
      const queueWeight = () => {
        enqueue({ kind: "weight", fields });
        setWeight("");
        setFeedback("Saved on device.");
        emitTrackNotification({ title: "Weight saved on device", url: "/gym", tag: "quick-weight" });
        setTimeout(() => {
          setOpen(false);
          setFeedback(null);
        }, 700);
      };
      if (!navigator.onLine) return queueWeight();
      const fd = new FormData();
      fd.set("date", fields.date);
      fd.set("weight", fields.weight);
      try {
        const res = await logBodyMetric(undefined, fd);
        if ("message" in res && res.message) return setFeedback(res.message);
        setWeight("");
        setFeedback("Weight logged.");
        emitTrackNotification({ title: "Weight logged", body: `${fields.weight} ${units}`, url: "/gym", tag: "quick-weight" });
        router.refresh();
        setTimeout(() => {
          setOpen(false);
          setFeedback(null);
        }, 600);
      } catch (e) {
        if (isOffline(e)) return queueWeight();
        setFeedback("Could not log weight.");
      }
    });
  };

  const submitTil = (e: React.FormEvent) => {
    e.preventDefault();
    if (!til.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const text = til.trim();
      const queueTil = () => {
        enqueue({ kind: "til", text, skillId: null });
        setTil("");
        setFeedback("Saved on device.");
        emitTrackNotification({ title: "TIL saved on device", body: text, url: "/learning", tag: "quick-til" });
        setTimeout(() => {
          setOpen(false);
          setFeedback(null);
        }, 700);
      };
      if (!navigator.onLine) return queueTil();
      try {
        await addTil(text, null);
        setTil("");
        setFeedback("TIL saved.");
        emitTrackNotification({ title: "TIL saved", body: text, url: "/learning", tag: "quick-til" });
        router.refresh();
        setTimeout(() => {
          setOpen(false);
          setFeedback(null);
        }, 600);
      } catch (e) {
        if (isOffline(e)) return queueTil();
        setFeedback("Could not save TIL.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setFeedback(null); }}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Quick add"
          className={cn(
            "inline-flex size-9 items-center justify-center rounded-xl border-2 border-border bg-tint text-on-tint shadow-[2px_2px_0_0_var(--shadow-color)] transition-transform hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_0_var(--shadow-color)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
            className,
          )}
        >
          <Plus className="size-4" strokeWidth={2.2} />
        </button>
      </DialogTrigger>
      <DialogContent title="Quick log" description="Log something in seconds from anywhere.">
        <Segmented
          value={tab}
          onChange={(v) => { setTab(v); setFeedback(null); }}
          options={[
            { value: "jump", label: "Shortcuts" },
            { value: "weight", label: "Weight" },
            { value: "til", label: "TIL" },
          ]}
          className="mb-5 w-full"
        />

        {tab === "jump" && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => go("/money?add=expense")}
              className="flex flex-col items-start gap-2 rounded-2xl bg-subtle/70 p-4 text-left transition-transform active:scale-95 hover:bg-subtle"
            >
              <Receipt className="size-5 text-tint" />
              <span className="text-sm font-medium">Log expense</span>
            </button>
            <button
              type="button"
              onClick={() => go("/money?add=income")}
              className="flex flex-col items-start gap-2 rounded-2xl bg-subtle/70 p-4 text-left transition-transform active:scale-95 hover:bg-subtle"
            >
              <Wallet className="size-5 text-tint" />
              <span className="text-sm font-medium">Log income</span>
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => startTransition(async () => { setOpen(false); await startWorkout(); })}
              className="flex flex-col items-start gap-2 rounded-2xl bg-subtle/70 p-4 text-left transition-transform active:scale-95 hover:bg-subtle"
            >
              <Dumbbell className="size-5 text-tint" />
              <span className="text-sm font-medium">Start workout</span>
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => startTransition(async () => { setOpen(false); await createNote(); })}
              className="flex flex-col items-start gap-2 rounded-2xl bg-subtle/70 p-4 text-left transition-transform active:scale-95 hover:bg-subtle"
            >
              <StickyNote className="size-5 text-tint" />
              <span className="text-sm font-medium">New note</span>
            </button>
            <button
              type="button"
              onClick={() => go("/journal")}
              className="col-span-2 flex items-center gap-3 rounded-2xl bg-subtle/70 p-4 text-left transition-transform active:scale-95 hover:bg-subtle"
            >
              <NotebookPen className="size-5 text-tint" />
              <span className="text-sm font-medium">Today’s journal &amp; mood check-in</span>
            </button>
          </div>
        )}

        {tab === "weight" && (
          <form onSubmit={submitWeight} className="space-y-4">
            <div className="flex items-center gap-2">
              <Scale className="size-4 text-muted" />
              <Input
                type="number"
                step="0.1"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder={`Today's weight (${units})`}
                autoFocus
              />
            </div>
            {feedback && <p className="text-xs text-tint-ink">{feedback}</p>}
            <Button type="submit" className="w-full" disabled={pending || !weight.trim()}>
              Save weight ({today})
            </Button>
          </form>
        )}

        {tab === "til" && (
          <form onSubmit={submitTil} className="space-y-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="size-4 text-muted" />
              <Input
                value={til}
                onChange={(e) => setTil(e.target.value)}
                placeholder="What did you learn today?"
                maxLength={500}
                autoFocus
              />
            </div>
            {feedback && <p className="text-xs text-tint-ink">{feedback}</p>}
            <Button type="submit" className="w-full" disabled={pending || !til.trim()}>
              Save TIL
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
