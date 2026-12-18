"use client";

import { FileText, Link2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";
import type { Item } from "@/lib/types";
import { MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";

type LinkedDoc = { id: string; title: string; icon: string | null };

async function fetchDocs(itemId: string): Promise<LinkedDoc[]> {
  const { data } = await createClient()
    .from("item_docs")
    .select("created_at, docs(id, title, icon)")
    .eq("item_id", itemId)
    .order("created_at");
  // A doc someone can't open (private) comes back as null and is left out.
  return (data ?? []).flatMap((r) => (r.docs ? [r.docs as LinkedDoc] : []));
}

/** Docs attached to an item: open them, make one, or attach one from the workspace. */
export function ItemDocs({
  item,
  workspaceId,
  canLink,
  onCount,
}: {
  item: Item;
  workspaceId: string;
  /** Members who can edit the board; guests and viewers only read. */
  canLink: boolean;
  onCount?: (n: number) => void;
}) {
  const [docs, setDocs] = useState<LinkedDoc[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [choices, setChoices] = useState<LinkedDoc[] | null>(null);
  const [busy, setBusy] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const router = useRouter();

  const load = useCallback(() => {
    void fetchDocs(item.id).then((list) => {
      setDocs(list);
      onCount?.(list.length);
    });
  }, [item.id, onCount]);

  useEffect(() => {
    let alive = true;
    const apply = (list: LinkedDoc[]) => {
      if (!alive) return;
      setDocs(list);
      onCount?.(list.length);
    };
    const reload = () => void fetchDocs(item.id).then(apply);
    reload();
    const close = openChannel(`item-docs:${item.id}`, undefined, (ch) =>
      ch
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "item_docs", filter: `item_id=eq.${item.id}` }, reload)
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "item_docs" }, reload),
    );
    return () => {
      alive = false;
      close();
    };
  }, [item.id, onCount]);

  async function openChoices() {
    setAdding(true);
    const { data } = await createClient()
      .from("docs")
      .select("id, title, icon")
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .limit(50);
    setChoices(data ?? []);
  }

  async function attach(doc: LinkedDoc) {
    setAdding(false);
    const { error } = await createClient().from("item_docs").insert({ item_id: item.id, doc_id: doc.id, board_id: item.board_id });
    if (error) toast(error.code === "23505" ? "That doc is already here." : "Couldn't attach the doc.");
    else load();
  }

  async function createDoc() {
    setBusy(true);
    const { data, error } = await createClient().rpc("create_item_doc", { p_item: item.id });
    setBusy(false);
    if (error) {
      toast(error.message.includes("not_allowed") ? "Only workspace members can make docs." : "Couldn't make the doc.");
      return;
    }
    router.push(`/docs/${data}`);
  }

  async function detach(doc: LinkedDoc) {
    setDocs((d) => d?.filter((x) => x.id !== doc.id) ?? null);
    const { error } = await createClient().from("item_docs").delete().eq("item_id", item.id).eq("doc_id", doc.id);
    if (error) {
      toast("Couldn't remove the doc.");
      load();
    }
  }

  const linked = new Set((docs ?? []).map((d) => d.id));
  const available = (choices ?? []).filter((d) => !linked.has(d.id));

  return (
    <div className="space-y-4">
      {canLink && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void createDoc()}
            className="flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            <Plus size={15} /> {busy ? "Making…" : "New doc"}
          </button>
          <button
            ref={anchor}
            type="button"
            onClick={() => void openChoices()}
            className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash"
          >
            <Link2 size={15} /> Attach a doc
          </button>
          <Popover anchorRef={anchor} open={adding} onClose={() => setAdding(false)} className="w-72 p-1.5">
            {choices === null ? (
              <p className="px-2 py-2 text-sm text-grey">Loading…</p>
            ) : available.length === 0 ? (
              <p className="px-2 py-2 text-sm text-grey">No other docs in this workspace.</p>
            ) : (
              <div className="scroll-quiet max-h-72 overflow-y-auto">
                {available.map((d) => (
                  <MenuItem key={d.id} icon={d.icon ? <span className="text-sm">{d.icon}</span> : <FileText size={14} />} onClick={() => void attach(d)}>
                    <span className="truncate">{d.title || "Untitled doc"}</span>
                  </MenuItem>
                ))}
              </div>
            )}
          </Popover>
        </div>
      )}

      {docs === null ? (
        <p className="text-sm text-grey">Loading docs…</p>
      ) : docs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
          <p className="font-serif text-lg">No docs yet</p>
          <p className="mt-1 text-sm text-grey">Keep a brief, notes or a plan for this item in a doc everyone can edit.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line" aria-label="Docs">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
              {d.icon ? <span className="w-5 text-center">{d.icon}</span> : <FileText size={17} className="text-grey" />}
              <Link href={`/docs/${d.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                {d.title || "Untitled doc"}
              </Link>
              {canLink && (
                <button
                  type="button"
                  onClick={() => void detach(d)}
                  aria-label={`Remove ${d.title || "Untitled doc"} from this item`}
                  className="rounded-md p-1 text-grey hover:bg-wash"
                >
                  <X size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
