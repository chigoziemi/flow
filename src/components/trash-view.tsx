"use client";

import { Archive, ArchiveRestore, FileText, Folder, LayoutGrid, RotateCcw, Rows3, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { purgeTrash, restoreTrash, setBoardArchived } from "@/app/(app)/actions";
import type { ArchivedBoard, TrashRow } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { useRefreshOnReturn } from "@/lib/use-refresh-on-return";
import { useConfirm } from "./ui/confirm";
import { useToast } from "./ui/toast";

const KIND_ICON = { item: Rows3, group: Folder, board: LayoutGrid, doc: FileText } as const;

/** Deleted items, groups, boards and docs, restorable for 30 days. */
export function TrashView({ entries }: { entries: TrashRow[] }) {
  useRefreshOnReturn();
  const ask = useConfirm();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function restore(e: TrashRow) {
    setBusy(e.id);
    startTransition(async () => {
      const res = await restoreTrash(e.id);
      setBusy(null);
      if ("error" in res && res.error) {
        toast(res.error);
        return;
      }
      toast(
        `Restored "${e.name}"`,
        e.kind === "doc"
          ? { label: "Open doc", run: () => router.push(`/docs/${e.doc_id}`) }
          : { label: "Open board", run: () => router.push(`/boards/${e.board_id}`) },
      );
      router.refresh();
    });
  }

  async function purge(e: TrashRow) {
    const ok = await ask({
      title: `Delete "${e.name}" for good?`,
      message:
        e.kind === "doc"
          ? "The doc and its images will be gone. This can't be undone."
          : e.kind === "board"
          ? "The board, everything on it and its files will be gone. This can't be undone."
          : `${e.item_ids.length} ${e.item_ids.length === 1 ? "item" : "items"} and their files will be gone. This can't be undone.`,
      confirmLabel: "Delete forever",
    });
    if (!ok) return;
    setBusy(e.id);
    startTransition(async () => {
      const res = await purgeTrash(e.id);
      setBusy(null);
      if (res.error) toast(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
      <h1 className="font-serif text-4xl">Trash</h1>
      <p className="mt-2 text-grey">
        Deleted items, groups, boards and docs stay here for 30 days. Restore them, or delete them for good sooner.
      </p>

      {entries.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <Trash2 size={28} className="mx-auto text-soft" />
          <p className="mt-3 font-serif text-xl">The trash is empty</p>
          <p className="mt-1 text-sm text-grey">Anything you delete will wait here for 30 days.</p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line rounded-lg border border-line bg-paper" aria-label="Deleted things">
          {entries.map((e) => {
            const Icon = KIND_ICON[e.kind];
            const what =
              e.kind === "doc"
                ? "Doc"
                : e.kind === "board"
                ? "Board"
                : e.kind === "group"
                  ? `Group on ${e.boardName}`
                  : `${/^\d+ items$/.test(e.name) ? "Items" : "Item"} on ${e.boardName}`;
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Icon size={18} className="shrink-0 text-grey" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{e.name}</p>
                  <p className="truncate text-xs text-grey">
                    {what} · {e.workspaceName} · deleted {formatDate(e.deleted_at.slice(0, 10))}
                    {e.deletedByName ? ` by ${e.deletedByName}` : ""} ·{" "}
                    {e.daysLeft === 0 ? "goes today" : `${e.daysLeft} ${e.daysLeft === 1 ? "day" : "days"} left`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy === e.id}
                  onClick={() => restore(e)}
                  aria-label={`Restore ${e.name}`}
                  className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash disabled:opacity-50"
                >
                  <RotateCcw size={14} /> Restore
                </button>
                <button
                  type="button"
                  disabled={busy === e.id}
                  onClick={() => void purge(e)}
                  aria-label={`Delete ${e.name} forever`}
                  className="rounded-md px-3 py-1.5 text-sm text-oxblood hover:bg-oxblood-tint disabled:opacity-50"
                >
                  Delete forever
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Boards put away when finished: read-only until restored. */
export function ArchiveView({ boards }: { boards: (ArchivedBoard & { canRestore: boolean })[] }) {
  useRefreshOnReturn();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function unarchive(b: ArchivedBoard) {
    setBusy(b.id);
    startTransition(async () => {
      const res = await setBoardArchived(b.id, false);
      setBusy(null);
      if (res.error) toast(res.error);
      else {
        toast(`Restored "${b.name}"`);
        router.refresh();
      }
    });
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
      <h1 className="font-serif text-4xl">Archive</h1>
      <p className="mt-2 text-grey">
        Finished boards, out of the sidebar but kept. Open one to read it, or restore it to work on it again.
      </p>

      {boards.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <Archive size={28} className="mx-auto text-soft" />
          <p className="mt-3 font-serif text-xl">No archived boards</p>
          <p className="mt-1 text-sm text-grey">Archive a board from its ⋯ menu when the work is done.</p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line rounded-lg border border-line bg-paper" aria-label="Archived boards">
          {boards.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <LayoutGrid size={18} className="shrink-0 text-grey" />
              <div className="min-w-0 flex-1">
                <Link href={`/boards/${b.id}`} className="truncate font-medium hover:underline">
                  {b.name}
                </Link>
                <p className="truncate text-xs text-grey">
                  {b.workspaceName} · archived {formatDate(b.archivedAt.slice(0, 10))}
                </p>
              </div>
              {b.canRestore && (
                <button
                  type="button"
                  disabled={busy === b.id}
                  onClick={() => unarchive(b)}
                  aria-label={`Restore ${b.name}`}
                  className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash disabled:opacity-50"
                >
                  <ArchiveRestore size={14} /> Restore
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="mx-auto max-w-4xl animate-pulse px-4 py-10 sm:px-8">
      <div className="h-9 w-40 rounded bg-line" />
      <div className="mt-3 h-4 w-80 rounded bg-line" />
      <div className="mt-10 space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-14 rounded-md bg-paper" />
        ))}
      </div>
    </div>
  );
}
