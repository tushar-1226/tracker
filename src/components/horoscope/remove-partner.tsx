"use client";

import { LoaderCircle } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { clearPartner } from "@/server/actions/horoscope";

/** Removes the saved partner, after a confirmation. */
export function RemovePartner({ name }: { name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="text-sm text-muted underline-offset-4 hover:underline">
          Remove partner
        </button>
      </DialogTrigger>
      <DialogContent title={`Remove ${name} as your partner?`} description={`“Together today” and ${name}’s saved birth details go. You can add them again from Compatibility.`}>
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button disabled={pending} onClick={() => startTransition(() => clearPartner())}>
            {pending ? <LoaderCircle className="animate-spin" /> : "Remove"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
