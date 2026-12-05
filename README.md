# My Excalidraw

A private Excalidraw instance with one owner. Each drawing can be made public, which gives it a read-only share link.

- `/` lists your drawings: create, rename, delete, make public or private, and issue a new share link.
- `/d/<id>` is the editor. It autosaves about one second after each edit.
- `/share/<slug>` is the public read-only view. It shows the latest saved version and returns 404 while the drawing is private.

The dashboard and drawing APIs require the owner session. The optional `/api/mcp` endpoint accepts a separate bearer token, not a login cookie.

## Storage

Drawings are stored in Upstash Redis (`src/lib/store.ts`). Images are stored separately and uploaded one per request; each encoded image and its request must still fit your host's body limit. Without Upstash credentials a local instance uses in-memory storage that is lost on restart. The app refuses to use that fallback on Vercel.

## Local development

```bash
cp .env.example .env.local   # fill in ADMIN_PASSWORD and SESSION_SECRET
corepack pnpm install
corepack pnpm dev
```

## Edit drawings from an agent

This instance serves its own **Streamable HTTP MCP** endpoint at `/api/mcp`. The agent works on the same drawings as the dashboard; existing drawings need no migration, export, or re-import. A new drawing is private. If you edit a drawing you already shared, its public link will show the saved changes.

**One-time setup:**

1. Generate a dedicated secret with `openssl rand -hex 32`. Set `EXCALIDRAW_MCP_TOKEN` to that value in `.env.local` (or on your hosting provider). For a hosted instance or an alternate local hostname, also set `EXCALIDRAW_MCP_ORIGIN` to the exact external origin, e.g. `https://draw.example.com`, without `/api/mcp`. This controls editor links and which browser origin can call the endpoint. Restart or redeploy. Without a token of at least 32 characters, the endpoint refuses all requests. Do not reuse the owner password or session secret.
2. In the shell that starts your agent, export **the same** `EXCALIDRAW_MCP_TOKEN`. For a local setup using the unquoted hex value in `.env.local`, run:

   ```bash
   export EXCALIDRAW_MCP_TOKEN="$(sed -n 's/^EXCALIDRAW_MCP_TOKEN=//p' .env.local)"
   codex mcp add my-excalidraw --url http://localhost:3000/api/mcp --bearer-token-env-var EXCALIDRAW_MCP_TOKEN
   ```

   For a hosted instance use its **HTTPS** URL instead. Other MCP clients need Streamable HTTP and `Authorization: Bearer <token>` support. Keep the credential out of chat and version control. The token can read and edit **all drawings on this single-owner instance**; it cannot log in to the UI, delete a drawing, or change sharing. Rotate or remove it on the server to revoke access.
3. Start a new agent session and try: **“Create a private drawing named Checkout flow. Draw Cart → Payment → Receipt. Give me the editor link.”** Then: **“In Checkout flow, add a retry arrow at Payment without changing the other steps.”**

| Tool | What it does |
| --- | --- |
| `list_drawings` / `read_drawing` | Find a drawing; read its native elements, IDs, canvas settings, image IDs and revision. |
| `create_drawing` | Save a named private drawing, optionally with an initial scene. Returns its ID, revision and editor URL. |
| `update_drawing` | Change individual elements by ID, add or remove elements, or explicitly replace the whole scene. Requires `expectedRevision` from the last read. |
| `upload_drawing_file` / `read_drawing_file` | Transfer one native image at a time. Upload before referencing its `fileId`; use a new ID for different bytes. |

For example, to recolor just one existing box, call `update_drawing` with the ID and revision returned by `read_drawing`, and `upserts: [{"id":"payment","backgroundColor":"#ffe8cc"}]`. Other shapes, images, and canvas settings are preserved. A stale revision is rejected: read again before retrying. An open, idle editor picks up external edits automatically; if you and the agent edit at the same time, it keeps your unsaved work and lets you download it or resolve the conflict.

When moving a shape with attached labels or arrows, the agent must include their new positions or detach them in the same update. If it forgets one, the tool names the affected elements without saving a partial change. Deleting a shape removes its bound label and detaches its arrows; it does not delete neighboring shapes.

## Deploy to Vercel

1. Create a Vercel project named `osvaldo-excalidraw`. The free URL is `https://osvaldo-excalidraw.vercel.app` if that name is available.
2. In the project, go to Storage → Marketplace → Upstash for Redis and connect a free database. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Add `ADMIN_PASSWORD` and `SESSION_SECRET` under Settings → Environment Variables. To enable agent access, also add `EXCALIDRAW_MCP_TOKEN` and set `EXCALIDRAW_MCP_ORIGIN` to your public HTTPS origin.
4. Deploy. If upgrading, save work in any already-open editor tabs before deployment, then reload them to use revision-aware autosave.
