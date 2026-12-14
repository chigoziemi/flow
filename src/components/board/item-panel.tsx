"use client";

import { MessageCircle, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { colorVar } from "@/lib/colors";
import { deserialize, parts } from "@/lib/mentions";
import { createClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/live";
import { timeAgo } from "@/lib/time";
import type { Item, ItemUpdate, Member, Role } from "@/lib/types";
import { Avatar } from "../ui/avatar";
import { EditableText } from "../ui/editable-text";
import { MentionInput, type MentionInputHandle } from "../ui/mention-input";
import { MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";
import type { BoardApi } from "./use-board";

const SELECT = "*, author:profiles(id, full_name, email, avatar_color)";

/** Side panel with an item's updates (comments), Monday-style. */
export function ItemPanel({
  api,
  item,
  groupColor,
  members,
  me,
  myRole,
  onClose,
}: {
  api: BoardApi;
  item: Item;
  groupColor: string | undefined;
  members: Member[];
  me: Member;
  myRole: Role;
  onClose: () => void;
}) {
  const [updates, setUpdates] = useState<ItemUpdate[] | null>(null);
  const [posting, setPosting] = useState(false);
  const composer = useRef<MentionInputHandle>(null);
  const toast = useToast();
  const { trackUpdate } = api;

  const upsert = useCallback((u: ItemUpdate) => {
    setUpdates((list) => {
      const rest = (list ?? []).filter((x) => x.id !== u.id);
      return [u, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
    });
  }, []);

  // Load, then follow changes made by anyone.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    void supabase
      .from("item_updates")
      .select(SELECT)
      .eq("item_id", item.id)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast(`Couldn't load updates: ${error.message}`);
        setUpdates((data as ItemUpdate[] | null) ?? []);
      });

    const refetch = async (id: string) => {
      const { data } = await supabase.from("item_updates").select(SELECT).eq("id", id).maybeSingle();
      if (data && !cancelled) upsert(data as ItemUpdate);
    };
    const close = openChannel(`item:${item.id}`, undefined, (channel) =>
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "item_updates", filter: `item_id=eq.${item.id}` },
          (p) => void refetch(p.new.id as string),
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "item_updates", filter: `item_id=eq.${item.id}` },
          (p) => void refetch(p.new.id as string),
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "item_updates" }, (p) =>
          setUpdates((list) => list?.filter((x) => x.id !== p.old.id) ?? list),
        ),
    );

    return () => {
      cancelled = true;
      close();
    };
  }, [item.id, toast, upsert]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLInputElement)) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function post(body: string) {
    setPosting(true);
    const optimistic: ItemUpdate = {
      id: crypto.randomUUID(),
      item_id: item.id,
      board_id: item.board_id,
      author_id: me.id,
      body,
      created_at: new Date().toISOString(),
      edited_at: null,
      author: me,
    };
    upsert(optimistic);
    trackUpdate(optimistic.id, item.id);
    composer.current?.clear();
    const { error } = await createClient()
      .from("item_updates")
      .insert({ id: optimistic.id, item_id: item.id, board_id: item.board_id, body });
    setPosting(false);
    if (error) {
      setUpdates((list) => list?.filter((x) => x.id !== optimistic.id) ?? list);
      trackUpdate(optimistic.id, null);
      toast(`Couldn't post: ${error.message}`);
    }
  }

  async function edit(u: ItemUpdate, body: string) {
    const edited_at = new Date().toISOString();
    upsert({ ...u, body, edited_at });
    const { error } = await createClient().from("item_updates").update({ body, edited_at }).eq("id", u.id);
    if (error) {
      upsert(u);
      toast(`Couldn't save: ${error.message}`);
    }
  }

  async function remove(u: ItemUpdate) {
    if (!confirm("Delete this update?")) return;
    setUpdates((list) => list?.filter((x) => x.id !== u.id) ?? list);
    trackUpdate(u.id, null);
    const { error } = await createClient().from("item_updates").delete().eq("id", u.id);
    if (error) {
      upsert(u);
      trackUpdate(u.id, item.id);
      toast(`Couldn't delete: ${error.message}`);
    }
  }

  const canModerate = myRole === "owner" || myRole === "admin";

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={`${item.name} updates`}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[560px] flex-col border-l border-line bg-cream shadow-[-12px_0_40px_rgba(0,0,0,0.15)]"
      >
        <header className="border-b border-line bg-paper px-6 pb-0 pt-4" style={{ boxShadow: `inset 0 4px 0 ${colorVar(groupColor)}` }}>
          <div className="flex items-start gap-2">
            <div className="-ml-1.5 min-w-0 flex-1">
              <EditableText
                value={item.name}
                maxLength={255}
                onSave={(name) => api.renameItem(item.id, name)}
                className="font-serif text-2xl leading-snug"
                inputClassName="w-full font-serif text-2xl leading-snug"
              />
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
              <X size={20} />
            </button>
          </div>
          <nav className="mt-3 flex text-sm" aria-label="Item sections">
            <span className="flex items-center gap-1.5 border-b-2 border-ink px-2 pb-2 font-medium">
              <MessageCircle size={15} /> Updates
              {updates && updates.length > 0 && <span className="text-grey">/ {updates.length}</span>}
            </span>
          </nav>
        </header>

        <div className="scroll-quiet flex-1 overflow-y-auto px-6 py-5">
          <MentionInput
            ref={composer}
            members={members}
            autoFocus
            placeholder="Write an update and mention others with @"
            submitLabel="Update"
            pending={posting}
            onSubmit={(body) => void post(body)}
          />

          <div className="mt-6 space-y-4">
            {updates === null && <p className="text-sm text-grey">Loading updates…</p>}
            {updates?.length === 0 && (
              <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
                <p className="font-serif text-lg">No updates yet</p>
                <p className="mt-1 text-sm text-grey">
                  Share progress, ask a question, or @mention a teammate to bring them in.
                </p>
              </div>
            )}
            {updates?.map((u) => (
              <UpdateCard
                key={u.id}
                update={u}
                members={members}
                mine={u.author_id === me.id}
                canDelete={u.author_id === me.id || canModerate}
                onEdit={(body) => void edit(u, body)}
                onDelete={() => void remove(u)}
              />
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}

function UpdateCard({
  update,
  members,
  mine,
  canDelete,
  onEdit,
  onDelete,
}: {
  update: ItemUpdate;
  members: Member[];
  mine: boolean;
  canDelete: boolean;
  onEdit: (body: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const author = update.author;
  const name = author?.full_name || author?.email || "Former member";

  return (
    <article className="rounded-lg border border-line bg-paper px-4 py-3.5">
      <div className="flex items-center gap-2.5">
        {author ? <Avatar member={author} size={30} /> : <span className="h-[30px] w-[30px] rounded-full bg-line" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-grey" title={new Date(update.created_at).toLocaleString("en-GB")}>
            {timeAgo(update.created_at)}
            {update.edited_at && " · edited"}
          </p>
        </div>
        {(mine || canDelete) && (
          <>
            <button
              ref={anchor}
              type="button"
              onClick={() => setMenu((m) => !m)}
              aria-label="Update options"
              className="rounded-md p-1 text-grey hover:bg-wash"
            >
              <MoreHorizontal size={16} />
            </button>
            <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} align="end" className="w-40 p-1.5">
              {mine && (
                <MenuItem
                  icon={<Pencil size={14} />}
                  onClick={() => {
                    setMenu(false);
                    setEditing(true);
                  }}
                >
                  Edit
                </MenuItem>
              )}
              {canDelete && (
                <MenuItem
                  danger
                  icon={<Trash2 size={14} />}
                  onClick={() => {
                    setMenu(false);
                    onDelete();
                  }}
                >
                  Delete
                </MenuItem>
              )}
            </Popover>
          </>
        )}
      </div>

      <div className="mt-2.5">
        {editing ? (
          <EditBody
            body={update.body}
            members={members}
            onCancel={() => setEditing(false)}
            onSave={(body) => {
              setEditing(false);
              if (body !== update.body) onEdit(body);
            }}
          />
        ) : (
          <UpdateBody body={update.body} />
        )}
      </div>
    </article>
  );
}

function EditBody({
  body,
  members,
  onSave,
  onCancel,
}: {
  body: string;
  members: Member[];
  onSave: (body: string) => void;
  onCancel: () => void;
}) {
  const [initial] = useState(() => deserialize(body));
  return (
    <MentionInput
      members={members}
      initialText={initial.text}
      initialMentions={initial.mentions}
      autoFocus
      submitLabel="Save"
      onSubmit={onSave}
      onCancel={onCancel}
    />
  );
}

export function UpdateBody({ body }: { body: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
      {parts(body).map((p, i) =>
        "mention" in p ? (
          <span key={i} className="rounded bg-oxblood-tint px-1 font-medium text-oxblood">
            @{p.mention.name}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}
