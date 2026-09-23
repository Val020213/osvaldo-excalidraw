import type { BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";
import type { Scene, StoredFile } from "@/lib/store";

export type { Scene, StoredFile };

export function toBinaryFiles(files: StoredFile[]): BinaryFiles {
  return Object.fromEntries(files.map((f) => [f.id, f as unknown as BinaryFileData]));
}
