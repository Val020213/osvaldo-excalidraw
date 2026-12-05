import { notFound } from "next/navigation";
import { getDrawing, getMeta } from "@/lib/store";
import { EditorClient } from "@/components/ClientOnly";

export default async function EditPage({ params }: PageProps<"/d/[id]">) {
  const { id } = await params;
  const drawing = await getDrawing(id);
  if (!drawing) notFound();

  return <EditorClient id={id} title={drawing.meta.title} scene={drawing.scene} files={drawing.files} revision={drawing.revision} />;
}

export async function generateMetadata({ params }: PageProps<"/d/[id]">) {
  const meta = await getMeta((await params).id);
  return { title: meta?.title ?? "Not found" };
}
