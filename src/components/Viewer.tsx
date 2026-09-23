"use client";

import { useMemo } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { toBinaryFiles, type Scene, type StoredFile } from "./drawing-types";

type Props = { title: string; scene: Scene; files: StoredFile[] };

export default function Viewer({ title, scene, files }: Props) {
  const initialData = useMemo(
    () => ({
      elements: scene.elements as unknown as OrderedExcalidrawElement[],
      appState: scene.appState as Partial<AppState>,
      files: toBinaryFiles(files),
      scrollToContent: true,
    }),
    [scene, files],
  );

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw
        initialData={initialData}
        name={title}
        viewModeEnabled
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: false,
            clearCanvas: false,
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            saveAsImage: true,
            toggleTheme: true,
          },
        }}
      />
    </div>
  );
}
