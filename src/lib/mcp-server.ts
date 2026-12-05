import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { DrawingInputError, patchElements, prepareElements } from "./mcp-elements";
import { createDrawing, getMissingDrawingFileIds, getSceneSnapshot, getStoredFile, listDrawings, referencedFileIds, saveFile, saveScene, type DrawingMeta } from "./store";

const drawingId = z.string().regex(/^[A-Za-z0-9_-]{12}$/).describe("Drawing ID returned by list_drawings or create_drawing");
const assetId = z.string().min(1).max(512);
const elements = z.array(z.record(z.string(), z.unknown()));
const appState = z.strictObject({
  viewBackgroundColor: z.string().min(1).optional(),
  gridModeEnabled: z.boolean().optional(),
  gridSize: z.number().positive().nullable().optional(),
  gridStep: z.number().positive().optional(),
});
const readOnly = { readOnlyHint: true, openWorldHint: false };
const instructions = "Edit real drawings on this instance. Use list_drawings then read_drawing before changing an existing drawing. Prefer a small update by element ID; on revision conflict read again and reapply your intended changes. Never replace a scene just to add a shape. A new drawing is private; editing an already shared drawing also changes its public view.";
const elementGuide = "Use native elements, not Mermaid or Excalidraw skeletons: rectangle/ellipse/diamond need id,type,x,y,width,height; text needs id,type,x,y,text; arrows/lines need id,type,x,y,points (local coordinate pairs starting at [0,0]). Use separate text elements for labels. Native style and binding fields are accepted.";

function run(action: () => Promise<unknown>): Promise<CallToolResult> {
  return action().then((value) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] })).catch((error: unknown) => {
    if (!(error instanceof DrawingInputError)) console.error("[mcp] Drawing tool failed", error);
    const text = error instanceof DrawingInputError ? error.message : "Drawing storage error. Read the drawing before retrying.";
    return { isError: true, content: [{ type: "text" as const, text }] };
  });
}

function conflict(revision: number): never {
  throw new DrawingInputError(`Revision conflict (current revision: ${revision}). Read the drawing and reapply the intended edits.`);
}

export function createDrawingMcpServer(origin: string) {
  const server = new McpServer({ name: "osvaldo-excalidraw", version: "1.0.0" }, { instructions });
  const summary = ({ id, title, isPublic, updatedAt }: DrawingMeta) => ({ id, title, isPublic, updatedAt, editorUrl: `${origin}/d/${id}` });

  server.registerTool("list_drawings", {
    description: "List this owner's stored drawings, newest edits first, with private editor URLs.",
    annotations: readOnly,
  }, () => run(async () => (await listDrawings()).map(summary)));

  server.registerTool("read_drawing", {
    description: "Read the stored scene, element IDs, revision, and referenced image IDs. To retrieve image bytes call read_drawing_file for each ID.",
    inputSchema: { id: drawingId }, annotations: readOnly,
  }, ({ id }) => run(async () => {
    const drawing = await getSceneSnapshot(id);
    if (!drawing) throw new DrawingInputError("Drawing not found.");
    return { ...summary(drawing.meta), revision: drawing.revision, scene: drawing.scene, fileIds: referencedFileIds(drawing.scene) };
  }));

  server.registerTool("create_drawing", {
    description: `Create a new private drawing, optionally with an initial scene. ${elementGuide} For images, create the drawing first, upload files, then call update_drawing.`,
    inputSchema: { title: z.string().trim().min(1).max(512), elements: elements.optional(), appState: appState.optional() },
    annotations: { destructiveHint: false, openWorldHint: false },
  }, (input) => run(async () => {
    const scene = { elements: prepareElements(input.elements ?? []), appState: input.appState ?? {} };
    if (referencedFileIds(scene).length) throw new DrawingInputError("Create without images, call upload_drawing_file, then add the image elements with update_drawing.");
    const meta = await createDrawing(input.title, scene);
    return { ...summary(meta), revision: 0 };
  }));

  server.registerTool("update_drawing", {
    description: `Edit a drawing at its last read revision. upserts merge fields by ID, appending new IDs. When moving or resizing a bound shape, update its attached labels and arrow geometry together, or detach them. removeIds deletes the shape and its owned label, detaching surviving arrows. appState merges supplied settings. Use replaceElements only for an intentional full replacement, never with upserts/removeIds. ${elementGuide}`,
    inputSchema: {
      id: drawingId, expectedRevision: z.int().nonnegative(), upserts: elements.optional(), removeIds: z.array(z.string().min(1)).optional(),
      replaceElements: elements.optional(), appState: appState.optional(),
    }, annotations: { destructiveHint: true, openWorldHint: false },
  }, (input) => run(async () => {
    if (input.replaceElements !== undefined && (input.upserts !== undefined || input.removeIds !== undefined)) {
      throw new DrawingInputError("Use either replaceElements or upserts/removeIds, not both.");
    }
    if (input.replaceElements === undefined && !input.upserts?.length && !input.removeIds?.length && !Object.keys(input.appState ?? {}).length) {
      throw new DrawingInputError("Supply upserts, removeIds, replaceElements, or an appState change.");
    }
    const drawing = await getSceneSnapshot(input.id);
    if (!drawing) throw new DrawingInputError("Drawing not found.");
    if (drawing.revision !== input.expectedRevision) conflict(drawing.revision);
    const scene = {
      elements: input.replaceElements !== undefined ? prepareElements(input.replaceElements) : patchElements(drawing.scene.elements, input.upserts ?? [], input.removeIds ?? []),
      appState: { ...drawing.scene.appState, ...input.appState },
    };
    const images = referencedFileIds(scene);
    if (images.length) {
      const missing = await getMissingDrawingFileIds(input.id, images);
      if (!missing) throw new DrawingInputError("Drawing not found.");
      if (missing.length) throw new DrawingInputError(`Upload these images before saving: ${missing.join(", ")}`);
    }
    const result = await saveScene(input.id, scene, input.expectedRevision);
    if (result.status === "not-found") throw new DrawingInputError("Drawing not found.");
    if (result.status === "conflict") conflict(result.revision);
    return { id: input.id, revision: result.revision, editorUrl: `${origin}/d/${input.id}` };
  }));

  server.registerTool("read_drawing_file", {
    description: "Read one stored Excalidraw image (including its dataURL) from this drawing. Use fileIds from read_drawing.",
    inputSchema: { id: drawingId, fileId: assetId }, annotations: readOnly,
  }, ({ id, fileId }) => run(async () => {
    const file = await getStoredFile(id, fileId);
    if (!file) throw new DrawingInputError("Drawing or image not found.");
    return file;
  }));

  server.registerTool("upload_drawing_file", {
    description: "Upload one image before adding an image element with this fileId. Re-uploading identical content is safe; choose a new fileId to change the bytes.",
    inputSchema: {
      id: drawingId, fileId: assetId,
      mimeType: z.enum(["image/png", "image/jpeg", "image/svg+xml", "image/gif", "image/webp", "image/bmp", "image/x-icon", "image/avif", "image/jfif"]),
      dataURL: z.string(), created: z.int().nonnegative().optional(),
    }, annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ id, fileId, mimeType, dataURL, created }) => run(async () => {
    const prefix = `data:${mimeType};base64,`;
    const encoded = dataURL.slice(prefix.length);
    if (!dataURL.startsWith(prefix) || !encoded.length || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      throw new DrawingInputError("Expected a base64 data URL matching mimeType.");
    }
    const result = await saveFile(id, { id: fileId, mimeType, dataURL, created: created ?? Date.now() });
    if (result === "not-found") throw new DrawingInputError("Drawing not found.");
    if (result === "conflict") throw new DrawingInputError("This fileId already contains a different image. Use a new fileId.");
    return { id, fileId };
  }));

  return server;
}
