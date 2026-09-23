"use client";

import dynamic from "next/dynamic";

// Excalidraw touches `window` at import time, so it must never render on the server.
const loading = () => <div style={{ padding: 24, color: "#868e96" }}>Loading…</div>;

export const EditorClient = dynamic(() => import("./Editor"), { ssr: false, loading });
export const ViewerClient = dynamic(() => import("./Viewer"), { ssr: false, loading });
