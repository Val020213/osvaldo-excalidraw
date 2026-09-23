"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Excalidraw, hashElementsVersion, serializeAsJSON } from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { Spinner } from "@/components/ui/spinner";
import { toBinaryFiles, type Scene, type StoredFile } from "./drawing-types";

type Props = { id: string; title: string; scene: Scene; files: StoredFile[] };
type Status = "saved" | "unsaved" | "saving" | "error";

const SAVE_DELAY_MS = 1000;

export default function Editor({ id, title, scene, files }: Props) {
  const [status, setStatus] = useState<Status>("saved");
  const initialData = useMemo(
    () => ({
      elements: scene.elements as unknown as OrderedExcalidrawElement[],
      appState: scene.appState as Partial<AppState>,
      files: toBinaryFiles(files),
      scrollToContent: true,
    }),
    [scene, files],
  );

  const uploaded = useRef(new Set(files.map((f) => f.id)));
  const lastSaved = useRef<string | null>(null);
  const pending = useRef<{ elements: readonly OrderedExcalidrawElement[]; appState: AppState; files: BinaryFiles } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);

  async function save() {
    const latest = pending.current;
    if (!latest || saving.current) return;
    pending.current = null;
    saving.current = true;
    setStatus("saving");
    let failed = false;
    try {
      // "database" strips per-user UI state and leaves out image data.
      const { elements, appState } = JSON.parse(
        serializeAsJSON(latest.elements.filter((el) => !el.isDeleted), latest.appState, {}, "database"),
      ) as Scene;

      for (const el of elements) {
        const fileId = el.type === "image" ? (el.fileId as string | null) : null;
        const file = fileId ? latest.files[fileId] : undefined;
        if (!fileId || !file || uploaded.current.has(fileId)) continue;
        const res = await fetch(`/api/drawings/${id}/files`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(file),
        });
        if (!res.ok) throw new Error(`Image upload failed (${res.status})`);
        uploaded.current.add(fileId);
      }

      const res = await fetch(`/api/drawings/${id}/scene`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ elements, appState }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      setStatus(pending.current ? "unsaved" : "saved");
    } catch (err) {
      console.error(err);
      failed = true;
      pending.current ??= latest; // retried together with the next edit
      setStatus("error");
    } finally {
      saving.current = false;
      if (pending.current && !failed) schedule();
    }
  }

  function schedule() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  }

  function onChange(elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) {
    // onChange fires on every pointer move and selection; only save real edits.
    const signature = `${hashElementsVersion(elements)}:${appState.viewBackgroundColor}`;
    if (lastSaved.current === null) {
      lastSaved.current = signature; // initial render of the stored scene
      return;
    }
    if (signature === lastSaved.current) return;
    lastSaved.current = signature;
    pending.current = { elements, appState, files };
    setStatus("unsaved");
    schedule();
  }

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || saving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const label = { saved: "Saved", unsaved: "Unsaved…", saving: "Saving…", error: "Save failed, retrying on next edit" }[status];

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw
        initialData={initialData}
        onChange={onChange}
        name={title}
        renderTopRightUI={() => (
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, color: status === "error" ? "#c92a2a" : "#868e96" }}>
              {status === "saving" && <Spinner />}
              {label}
            </span>
            <Link href="/" style={{ padding: "6px 10px", borderRadius: 8, background: "#e9ecef", color: "#1e1e1e" }}>
              All drawings
            </Link>
          </div>
        )}
      />
    </div>
  );
}
