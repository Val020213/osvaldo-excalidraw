"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useDropzone } from "react-dropzone";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { importExcalidrawFile } from "@/lib/import-excalidraw";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";

export default function ImportDropzone({
  icon = <UploadIcon />,
  title = "Drag a .excalidraw file here",
  description = "or click to select one",
  className,
}: {
  icon?: ReactNode;
  title?: string;
  description?: string;
  className?: string;
}) {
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
    <Empty
      {...getRootProps()}
      className={cn(
        "cursor-pointer border border-dashed transition-colors outline-none",
        "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
        isDragActive && "border-primary bg-primary/5",
        busy && "cursor-default opacity-70",
        className,
      )}
    >
      <input {...getInputProps()} />
      <EmptyHeader>
        <EmptyMedia variant="icon">{busy ? <Spinner /> : isDragActive ? <UploadIcon /> : icon}</EmptyMedia>
        <EmptyTitle>{busy ? "Importing…" : isDragActive ? "Drop the file here" : title}</EmptyTitle>
        {!busy && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
    </Empty>
  );
}
