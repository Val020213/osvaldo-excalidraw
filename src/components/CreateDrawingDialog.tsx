"use client";

import { PlusIcon } from "lucide-react";
import { createDrawing } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export default function CreateDrawingDialog() {
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>
        <PlusIcon /> New drawing
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <form action={createDrawing} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New drawing</DialogTitle>
          </DialogHeader>
          <Input name="title" placeholder="Untitled" autoFocus aria-label="Title" />
          <DialogFooter>
            <Button type="submit">Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
