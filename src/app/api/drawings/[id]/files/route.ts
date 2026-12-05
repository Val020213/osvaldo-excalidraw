import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/session";
import { getMeta, saveFile, type StoredFile } from "@/lib/store";

// One image per request, to stay under Vercel's 4.5 MB request body limit.
export async function POST(request: NextRequest, { params }: RouteContext<"/api/drawings/[id]/files">) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await getMeta(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const file = (await request.json()) as Partial<StoredFile>;
  if (
    typeof file.id !== "string" ||
    typeof file.dataURL !== "string" ||
    typeof file.mimeType !== "string" ||
    !file.dataURL.startsWith("data:")
  ) {
    return NextResponse.json({ error: "Invalid file" }, { status: 400 });
  }
  const result = await saveFile(id, {
    id: file.id,
    dataURL: file.dataURL,
    mimeType: file.mimeType,
    created: typeof file.created === "number" ? file.created : Date.now(),
  });
  if (result === "not-found") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (result === "conflict") return NextResponse.json({ error: "File ID already contains another image" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
