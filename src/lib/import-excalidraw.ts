// Browser-side import of a .excalidraw file into a new drawing. Images are
// uploaded one per request, the same way the editor saves them.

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

// Returns the id of the created drawing.
export async function importExcalidrawFile(file: File): Promise<string> {
  let data: ExcalidrawFile;
  try {
    data = JSON.parse(await file.text()) as ExcalidrawFile;
  } catch {
    throw new Error("Not an .excalidraw file");
  }
  if (data.type !== "excalidraw" || !Array.isArray(data.elements)) {
    throw new Error("Not an .excalidraw file");
  }
  const elements = data.elements.filter((el) => !el.isDeleted);
  const title = file.name.replace(/\.(excalidraw|json)$/i, "");
  const { id } = (await send("/api/drawings", "POST", { title })) as { id: string };

  const fileIds = new Set(elements.filter((el) => el.type === "image").map((el) => el.fileId as string));
  for (const fileId of fileIds) {
    const binary = data.files?.[fileId];
    if (binary) await send(`/api/drawings/${id}/files`, "POST", binary);
  }

  const appState = { viewBackgroundColor: data.appState?.viewBackgroundColor ?? "#ffffff" };
  await send(`/api/drawings/${id}/scene`, "PUT", { elements, appState, expectedRevision: 0 });
  return id;
}
