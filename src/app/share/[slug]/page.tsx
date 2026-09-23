import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSharedDrawing } from "@/lib/store";
import { ViewerClient } from "@/components/ClientOnly";

// Always read the latest saved version, never a cached render.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function SharePage({ params }: PageProps<"/share/[slug]">) {
  const { slug } = await params;
  const drawing = await getSharedDrawing(slug);
  if (!drawing) notFound();

  return <ViewerClient title={drawing.meta.title} scene={drawing.scene} files={drawing.files} />;
}
