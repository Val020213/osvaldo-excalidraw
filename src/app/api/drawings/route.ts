import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticated } from "@/lib/session";
import { createDrawing } from "@/lib/store";

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { title } = (await request.json()) as { title?: unknown };
  const meta = await createDrawing(typeof title === "string" ? title : "");
  return NextResponse.json({ id: meta.id });
}
