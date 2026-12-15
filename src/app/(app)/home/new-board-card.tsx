"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { NewBoardDialog } from "@/components/new-board-dialog";

export function NewBoardCard({ workspaceId, workspaceName }: { workspaceId: string; workspaceName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line text-grey transition-colors hover:border-ink hover:text-ink"
      >
        <Plus size={20} />
        <span className="text-sm font-medium">New board</span>
      </button>
      {open && <NewBoardDialog workspaceId={workspaceId} workspaceName={workspaceName} onClose={() => setOpen(false)} />}
    </>
  );
}
