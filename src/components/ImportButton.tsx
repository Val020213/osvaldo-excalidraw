"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type ExcalidrawFile = {
  type?: string;
  elements?: Record<string, unknown>[];
  appState?: Record<string, unknown>;
  files?: Record<string, { id: string; dataURL: string; mimeType: string; created?: number }>;
};

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${url} failed (${res.status})`);
  return res.json();
}

// Creates a new drawing from a .excalidraw file. Images are uploaded one per
// request, the same way the editor saves them.
export default function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function importFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const data = JSON.parse(await file.text()) as ExcalidrawFile;
      if (data.type !== "excalidraw" || !Array.isArray(data.elements)) {
        throw new Error("Not an .excalidraw file");
      }
      const elements = data.elements.filter((el) => !el.isDeleted);
      const { id } = (await send("/api/drawings", "POST", { title: file.name.replace(/\.(excalidraw|json)$/i, "") })) as { id: string };

      const fileIds = new Set(elements.filter((el) => el.type === "image").map((el) => el.fileId as string));
      for (const fileId of fileIds) {
        const binary = data.files?.[fileId];
        if (binary) await send(`/api/drawings/${id}/files`, "POST", binary);
      }

      const appState = { viewBackgroundColor: data.appState?.viewBackgroundColor ?? "#ffffff" };
      await send(`/api/drawings/${id}/scene`, "PUT", { elements, appState });
      router.push(`/d/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Importing…" : "Import .excalidraw"}
      </button>
      <input
        ref={input}
        type="file"
        accept=".excalidraw,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) importFile(file);
        }}
      />
      {error && <p className="w-full text-sm text-red-600">Import failed: {error}</p>}
    </>
  );
}
