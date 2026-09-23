"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDropzone } from "react-dropzone";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { importExcalidrawFile } from "@/lib/import-excalidraw";
import { Spinner } from "@/components/ui/spinner";

export default function ImportDropzone({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setBusy(true);
    try {
      router.push(`/d/${await importExcalidrawFile(file)}`);
    } catch (err) {
      toast.error(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    // Browsers report .excalidraw files with an empty or JSON MIME type, so match on extension.
    accept: { "application/json": [".excalidraw", ".json"] },
    multiple: false,
    disabled: busy,
    onDropAccepted: ([file]) => onFile(file),
    onDropRejected: () => toast.error("Choose a single .excalidraw file"),
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors outline-none",
        "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
        isDragActive && "border-primary bg-primary/5",
        busy && "cursor-default opacity-70",
        className,
      )}
    >
      <input {...getInputProps()} />
      <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
        {busy ? <Spinner className="size-5" /> : <UploadIcon className="size-5" />}
      </div>
      <p className="text-sm font-medium">
        {busy ? "Importing…" : isDragActive ? "Drop the file here" : "Drag a .excalidraw file here"}
      </p>
      {!busy && <p className="text-xs text-muted-foreground">or click to select one</p>}
    </div>
  );
}
