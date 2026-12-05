import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/session";
import { getDrawing, getMissingDrawingFileIds, getSceneRevision, referencedFileIds, saveScene, type Scene } from "@/lib/store";

const headersFor = (revision: number) => ({
  "Cache-Control": "private, no-store",
  ETag: `"${revision}"`,
});

export async function GET(request: NextRequest, { params }: RouteContext<"/api/drawings/[id]/scene">) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const previousTag = request.headers.get("if-none-match");
  if (previousTag) {
    const revision = await getSceneRevision(id);
    if (revision === null) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (previousTag === `"${revision}"`) {
      return new Response(null, { status: 304, headers: headersFor(revision) });
    }
  }

  // Load the scene and referenced files only when the revision has changed.
  const drawing = await getDrawing(id);
  if (!drawing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (previousTag === `"${drawing.revision}"`) {
    return new Response(null, { status: 304, headers: headersFor(drawing.revision) });
  }
  return NextResponse.json(
    { scene: drawing.scene, files: drawing.files, revision: drawing.revision },
    { headers: headersFor(drawing.revision) },
  );
}

export async function PUT(request: NextRequest, { params }: RouteContext<"/api/drawings/[id]/scene">) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  let body: Partial<Scene> & { expectedRevision?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (
    !body ||
    !Array.isArray(body.elements) ||
    body.elements.some((element) => !element || typeof element !== "object" || Array.isArray(element)) ||
    typeof body.appState !== "object" ||
    !body.appState ||
    Array.isArray(body.appState) ||
    !Number.isSafeInteger(body.expectedRevision) ||
    (body.expectedRevision as number) < 0
  ) {
    return NextResponse.json({ error: "Invalid scene" }, { status: 400 });
  }
  const scene = { elements: body.elements, appState: body.appState };
  const fileIds = referencedFileIds(scene);
  if (fileIds.length) {
    const missing = await getMissingDrawingFileIds(id, fileIds);
    if (!missing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (missing.length) return NextResponse.json({ error: "Missing drawing images", fileIds: missing }, { status: 400 });
  }
  const result = await saveScene(id, scene, body.expectedRevision as number);
  if (result.status === "not-found") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (result.status === "conflict") {
    return NextResponse.json({ error: "Scene changed", revision: result.revision }, { status: 409 });
  }
  return NextResponse.json({ ok: true, revision: result.revision }, { headers: headersFor(result.revision) });
}
