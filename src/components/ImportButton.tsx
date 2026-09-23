"use client";

import { UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import ImportDropzone from "./ImportDropzone";

export default function ImportButton() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <UploadIcon /> Import
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import drawing</DialogTitle>
          <DialogDescription>Creates a new drawing from a .excalidraw file.</DialogDescription>
        </DialogHeader>
        <ImportDropzone />
      </DialogContent>
    </Dialog>
  );
}
