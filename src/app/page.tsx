import Link from "next/link";
import { listDrawings } from "@/lib/store";
import CopyLink from "@/components/CopyLink";
import DeleteButton from "@/components/DeleteButton";
import ImportButton from "@/components/ImportButton";
import { createDrawing, deleteDrawing, renameDrawing, rotateShareLink, setPublic } from "./actions";

// Reads the store on every request.
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const drawings = await listDrawings();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <header className="mb-8 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My drawings</h1>
        <form action="/api/logout" method="post">
          <button className="btn">Log out</button>
        </form>
      </header>

      <div className="mb-8 flex flex-wrap gap-2">
        <form action={createDrawing} className="flex flex-1 gap-2">
          <input name="title" placeholder="New drawing title" className="input flex-1" />
          <button className="btn btn-primary">Create</button>
        </form>
        <ImportButton />
      </div>

      {drawings.length === 0 && <p className="text-neutral-500">No drawings yet.</p>}

      <ul className="flex flex-col gap-3">
        {drawings.map((d) => (
          <li key={d.id} className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/d/${d.id}`} className="mr-auto text-lg font-medium hover:underline">
                {d.title}
              </Link>
              <span className="text-xs text-neutral-500">
                edited {new Date(d.updatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <form action={renameDrawing.bind(null, d.id)} className="flex gap-2">
                <input name="title" defaultValue={d.title} className="input w-44" aria-label="Title" />
                <button className="btn">Rename</button>
              </form>
              <form action={setPublic.bind(null, d.id, !d.isPublic)}>
                <button className="btn">{d.isPublic ? "Make private" : "Make public"}</button>
              </form>
              <form action={deleteDrawing.bind(null, d.id)}>
                <DeleteButton title={d.title} />
              </form>
            </div>

            {d.isPublic && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-neutral-500">Public read-only link:</span>
                <CopyLink path={`/share/${d.shareSlug}`} />
                <form action={rotateShareLink.bind(null, d.id)}>
                  <button className="btn" title="Old link stops working">New link</button>
                </form>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
