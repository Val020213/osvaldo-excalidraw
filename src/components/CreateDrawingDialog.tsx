"use client";

import { useFormStatus } from "react-dom";
import { PlusIcon } from "lucide-react";
import { createDrawing } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending && <Spinner />} Create
    </Button>
  );
}

export default function CreateDrawingDialog({ variant }: { variant?: "default" | "outline" }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant={variant} />}>
        <PlusIcon /> New drawing
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <form action={createDrawing} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New drawing</DialogTitle>
          </DialogHeader>
          <Input name="title" placeholder="Untitled" autoFocus aria-label="Title" />
          <DialogFooter>
            <SubmitButton />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
