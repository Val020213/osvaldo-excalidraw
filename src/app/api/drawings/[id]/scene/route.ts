import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/session";
import { getMeta, saveScene, type Scene } from "@/lib/store";

export async function PUT(request: NextRequest, { params }: RouteContext<"/api/drawings/[id]/scene">) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await getMeta(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json()) as Partial<Scene>;
  if (!Array.isArray(body.elements) || typeof body.appState !== "object" || !body.appState) {
    return NextResponse.json({ error: "Invalid scene" }, { status: 400 });
  }
  await saveScene(id, { elements: body.elements, appState: body.appState });
  return NextResponse.json({ ok: true });
}
