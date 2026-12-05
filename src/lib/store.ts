import "server-only";
import { Redis } from "@upstash/redis";
import { nanoid } from "nanoid";

// Redis layout:
//   drawings              set of drawing ids
//   drawing:<id>          DrawingMeta
//   scene:<id>            Scene (elements + persisted appState, no images)
//   revision:<id>         scene revision (missing on legacy drawings means 0)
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

export type LoadedDrawing = { meta: DrawingMeta; scene: Scene; files: StoredFile[]; revision: number };

export type SceneSnapshot = { meta: DrawingMeta; scene: Scene; revision: number };
export type SaveSceneResult =
  | { status: "saved"; revision: number }
  | { status: "conflict"; revision: number }
  | { status: "not-found" };

const createDrawingScript = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SADD', KEYS[2], ARGV[2])
if ARGV[3] ~= '' then redis.call('SET', KEYS[3], ARGV[3]) end
redis.call('SET', KEYS[4], '0')
return 1
`;

const readDrawingScript = `
local meta = redis.call('GET', KEYS[1])
if not meta then return nil end
local scene = redis.call('GET', KEYS[2])
local revision = redis.call('GET', KEYS[3]) or '0'
return '{"meta":' .. meta .. ',"scene":' .. (scene or '{"elements":[],"appState":{}}') .. ',"revision":' .. revision .. '}'
`;

const saveSceneScript = `
local rawMeta = redis.call('GET', KEYS[1])
if not rawMeta then return {-1} end
local revision = tonumber(redis.call('GET', KEYS[3]) or '0')
if revision ~= tonumber(ARGV[2]) then return {0, revision} end
local meta = cjson.decode(rawMeta)
meta.updatedAt = tonumber(ARGV[3])
redis.call('SET', KEYS[1], cjson.encode(meta))
redis.call('SET', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], tostring(revision + 1))
return {1, revision + 1}
`;

const readFileScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then return nil end
return redis.call('GET', KEYS[2])
`;

const readRevisionScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then return nil end
return tonumber(redis.call('GET', KEYS[2]) or '0')
`;

const missingFileIdsScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then return {-1} end
local missing = {}
for i = 2, #KEYS do
  if redis.call('EXISTS', KEYS[i]) == 0 then missing[#missing + 1] = i - 2 end
end
return missing
`;

const saveFileScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
local existing = redis.call('GET', KEYS[2])
if existing then
  local file = cjson.decode(existing)
  local incoming = cjson.decode(ARGV[1])
  if file.dataURL ~= incoming.dataURL or file.mimeType ~= incoming.mimeType then return 0 end
else
  redis.call('SET', KEYS[2], ARGV[1])
end
redis.call('SADD', KEYS[3], ARGV[2])
return 1
`;

interface Kv {
  get<T>(key: string): Promise<T | null>;
  mget<T>(keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: unknown): Promise<void>;
  del(...keys: string[]): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  createDrawing(meta: DrawingMeta, initialScene?: Scene): Promise<boolean>;
  readDrawing(id: string): Promise<SceneSnapshot | null>;
  getSceneRevision(id: string): Promise<number | null>;
  saveScene(id: string, scene: Scene, expectedRevision: number, now: number): Promise<SaveSceneResult>;
  getStoredFile(id: string, fileId: string): Promise<StoredFile | null>;
  getMissingDrawingFileIds(id: string, fileIds: readonly string[]): Promise<string[] | null>;
  saveFile(id: string, file: StoredFile): Promise<"saved" | "conflict" | "not-found">;
}

function redisKv(redis: Redis): Kv {
  return {
    get: (key) => redis.get(key),
    mget: async (keys) => (keys.length ? redis.mget(...keys) : []),
    set: async (key, value) => void (await redis.set(key, value)),
    del: async (...keys) => void (keys.length && (await redis.del(...keys))),
    srem: async (key, member) => void (await redis.srem(key, member)),
    smembers: (key) => redis.smembers(key),
    createDrawing: (meta, initialScene) =>
      redis.eval<string[], number>(
        createDrawingScript,
        [`drawing:${meta.id}`, "drawings", `scene:${meta.id}`, `revision:${meta.id}`],
        [JSON.stringify(meta), meta.id, initialScene ? JSON.stringify(initialScene) : ""],
      ).then((created) => created === 1),
    readDrawing: async (id) => {
      const result = await redis.eval<string[], SceneSnapshot | string | null>(
        readDrawingScript,
        [`drawing:${id}`, `scene:${id}`, `revision:${id}`],
        [],
      );
      return typeof result === "string" ? JSON.parse(result) as SceneSnapshot : result;
    },
    getSceneRevision: (id) =>
      redis.eval<string[], number | null>(
        readRevisionScript,
        [`drawing:${id}`, `revision:${id}`],
        [],
      ),
    saveScene: async (id, scene, expectedRevision, now) => {
      const [status, revision] = await redis.eval<string[], number[]>(
        saveSceneScript,
        [`drawing:${id}`, `scene:${id}`, `revision:${id}`],
        [JSON.stringify(scene), String(expectedRevision), String(now)],
      );
      if (status === -1) return { status: "not-found" };
      return status === 1
        ? { status: "saved", revision }
        : { status: "conflict", revision };
    },
    getStoredFile: (id, fileId) =>
      redis.eval<string[], StoredFile | null>(
        readFileScript,
        [`drawing:${id}`, `file:${id}:${fileId}`],
        [],
      ),
    getMissingDrawingFileIds: async (id, fileIds) => {
      const missingIndexes = await redis.eval<string[], number[]>(
        missingFileIdsScript,
        [`drawing:${id}`, ...fileIds.map((fileId) => `file:${id}:${fileId}`)],
        [],
      );
      return missingIndexes[0] === -1 ? null : missingIndexes.map((index) => fileIds[index]);
    },
    saveFile: async (id, file) => {
      const result = await redis.eval<string[], number>(
        saveFileScript,
        [`drawing:${id}`, `file:${id}:${file.id}`, `files:${id}`],
        [JSON.stringify(file), file.id],
      );
      return result === 1 ? "saved" : result === 0 ? "conflict" : "not-found";
    },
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
    srem: async (key, member) => void setOf(key).delete(member),
    smembers: async (key) => [...setOf(key)],
    createDrawing: async (meta, initialScene) => {
      if (data.has(`drawing:${meta.id}`)) return false;
      const storedMeta = structuredClone(meta);
      const storedScene = initialScene === undefined ? undefined : structuredClone(initialScene);
      data.set(`drawing:${meta.id}`, storedMeta);
      data.set("drawings", setOf("drawings").add(meta.id));
      if (storedScene !== undefined) data.set(`scene:${meta.id}`, storedScene);
      data.set(`revision:${meta.id}`, 0);
      return true;
    },
    readDrawing: async (id) => {
      const meta = data.get(`drawing:${id}`) as DrawingMeta | undefined;
      if (!meta) return null;
      return {
        meta: structuredClone(meta),
        scene: clone<Scene>(data.get(`scene:${id}`)) ?? { elements: [], appState: {} },
        revision: (data.get(`revision:${id}`) as number | undefined) ?? 0,
      };
    },
    getSceneRevision: async (id) =>
      data.has(`drawing:${id}`) ? (data.get(`revision:${id}`) as number | undefined) ?? 0 : null,
    saveScene: async (id, scene, expectedRevision, now) => {
      const meta = data.get(`drawing:${id}`) as DrawingMeta | undefined;
      if (!meta) return { status: "not-found" };
      const revision = (data.get(`revision:${id}`) as number | undefined) ?? 0;
      if (revision !== expectedRevision) return { status: "conflict", revision };
      const storedScene = structuredClone(scene);
      data.set(`drawing:${id}`, { ...meta, updatedAt: now });
      data.set(`scene:${id}`, storedScene);
      data.set(`revision:${id}`, revision + 1);
      return { status: "saved", revision: revision + 1 };
    },
    getStoredFile: async (id, fileId) =>
      data.has(`drawing:${id}`) ? clone<StoredFile>(data.get(`file:${id}:${fileId}`)) : null,
    getMissingDrawingFileIds: async (id, fileIds) =>
      data.has(`drawing:${id}`)
        ? fileIds.filter((fileId) => !data.has(`file:${id}:${fileId}`))
        : null,
    saveFile: async (id, file) => {
      if (!data.has(`drawing:${id}`)) return "not-found";
      const key = `file:${id}:${file.id}`;
      const existing = data.get(key) as StoredFile | undefined;
      if (existing && (existing.dataURL !== file.dataURL || existing.mimeType !== file.mimeType)) {
        return "conflict";
      }
      if (!existing) data.set(key, structuredClone(file));
      data.set(`files:${id}`, setOf(`files:${id}`).add(file.id));
      return "saved";
    },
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

export function referencedFileIds(scene: Scene): string[] {
  const ids = scene.elements
    .filter((el) => el.type === "image" && !el.isDeleted && typeof el.fileId === "string")
    .map((el) => el.fileId as string);
  return [...new Set(ids)];
}

async function loadDrawing({ meta, scene, revision }: SceneSnapshot): Promise<LoadedDrawing> {
  const fileKeys = referencedFileIds(scene).map((fid) => `file:${meta.id}:${fid}`);
  const files = (await kv().mget<StoredFile>(fileKeys)).filter((f): f is StoredFile => !!f);
  return { meta, scene, files, revision };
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
  const snapshot = await kv().readDrawing(id);
  return snapshot ? loadDrawing(snapshot) : null;
}

export async function getSceneSnapshot(id: string): Promise<SceneSnapshot | null> {
  return kv().readDrawing(id);
}

export async function getSceneRevision(id: string): Promise<number | null> {
  return kv().getSceneRevision(id);
}

// Returns the drawing only while it is public; otherwise null (render a 404).
export async function getSharedDrawing(slug: string): Promise<LoadedDrawing | null> {
  const id = await kv().get<string>(`share:${slug}`);
  if (!id) return null;
  const snapshot = await kv().readDrawing(id);
  if (!snapshot || !snapshot.meta.isPublic || snapshot.meta.shareSlug !== slug) return null;
  return loadDrawing(snapshot);
}

export async function createDrawing(title: string, initialScene?: Scene): Promise<DrawingMeta> {
  const now = Date.now();
  const meta: DrawingMeta = {
    id: nanoid(12),
    title: title.trim() || "Untitled",
    isPublic: false,
    shareSlug: nanoid(21),
    createdAt: now,
    updatedAt: now,
  };
  if (!(await kv().createDrawing(meta, initialScene))) throw new Error("Drawing ID collision");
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
    `revision:${id}`,
    `files:${id}`,
    `share:${meta.shareSlug}`,
    ...fileIds.map((fid) => `file:${id}:${fid}`),
  );
  await kv().srem("drawings", id);
}

export async function saveScene(id: string, scene: Scene, expectedRevision: number): Promise<SaveSceneResult> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new RangeError("Expected revision must be a non-negative safe integer");
  }
  return kv().saveScene(id, scene, expectedRevision, Date.now());
}

export async function getStoredFile(id: string, fileId: string): Promise<StoredFile | null> {
  return kv().getStoredFile(id, fileId);
}

export async function getMissingDrawingFileIds(id: string, fileIds: readonly string[]): Promise<string[] | null> {
  return kv().getMissingDrawingFileIds(id, fileIds);
}

export async function saveFile(id: string, file: StoredFile): Promise<"saved" | "conflict" | "not-found"> {
  return kv().saveFile(id, file);
}
