import { LogOutIcon, PenToolIcon } from "lucide-react";
import { listDrawings } from "@/lib/store";
import CreateDrawingDialog from "@/components/CreateDrawingDialog";
import DrawingCard from "@/components/DrawingCard";
import ImportButton from "@/components/ImportButton";
import ThemeToggle from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";

// Reads the store on every request.
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const drawings = await listDrawings();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-4">
          <PenToolIcon className="size-5" />
          <span className="mr-auto font-semibold">My Excalidraw</span>
          <ThemeToggle />
          <form action="/api/logout" method="post">
            <Button type="submit" variant="ghost" size="icon" aria-label="Log out">
              <LogOutIcon />
            </Button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Drawings</h1>
            <p className="text-sm text-muted-foreground">
              {drawings.length} {drawings.length === 1 ? "drawing" : "drawings"},{" "}
              {drawings.filter((d) => d.isPublic).length} public
            </p>
          </div>
          <div className="flex gap-2">
            <ImportButton />
            <CreateDrawingDialog />
          </div>
        </div>

        {drawings.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-16 text-center">
            <PenToolIcon className="size-8 text-muted-foreground" />
            <p className="font-medium">No drawings yet</p>
            <p className="text-sm text-muted-foreground">Create one or import a .excalidraw file.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {drawings.map((d) => (
              <DrawingCard key={d.id} drawing={d} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
