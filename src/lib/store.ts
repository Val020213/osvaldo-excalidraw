import "server-only";
import { Redis } from "@upstash/redis";
import { nanoid } from "nanoid";

// Redis layout:
//   drawings              set of drawing ids
//   drawing:<id>          DrawingMeta
//   scene:<id>            Scene (elements + persisted appState, no images)
//   file:<id>:<fileId>    one Excalidraw BinaryFileData (base64 dataURL)
//   files:<id>            set of fileIds stored for the drawing (for cleanup)
//   share:<slug>          drawing id, present only while the drawing is public
// Images live under their own keys so a save never re-uploads them and no
// single request carries every image at once.

export type DrawingMeta = {
  id: string;
  title: string;
  isPublic: boolean;
  shareSlug: string;
  createdAt: number;
  updatedAt: number;
};

export type Scene = {
  elements: readonly Record<string, unknown>[];
  appState: Record<string, unknown>;
};

export type StoredFile = { id: string; dataURL: string; mimeType: string; created: number };

export type LoadedDrawing = { meta: DrawingMeta; scene: Scene; files: StoredFile[] };

interface Kv {
  get<T>(key: string): Promise<T | null>;
  mget<T>(keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: unknown): Promise<void>;
  del(...keys: string[]): Promise<void>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
}

function redisKv(redis: Redis): Kv {
  return {
    get: (key) => redis.get(key),
    mget: async (keys) => (keys.length ? redis.mget(...keys) : []),
    set: async (key, value) => void (await redis.set(key, value)),
    del: async (...keys) => void (keys.length && (await redis.del(...keys))),
    sadd: async (key, member) => void (await redis.sadd(key, member)),
    srem: async (key, member) => void (await redis.srem(key, member)),
    smembers: (key) => redis.smembers(key),
  };
}

// Dev-only fallback when no Upstash credentials are configured. Data is lost on
// restart, and on Vercel each function instance would get its own copy.
function memoryKv(): Kv {
  const g = globalThis as { __memoryKv?: Map<string, unknown> };
  const data = (g.__memoryKv ??= new Map());
  const clone = <T>(v: unknown) => (v === undefined ? null : (structuredClone(v) as T));
  const setOf = (key: string) => (data.get(key) as Set<string> | undefined) ?? new Set<string>();
  return {
    get: async (key) => clone(data.get(key)),
    mget: async (keys) => keys.map((k) => clone(data.get(k))),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    del: async (...keys) => keys.forEach((k) => data.delete(k)),
    sadd: async (key, member) => void data.set(key, setOf(key).add(member)),
    srem: async (key, member) => void setOf(key).delete(member),
    smembers: async (key) => [...setOf(key)],
  };
}

function createKv(): Kv {
  const hasCreds =
    (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
  if (hasCreds) return redisKv(Redis.fromEnv());
  if (process.env.VERCEL) throw new Error("Upstash Redis credentials are not configured");
  console.warn("[store] No Upstash credentials; using in-memory storage");
  return memoryKv();
}

let kvInstance: Kv | undefined;
const kv = () => (kvInstance ??= createKv());

const emptyScene: Scene = { elements: [], appState: {} };

function referencedFileIds(scene: Scene): string[] {
  const ids = scene.elements
    .filter((el) => el.type === "image" && !el.isDeleted && typeof el.fileId === "string")
    .map((el) => el.fileId as string);
  return [...new Set(ids)];
}

async function loadDrawing(meta: DrawingMeta): Promise<LoadedDrawing> {
  const scene = (await kv().get<Scene>(`scene:${meta.id}`)) ?? emptyScene;
  const fileKeys = referencedFileIds(scene).map((fid) => `file:${meta.id}:${fid}`);
  const files = (await kv().mget<StoredFile>(fileKeys)).filter((f): f is StoredFile => !!f);
  return { meta, scene, files };
}

export async function listDrawings(): Promise<DrawingMeta[]> {
  const ids = await kv().smembers("drawings");
  const metas = await kv().mget<DrawingMeta>(ids.map((id) => `drawing:${id}`));
  return metas
    .filter((m): m is DrawingMeta => !!m)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getMeta(id: string): Promise<DrawingMeta | null> {
  return kv().get<DrawingMeta>(`drawing:${id}`);
}

export async function getDrawing(id: string): Promise<LoadedDrawing | null> {
  const meta = await getMeta(id);
  return meta ? loadDrawing(meta) : null;
}

// Returns the drawing only while it is public; otherwise null (render a 404).
export async function getSharedDrawing(slug: string): Promise<LoadedDrawing | null> {
  const id = await kv().get<string>(`share:${slug}`);
  if (!id) return null;
  const meta = await getMeta(id);
  if (!meta || !meta.isPublic || meta.shareSlug !== slug) return null;
  return loadDrawing(meta);
}

export async function createDrawing(title: string): Promise<DrawingMeta> {
  const now = Date.now();
  const meta: DrawingMeta = {
    id: nanoid(12),
    title: title.trim() || "Untitled",
    isPublic: false,
    shareSlug: nanoid(21),
    createdAt: now,
    updatedAt: now,
  };
  await kv().set(`drawing:${meta.id}`, meta);
  await kv().sadd("drawings", meta.id);
  return meta;
}

async function updateMeta(id: string, patch: Partial<DrawingMeta>): Promise<DrawingMeta> {
  const meta = await getMeta(id);
  if (!meta) throw new Error("Drawing not found");
  const next = { ...meta, ...patch, id };
  await kv().set(`drawing:${id}`, next);
  return next;
}

export async function renameDrawing(id: string, title: string): Promise<void> {
  await updateMeta(id, { title: title.trim() || "Untitled" });
}

export async function setPublic(id: string, isPublic: boolean): Promise<void> {
  const meta = await updateMeta(id, { isPublic });
  if (isPublic) await kv().set(`share:${meta.shareSlug}`, id);
  else await kv().del(`share:${meta.shareSlug}`);
}

// Issues a new share slug so previously shared links stop working.
export async function rotateShareSlug(id: string): Promise<void> {
  const old = await getMeta(id);
  if (!old) throw new Error("Drawing not found");
  const meta = await updateMeta(id, { shareSlug: nanoid(21) });
  await kv().del(`share:${old.shareSlug}`);
  if (meta.isPublic) await kv().set(`share:${meta.shareSlug}`, id);
}

export async function deleteDrawing(id: string): Promise<void> {
  const meta = await getMeta(id);
  if (!meta) return;
  const fileIds = await kv().smembers(`files:${id}`);
  await kv().del(
    `drawing:${id}`,
    `scene:${id}`,
    `files:${id}`,
    `share:${meta.shareSlug}`,
    ...fileIds.map((fid) => `file:${id}:${fid}`),
  );
  await kv().srem("drawings", id);
}

export async function saveScene(id: string, scene: Scene): Promise<void> {
  if (!(await getMeta(id))) throw new Error("Drawing not found");
  await kv().set(`scene:${id}`, scene);
  await updateMeta(id, { updatedAt: Date.now() });
}

export async function saveFile(id: string, file: StoredFile): Promise<void> {
  if (!(await getMeta(id))) throw new Error("Drawing not found");
  await kv().set(`file:${id}:${file.id}`, file);
  await kv().sadd(`files:${id}`, file.id);
}
