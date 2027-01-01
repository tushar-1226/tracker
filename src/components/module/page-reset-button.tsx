"use client";

import { LoaderCircle, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { emitTrackNotification } from "@/components/pwa/notification-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { haptic } from "@/lib/mobile";
import { type ResetScope, resetAppData } from "@/server/actions/settings";

/** Touch-friendly "Start new" / clear button placed in page headers for clearable modules. */
export function PageResetButton({
  scope,
  label,
  description,
}: {
  scope: ResetScope;
  label: string;
  description: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      haptic(12);
      await resetAppData(scope);
      if (scope === "learning") {
        try {
          localStorage.removeItem("track.focus");
        } catch {}
      }
      setOpen(false);
      emitTrackNotification({ title: `${label} cleared`, body: "Ready for a fresh start." });
      router.refresh();
    });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          haptic(8);
          setOpen(true);
        }}
        title={`Clear ${label} data and start new`}
      >
        <RotateCcw className="size-4" />
        <span>Start new</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Clear ${label} & start new?`} description={description}>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="button" onClick={confirm} disabled={pending}>
              {pending ? <LoaderCircle className="size-4 animate-spin" /> : "Clear & start new"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
