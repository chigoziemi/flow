"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { createBoard } from "../actions";

export function NewBoardCard({ workspaceId }: { workspaceId: string }) {
  const [naming, setNaming] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function submit(form: FormData) {
    const name = String(form.get("name") ?? "").trim();
    if (!name) return setNaming(false);
    startTransition(async () => {
      const res = await createBoard(workspaceId, name);
      if (res?.error) toast(res.error);
    });
  }

  if (naming) {
    return (
      <form action={submit} className="flex flex-col justify-end rounded-lg border border-ink bg-paper p-4">
        <label className="mb-2 text-sm text-grey" htmlFor={`nb-${workspaceId}`}>
          Board name
        </label>
        <input
          id={`nb-${workspaceId}`}
          name="name"
          autoFocus
          maxLength={120}
          disabled={pending}
          onKeyDown={(e) => e.key === "Escape" && setNaming(false)}
          className="mb-3 rounded-md border border-line bg-paper px-2 py-1.5 outline-none focus:border-ink"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-black py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create board"}
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setNaming(true)}
      className="flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line text-grey transition-colors hover:border-ink hover:text-ink"
    >
      <Plus size={20} />
      <span className="text-sm font-medium">New board</span>
    </button>
  );
}
