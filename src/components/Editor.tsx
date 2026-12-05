"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Excalidraw, hashElementsVersion, serializeAsJSON } from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { Spinner } from "@/components/ui/spinner";
import { toBinaryFiles, type Scene, type StoredFile } from "./drawing-types";

type Props = { id: string; title: string; scene: Scene; files: StoredFile[]; revision: number };
type Status = "saved" | "unsaved" | "saving" | "error" | "conflict";
type Canvas = { elements: readonly OrderedExcalidrawElement[]; appState: AppState; files: BinaryFiles };
type SceneResponse = { scene: Scene; files: StoredFile[]; revision: number };

const SAVE_DELAY_MS = 1000;
const POLL_DELAY_MS = 3000;

function signature(elements: readonly OrderedExcalidrawElement[], appState: Partial<AppState>) {
  return JSON.stringify([
    hashElementsVersion(elements),
    appState.viewBackgroundColor,
    appState.gridModeEnabled,
    appState.gridSize,
    appState.gridStep,
  ]);
}

export default function Editor({ id, title, scene, files, revision }: Props) {
  const [status, setStatus] = useState<Status>("saved");
  const [loaded, setLoaded] = useState({ scene, files, revision });
  const initialData = useMemo(
    () => ({
      elements: loaded.scene.elements as unknown as OrderedExcalidrawElement[],
      appState: loaded.scene.appState as Partial<AppState>,
      files: toBinaryFiles(loaded.files),
      scrollToContent: true,
    }),
    [loaded],
  );

  const uploaded = useRef(new Set(files.map((file) => file.id)));
  const currentRevision = useRef(revision);
  const renderedRevision = useRef(revision);
  const conflictRevision = useRef<number | null>(null);
  const lastSignature = useRef<string | null>(null);
  const initialCanvas = useRef({ awaitingChange: true, expectElements: scene.elements.length > 0 });
  const editVersion = useRef(0);
  const pending = useRef<Canvas | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const conflicted = useRef(false);
  const interacting = useRef(false);

  function schedule() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void save();
    }, SAVE_DELAY_MS);
  }

  async function save(overwriteRevision?: number) {
    const latest = pending.current;
    if (!latest || saving.current || (conflicted.current && overwriteRevision === undefined)) return;
    pending.current = null;
    saving.current = true;
    setStatus("saving");
    let failed = false;
    try {
      // The scene excludes image data; upload referenced images before publishing it.
      const { elements, appState } = JSON.parse(
        serializeAsJSON(latest.elements.filter((element) => !element.isDeleted), latest.appState, {}, "database"),
      ) as Scene;

      for (const element of elements) {
        const fileId = element.type === "image" ? (element.fileId as string | null) : null;
        const file = fileId ? latest.files[fileId] : undefined;
        if (!fileId || uploaded.current.has(fileId)) continue;
        if (!file) throw new Error(`Missing image data for ${fileId}`);
        const response = await fetch(`/api/drawings/${id}/files`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(file),
        });
        if (!response.ok) throw new Error(`Image upload failed (${response.status})`);
        uploaded.current.add(fileId);
      }

      const response = await fetch(`/api/drawings/${id}/scene`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ elements, appState, expectedRevision: overwriteRevision ?? currentRevision.current }),
      });
      if (response.status === 409) {
        const result = (await response.json()) as { revision?: number };
        conflictRevision.current = Number.isSafeInteger(result.revision) ? result.revision! : null;
        pending.current ??= latest;
        conflicted.current = true;
        failed = true;
        setStatus("conflict");
        return;
      }
      if (!response.ok) throw new Error(`Save failed (${response.status})`);
      const result = (await response.json()) as { revision: number };
      if (!Number.isSafeInteger(result.revision)) throw new Error("Save returned an invalid revision");
      currentRevision.current = result.revision;
      conflictRevision.current = null;
      conflicted.current = false;
      setStatus(pending.current ? "unsaved" : "saved");
    } catch (error) {
      console.error(error);
      failed = true;
      pending.current ??= latest;
      setStatus("error");
    } finally {
      saving.current = false;
      if (pending.current && !failed && !conflicted.current) schedule();
    }
  }

  function onChange(epoch: number, elements: readonly OrderedExcalidrawElement[], appState: AppState, binaryFiles: BinaryFiles) {
    if (epoch !== renderedRevision.current) return;
    interacting.current = Boolean(appState.cursorButton === "down" || appState.editingTextElement || appState.multiElement || appState.resizingElement);
    const nextSignature = signature(elements, appState);
    if (initialCanvas.current.awaitingChange) {
      // Excalidraw may repair indices and versions while restoring; baseline the hydrated canvas.
      if (appState.isLoading || (initialCanvas.current.expectElements && elements.length === 0)) return;
      initialCanvas.current.awaitingChange = false;
      lastSignature.current = nextSignature;
      return;
    }
    if (nextSignature === lastSignature.current) return;
    lastSignature.current = nextSignature;
    editVersion.current += 1;
    pending.current = { elements, appState, files: binaryFiles };
    if (!conflicted.current) {
      setStatus("unsaved");
      schedule();
    }
  }

  function applyRemote(next: SceneResponse) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    conflicted.current = false;
    conflictRevision.current = null;
    currentRevision.current = next.revision;
    renderedRevision.current = next.revision;
    lastSignature.current = null;
    initialCanvas.current = { awaitingChange: true, expectElements: next.scene.elements.length > 0 };
    for (const file of next.files) uploaded.current.add(file.id);
    flushSync(() => {
      setLoaded(next);
      setStatus("saved");
    });
  }

  useEffect(() => {
    let active = true;
    let polling = false;
    const idle = () => !document.hidden && !interacting.current && !pending.current && !saving.current && !conflicted.current;
    const poll = async () => {
      if (polling || !idle()) return;
      polling = true;
      const startedAt = editVersion.current;
      try {
        const response = await fetch(`/api/drawings/${id}/scene`, {
          headers: { "If-None-Match": `"${currentRevision.current}"` },
          cache: "no-store",
        });
        if (!active || response.status === 304) return;
        if (!response.ok) throw new Error(`Refresh failed (${response.status})`);
        const next = (await response.json()) as SceneResponse;
        if (
          !Number.isSafeInteger(next.revision) ||
          !next.scene || !Array.isArray(next.scene.elements) || !Array.isArray(next.files)
        ) throw new Error("Refresh returned an invalid scene");
        if (
          active && next.revision > currentRevision.current && startedAt === editVersion.current &&
          idle()
        ) applyRemote(next);
      } catch (error) {
        console.error(error);
      } finally {
        polling = false;
      }
    };
    const interval = setInterval(() => void poll(), POLL_DELAY_MS);
    return () => {
      active = false;
      clearInterval(interval);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current || saving.current || conflicted.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function downloadLocalCopy() {
    const local = pending.current;
    if (!local) return;
    const contents = serializeAsJSON(local.elements.filter((element) => !element.isDeleted), local.appState, local.files, "local");
    const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title}.excalidraw`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function reloadLatest() {
    if (!window.confirm("Discard your unsaved changes and load the latest scene?")) return;
    const startedAt = editVersion.current;
    const startedRevision = currentRevision.current;
    try {
      const response = await fetch(`/api/drawings/${id}/scene`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Reload failed (${response.status})`);
      const next = (await response.json()) as SceneResponse;
      if (!Number.isSafeInteger(next.revision) || !next.scene || !Array.isArray(next.files)) {
        throw new Error("Reload returned an invalid scene");
      }
      if (startedAt !== editVersion.current || startedRevision !== currentRevision.current || saving.current || !conflicted.current) return;
      applyRemote(next);
    } catch (error) {
      console.error(error);
      setStatus("conflict");
    }
  }

  const label = {
    saved: "Saved",
    unsaved: "Unsaved…",
    saving: "Saving…",
    error: "Save failed — edit to retry",
    conflict: "Scene changed elsewhere — your edits are still here",
  }[status];

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw
        key={loaded.revision}
        initialData={initialData}
        onChange={(elements, appState, binaryFiles) => onChange(loaded.revision, elements, appState, binaryFiles)}
        name={title}
        renderTopRightUI={() => (
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, color: status === "error" || status === "conflict" ? "#c92a2a" : "#868e96" }}>
              {status === "saving" && <Spinner />}
              {label}
            </span>
            {status === "conflict" && (
              <>
                <button type="button" onClick={downloadLocalCopy}>Download my changes</button>
                <button type="button" disabled={conflictRevision.current === null} onClick={() => void save(conflictRevision.current ?? undefined)}>
                  Save my version over latest
                </button>
                <button type="button" onClick={() => void reloadLatest()}>Reload latest (discard mine)</button>
              </>
            )}
            <Link
              href="/"
              onNavigate={(event) => {
                if ((pending.current || saving.current || conflicted.current) && !window.confirm("Leave with unsaved changes?")) {
                  event.preventDefault();
                }
              }}
              style={{ padding: "6px 10px", borderRadius: 8, background: "#e9ecef", color: "#1e1e1e" }}
            >
              All drawings
            </Link>
          </div>
        )}
      />
    </div>
  );
}
