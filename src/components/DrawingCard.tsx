"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LockIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import type { DrawingMeta } from "@/lib/store";
import { deleteDrawing, renameDrawing, rotateShareLink, setPublic } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function timeAgo(ms: number): string {
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const seconds = Math.round((ms - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export default function DrawingCard({ drawing }: { drawing: DrawingMeta }) {
  const [pending, startTransition] = useTransition();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const sharePath = `/share/${drawing.shareSlug}`;

  function run(action: () => Promise<void>, success: string) {
    startTransition(async () => {
      try {
        await action();
        toast.success(success);
      } catch {
        toast.error("Something went wrong");
      }
    });
  }

  async function copyLink() {
    await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).toString());
    toast.success("Link copied");
  }

  // Rendered by both the "..." dropdown and the right-click context menu.
  function menuItems(
    Item: typeof DropdownMenuItem | typeof ContextMenuItem,
    Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator,
  ) {
    return (
      <>
        <Item render={<Link href={`/d/${drawing.id}`} />}>
          <PencilIcon /> Open editor
        </Item>
        <Item onClick={() => setRenameOpen(true)}>
          <PencilIcon /> Rename
        </Item>
        <Separator />
        {drawing.isPublic ? (
          <>
            <Item onClick={copyLink}>
              <CopyIcon /> Copy public link
            </Item>
            <Item
              onClick={() => run(() => rotateShareLink(drawing.id), "New link created; the old one no longer works")}
            >
              <RefreshCwIcon /> Replace link
            </Item>
            <Item onClick={() => run(() => setPublic(drawing.id, false), "Drawing is now private")}>
              <LockIcon /> Make private
            </Item>
          </>
        ) : (
          <Item onClick={() => run(() => setPublic(drawing.id, true), "Drawing is now public")}>
            <GlobeIcon /> Make public
          </Item>
        )}
        <Separator />
        <Item variant="destructive" onClick={() => setDeleteOpen(true)}>
          <Trash2Icon /> Delete
        </Item>
      </>
    );
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<Card aria-busy={pending} className="relative transition-colors hover:bg-muted/40" />}
      >
        <CardHeader>
          <CardTitle className="flex items-center gap-2 truncate">
            {/* The link's ::after covers the card, so clicking anywhere opens the editor. */}
            <Link href={`/d/${drawing.id}`} className="truncate after:absolute after:inset-0">
              {drawing.title}
            </Link>
            {pending && <Spinner className="text-muted-foreground" />}
          </CardTitle>
          <CardDescription suppressHydrationWarning>Edited {timeAgo(drawing.updatedAt)}</CardDescription>
          <CardAction className="relative z-10">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Actions" />}>
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {menuItems(DropdownMenuItem, DropdownMenuSeparator)}
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          {drawing.isPublic ? (
            <>
              <Badge variant="secondary" className="w-fit">
                <GlobeIcon /> Public, read-only
              </Badge>
              <div className="relative z-10 flex gap-2">
                <Input readOnly value={sharePath} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                <Tooltip>
                  <TooltipTrigger
                    render={<Button variant="outline" size="icon" onClick={copyLink} aria-label="Copy link" />}
                  >
                    <CopyIcon />
                  </TooltipTrigger>
                  <TooltipContent>Copy link</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="outline"
                        size="icon"
                        render={<a href={sharePath} target="_blank" />}
                        aria-label="Open public view"
                      />
                    }
                  >
                    <ExternalLinkIcon />
                  </TooltipTrigger>
                  <TooltipContent>Open public view</TooltipContent>
                </Tooltip>
              </div>
            </>
          ) : (
            <Badge variant="outline" className="w-fit">
              <LockIcon /> Private
            </Badge>
          )}
        </CardContent>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">{menuItems(ContextMenuItem, ContextMenuSeparator)}</ContextMenuContent>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(new FormData(e.currentTarget).get("title") ?? "");
              setRenameOpen(false);
              run(() => renameDrawing(drawing.id, title), "Renamed");
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename drawing</DialogTitle>
            </DialogHeader>
            <Input name="title" defaultValue={drawing.title} autoFocus aria-label="Title" />
            <DialogFooter>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20">
              <Trash2Icon />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete &ldquo;{drawing.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the drawing and its images. Its public link stops working.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDeleteOpen(false);
                run(() => deleteDrawing(drawing.id), "Drawing deleted");
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ContextMenu>
  );
}
