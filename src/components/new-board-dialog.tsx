"use client";

import { X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { createBoardFromTemplate } from "@/app/(app)/actions";
import { colorVar } from "@/lib/colors";
import { TEMPLATES } from "@/lib/templates";
import { useToast } from "./ui/toast";

/** Name a new board and pick what it starts with. */
export function NewBoardDialog({
  workspaceId,
  workspaceName,
  onClose,
}: {
  workspaceId: string;
  workspaceName: string;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("starter");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const chosen = TEMPLATES.find((t) => t.id === template)!;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createBoardFromTemplate(workspaceId, name.trim() || chosen.name, template);
      if (res?.error) toast(res.error);
      else onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-3 sm:py-[8vh]" onClick={() => !pending && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-board-title"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="new-board-title" className="font-serif text-2xl">
              New board
            </h2>
            <p className="mt-0.5 text-sm text-grey">In {workspaceName}. Start from a template, then make it yours.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        <div className="px-6 py-5">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Board name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder={chosen.name}
              className="w-full rounded-md border border-line bg-paper px-3 py-2 outline-none focus:border-ink"
            />
          </label>

          <fieldset className="mt-5">
            <legend className="mb-2 text-sm font-medium">Template</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={template === t.id}
                  onClick={() => setTemplate(t.id)}
                  className={`flex flex-col rounded-lg border p-3 text-left transition-colors ${
                    template === t.id ? "border-ink bg-wash" : "border-line hover:border-grey"
                  }`}
                >
                  <span className="mb-2 flex gap-1" aria-hidden>
                    {(t.groups.length ? t.groups : [{ color: "slate" }, { color: "sage" }]).slice(0, 3).map((g, i) => (
                      <span key={i} className="h-1.5 w-6 rounded-full" style={{ background: colorVar(g.color) }} />
                    ))}
                  </span>
                  <span className="text-sm font-medium">{t.name}</span>
                  <span className="mt-0.5 text-xs leading-snug text-grey">{t.description}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 flex items-center gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-60"
            >
              {pending ? "Creating…" : "Create board"}
            </button>
            <button type="button" onClick={onClose} disabled={pending} className="rounded-md px-3 py-2 text-sm hover:bg-wash">
              Cancel
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
