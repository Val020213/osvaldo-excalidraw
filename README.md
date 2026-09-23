# My Excalidraw

A private Excalidraw instance with one owner. Each drawing can be made public, which gives it a read-only share link.

- `/` lists your drawings: create, rename, delete, make public or private, and issue a new share link.
- `/d/<id>` is the editor. It autosaves about one second after each edit.
- `/share/<slug>` is the public read-only view. It shows the latest saved version and returns 404 while the drawing is private.

Every other route, including `/api/*`, requires the owner session. `src/proxy.ts` enforces this, and each route handler and server action checks the session again.

## Storage

Drawings are stored in Upstash Redis (`src/lib/store.ts`). Images are stored under their own keys and uploaded one per request, which keeps each request under Vercel's 4.5 MB body limit. Without Upstash credentials the app falls back to in-memory storage in local dev only. It refuses to start on Vercel without them.

## Local development

```bash
cp .env.example .env.local   # fill in ADMIN_PASSWORD and SESSION_SECRET
corepack pnpm install
corepack pnpm dev
```

## Deploy to Vercel

1. Create a Vercel project named `osvaldo-excalidraw`. The free URL is `https://osvaldo-excalidraw.vercel.app` if that name is available.
2. In the project, go to Storage → Marketplace → Upstash for Redis and connect a free database. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Add `ADMIN_PASSWORD` and `SESSION_SECRET` under Settings → Environment Variables.
4. Deploy.
