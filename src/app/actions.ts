"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/session";
import * as store from "@/lib/store";

// Server actions are reachable by POST from anywhere, so each one checks the session itself.

export async function createDrawing(formData: FormData) {
  await requireAuth();
  const meta = await store.createDrawing(String(formData.get("title") ?? ""));
  redirect(`/d/${meta.id}`);
}

export async function renameDrawing(id: string, formData: FormData) {
  await requireAuth();
  await store.renameDrawing(id, String(formData.get("title") ?? ""));
  revalidatePath("/");
}

export async function setPublic(id: string, isPublic: boolean) {
  await requireAuth();
  await store.setPublic(id, isPublic);
  revalidatePath("/");
}

export async function rotateShareLink(id: string) {
  await requireAuth();
  await store.rotateShareSlug(id);
  revalidatePath("/");
}

export async function deleteDrawing(id: string) {
  await requireAuth();
  await store.deleteDrawing(id);
  revalidatePath("/");
}
