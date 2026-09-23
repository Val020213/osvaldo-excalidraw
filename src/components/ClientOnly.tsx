"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";

// Excalidraw touches `window` at import time, so it must never render on the server.
const loading = () => (
  <div className="fixed inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
    <Spinner /> Loading…
  </div>
);

export const EditorClient = dynamic(() => import("./Editor"), { ssr: false, loading });
export const ViewerClient = dynamic(() => import("./Viewer"), { ssr: false, loading });
