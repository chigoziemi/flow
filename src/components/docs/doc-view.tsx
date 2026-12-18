"use client";

import { CloudOff, Eye, FileText, History, Lock, LockOpen, MessageSquare, MoreHorizontal, SmilePlus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { deleteDoc, renameDoc, setDocPrivate } from "@/app/(app)/actions";
import { initials } from "@/lib/colors";
import type { DocData } from "@/lib/data";
import { DocSync, type Peer } from "@/lib/docs/sync";
import { createClient } from "@/lib/supabase/client";
import { DocContext, type AnyEditor, type DocContextValue } from "./doc-context";
import { CreateItemsDialog, ItemPickerDialog, type PickedItem } from "./doc-dialogs";
import { inlineText } from "./inline-text";
import { useConfirm } from "../ui/confirm";
import { MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";

const DocEditor = dynamic(() => import("./doc-editor"), { ssr: false, loading: () => <EditorSkeleton /> });

const ICONS = ["📄", "📝", "📌", "📋", "🗂️", "📅", "✅", "💡", "🎯", "🚀", "📣", "🧭", "🛠️", "📊", "🤝", "❓", "⭐", "🔥", "🌱", "🧪"];

export function DocView({ initial }: { initial: DocData }) {
  const { doc, workspace, me } = initial;
  const [sync, setSync] = useState<DocSync | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // One DocSync per open doc: load, join the channel, and tidy up on leave.
  // Keyed on plain values: router.refresh() hands down fresh objects, which mustn't reconnect.
  const { id: meId, name: meName, color: meColor } = me;
  useEffect(() => {
    const s = new DocSync(doc.id, { id: meId, name: meName, color: meColor });
    let alive = true;
    s.start().then(
      () => alive && setSync(s),
      (e: Error) => alive && setFailed(e.message === "not_found" ? "This doc was deleted, or you no longer have access." : e.message),
    );
    return () => {
      alive = false;
      s.destroy();
    };
  }, [doc.id, meId, meName, meColor]);

  if (failed) return <DocUnavailable message={failed} />;
  if (!sync) return <DocSkeleton />;
  return <LoadedDoc initial={initial} sync={sync} workspaceName={workspace.name} />;
}

function LoadedDoc({ initial, sync, workspaceName }: { initial: DocData; sync: DocSync; workspaceName: string }) {
  const { doc, me, canSetPrivate } = initial;
  const editable = initial.canEdit && sync.canEdit;
  const { status, peers } = useSyncExternalStore(sync.subscribe, sync.getSnapshot, sync.getSnapshot);
  const [title, setTitle] = useState(doc.title);
  const [icon, setIcon] = useState(doc.icon);
  const [isPrivate, setIsPrivate] = useState(doc.private);
  const [menuOpen, setMenuOpen] = useState(false);
  const [iconOpen, setIconOpen] = useState(false);
  const menuAnchor = useRef<HTMLButtonElement>(null);
  const iconAnchor = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<AnyEditor | null>(null);
  const [picking, setPicking] = useState<AnyEditor | null>(null);
  const [creating, setCreating] = useState<{ editor: AnyEditor; blocks: { id: string; text: string }[] } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, startTransition] = useTransition();
  const ask = useConfirm();
  const toast = useToast();
  const router = useRouter();

  // Someone else renamed it, changed its icon or privacy.
  useEffect(
    () =>
      sync.onMeta((m) => {
        if (m.title !== undefined) setTitle(m.title);
        if (m.icon !== undefined) setIcon(m.icon);
        if (m.private !== undefined) setIsPrivate(m.private);
        router.refresh();
      }),
    [sync, router],
  );

  function saveMeta(next: { title?: string; icon?: string | null }, delay = 600) {
    sync.sendMeta(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      startTransition(async () => {
        const res = await renameDoc(doc.id, next.title ?? title, next.icon);
        if (res.error) toast(res.error);
        else router.refresh(); // the sidebar shows the new title
      });
    }, delay);
  }

  const [panel, setPanel] = useState<"comments" | "history" | null>(null);
  const togglePanel = (p: "comments" | "history") => setPanel((cur) => (cur === p ? null : p));

  const onReady = useCallback((editor: AnyEditor) => {
    editorRef.current = editor;
  }, []);

  // Private docs: only their creator and the workspace's owners and admins can be told.
  const mentionable = useMemo(
    () =>
      isPrivate
        ? initial.members.filter((m) => m.id === doc.createdBy || m.role === "owner" || m.role === "admin")
        : initial.members,
    [isPrivate, initial.members, doc.createdBy],
  );

  const ctx = useMemo<DocContextValue>(
    () => ({
      docId: doc.id,
      editable,
      boards: initial.boards,
      members: mentionable,
      pickItem: (editor) => setPicking(editor),
      createItems: (editor) => {
        const selected = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
        const blocks = selected.flatMap((b: { id: string; content?: unknown }) => {
          if (!Array.isArray(b.content)) return [];
          // Lines that already link an item stay as they are.
          if ((b.content as { type?: string }[]).some((c) => c.type === "item")) return [];
          const text = inlineText(b.content).trim();
          return text ? [{ id: b.id, text }] : [];
        });
        if (blocks.length === 0) {
          toast("Select some lines of text to turn into items.");
          return;
        }
        if (blocks.length > 100) {
          toast("Select up to 100 lines at a time.");
          return;
        }
        setCreating({ editor, blocks });
      },
      mentioned: (userId, name) => {
        void createClient()
          .rpc("mention_in_doc", { p_doc: doc.id, p_user: userId })
          .then(({ data, error }) => {
            if (error) toast(`Couldn't notify ${name}`);
            else if (data === false) toast(`${name} can't open this doc, so they weren't notified.`);
          });
      },
      allMembers: initial.members,
      commented: ({ kind, userIds, excerpt }) => {
        // A new thread tells the doc's creator; a reply tells everyone already in the thread.
        const ids = kind === "thread" ? (doc.createdBy ? [doc.createdBy] : []) : userIds;
        if (ids.length === 0) return;
        // A Supabase query only runs once it's awaited or then'd.
        void createClient()
          .rpc("comment_in_doc", { p_doc: doc.id, p_users: ids, p_excerpt: excerpt })
          .then(({ error }) => {
            if (error) toast("Your comment was saved, but people couldn't be notified.");
          });
      },
    }),
    [doc.id, doc.createdBy, editable, initial.boards, initial.members, mentionable, toast],
  );

  function insertItem(editor: AnyEditor, item: PickedItem) {
    setPicking(null);
    editor.focus();
    editor.insertInlineContent([{ type: "item", props: item }, " "]);
  }

  async function remove() {
    setMenuOpen(false);
    const ok = await ask({
      title: `Delete "${title || "Untitled doc"}"?`,
      message: "It goes to the trash, where it can be restored for 30 days.",
      confirmLabel: "Delete doc",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deleteDoc(doc.id);
      if (res?.error) toast(res.error);
    });
  }

  function togglePrivate() {
    setMenuOpen(false);
    const next = !isPrivate;
    startTransition(async () => {
      const res = await setDocPrivate(doc.id, next);
      if (res.error) {
        toast(res.error);
        return;
      }
      setIsPrivate(next);
      sync.sendMeta({ private: next });
      toast(next ? "Only you and workspace admins can see this doc now" : "Everyone in the workspace can see this doc now");
    });
  }

  // One avatar per person, others first.
  const others = dedupe(peers).filter((p) => p.userId !== me.id);

  return (
    <div className={`paper-light scroll-quiet h-full overflow-y-auto bg-paper ${panel ? "sm:pr-96" : ""}`}>
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur sm:px-8">
        <p className="min-w-0 flex-1 truncate text-sm text-grey">
          {workspaceName} <span className="text-soft">/</span> {title || "Untitled doc"}
          {isPrivate && <Lock size={12} className="ml-1.5 inline align-[-1px]" aria-label="Private" />}
        </p>
        <SaveStatus status={status} editable={editable} />
        <button
          type="button"
          onClick={() => togglePanel("comments")}
          aria-pressed={panel === "comments"}
          aria-label="Comments"
          title="Comments"
          className={`tap flex items-center justify-center rounded-md p-1.5 hover:bg-wash ${panel === "comments" ? "bg-wash text-ink" : "text-grey"}`}
        >
          <MessageSquare size={18} />
        </button>
        <button
          type="button"
          onClick={() => togglePanel("history")}
          aria-pressed={panel === "history"}
          aria-label="Version history"
          title="Version history"
          className={`tap flex items-center justify-center rounded-md p-1.5 hover:bg-wash ${panel === "history" ? "bg-wash text-ink" : "text-grey"}`}
        >
          <History size={18} />
        </button>
        {others.length > 0 && (
          <div className="flex -space-x-1.5" aria-label={`${others.length} ${others.length === 1 ? "other person" : "others"} here`}>
            {others.slice(0, 5).map((p) => (
              <span
                key={p.userId}
                title={p.name}
                style={{ background: p.color }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-medium text-white ring-2 ring-paper"
              >
                {initials(p.name)}
              </span>
            ))}
            {others.length > 5 && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-wash text-[11px] ring-2 ring-paper">
                +{others.length - 5}
              </span>
            )}
          </div>
        )}
        {editable && (
          <>
            <button
              ref={menuAnchor}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Doc options"
              className="tap flex items-center justify-center rounded-md p-1.5 text-grey hover:bg-wash"
            >
              <MoreHorizontal size={18} />
            </button>
            <Popover anchorRef={menuAnchor} open={menuOpen} onClose={() => setMenuOpen(false)} className="w-56 p-1.5">
              {canSetPrivate && (
                <MenuItem icon={isPrivate ? <LockOpen size={14} /> : <Lock size={14} />} onClick={togglePrivate}>
                  {isPrivate ? "Share with the workspace" : "Make private"}
                </MenuItem>
              )}
              <MenuItem danger icon={<Trash2 size={14} />} onClick={() => void remove()}>
                Delete doc
              </MenuItem>
            </Popover>
          </>
        )}
      </div>

      <div className="mx-auto max-w-4xl pb-32 pt-6 sm:pt-10">
        <div className="flow-doc-gutter">
          {editable ? (
            <>
              <button
                ref={iconAnchor}
                type="button"
                onClick={() => setIconOpen((o) => !o)}
                aria-label={icon ? "Change icon" : "Add icon"}
                className={
                  icon
                    ? "rounded-md text-5xl leading-none hover:bg-wash"
                    : "flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-grey hover:bg-wash"
                }
              >
                {icon ?? (
                  <>
                    <SmilePlus size={15} /> Add icon
                  </>
                )}
              </button>
              <Popover anchorRef={iconAnchor} open={iconOpen} onClose={() => setIconOpen(false)} className="w-64 p-2">
                <div className="grid grid-cols-5 gap-1">
                  {ICONS.map((i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setIconOpen(false);
                        setIcon(i);
                        saveMeta({ title, icon: i }, 0);
                      }}
                      className="rounded-md p-1.5 text-2xl hover:bg-wash"
                    >
                      {i}
                    </button>
                  ))}
                </div>
                {icon && (
                  <button
                    type="button"
                    onClick={() => {
                      setIconOpen(false);
                      setIcon(null);
                      saveMeta({ title, icon: null }, 0);
                    }}
                    className="mt-2 w-full rounded-md px-2 py-1.5 text-left text-sm text-grey hover:bg-wash"
                  >
                    Remove icon
                  </button>
                )}
              </Popover>
              <textarea
                value={title}
                rows={1}
                maxLength={200}
                placeholder="Untitled doc"
                aria-label="Doc title"
                onChange={(e) => {
                  const t = e.target.value.replace(/\n/g, "");
                  setTitle(t);
                  saveMeta({ title: t });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    editorRef.current?.focus();
                  }
                }}
                ref={(el) => {
                  if (el) {
                    el.style.height = "auto";
                    el.style.height = `${el.scrollHeight}px`;
                  }
                }}
                className="mt-2 block w-full resize-none overflow-hidden bg-transparent font-serif text-4xl leading-tight outline-none placeholder:text-soft sm:text-5xl"
              />
            </>
          ) : (
            <>
              {icon && <div className="text-5xl leading-none">{icon}</div>}
              <h1 className={`mt-2 font-serif text-4xl leading-tight sm:text-5xl ${title ? "" : "text-soft"}`}>
                {title || "Untitled doc"}
              </h1>
            </>
          )}
        </div>
        <div className="mt-6">
          <DocContext.Provider value={ctx}>
            <DocEditor
              sync={sync}
              me={me}
              editable={editable}
              onReady={onReady}
              panel={panel}
              onClosePanel={() => setPanel(null)}
            />
          </DocContext.Provider>
        </div>
        {picking && (
          <ItemPickerDialog boards={initial.boards} onPick={(item) => insertItem(picking, item)} onClose={() => setPicking(null)} />
        )}
        {creating && (
          <CreateItemsDialog
            lines={creating.blocks.map((b) => b.text)}
            boards={initial.boards}
            onClose={() => setCreating(null)}
            onCreated={(boardId, boardName, items) => {
              const { editor, blocks } = creating;
              setCreating(null);
              blocks.forEach((b, i) => {
                if (editor.getBlock(b.id)) editor.updateBlock(b.id, { content: [{ type: "item", props: items[i] }] });
              });
              toast(`Created ${items.length} ${items.length === 1 ? "item" : "items"} on ${boardName}`, {
                label: "Open board",
                run: () => router.push(`/boards/${boardId}`),
              });
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Shown for a doc that was deleted, made private, or is in a workspace you're not in. */
export function DocUnavailable({
  message = "It may have been deleted or made private, or it's in a workspace you're not part of.",
}: {
  message?: string;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-8">
      <FileText size={28} className="mx-auto text-soft" />
      <p className="mt-3 font-serif text-2xl">Can&apos;t open this doc</p>
      <p className="mt-1 text-sm text-grey">{message}</p>
      <Link href="/home" className="mt-4 inline-block text-sm text-link hover:underline">
        Back to home
      </Link>
    </div>
  );
}

function SaveStatus({ status, editable }: { status: string; editable: boolean }) {
  if (!editable) {
    return (
      <span className="flex items-center gap-1 text-xs text-grey">
        <Eye size={13} /> View only
      </span>
    );
  }
  if (status === "offline") {
    return (
      <span className="flex items-center gap-1 text-xs text-oxblood" role="status">
        <CloudOff size={13} /> Offline: changes will save when you&apos;re back
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="text-xs text-oxblood" role="status">
        Can&apos;t save: you no longer have edit access
      </span>
    );
  }
  return (
    <span className="text-xs text-grey" role="status">
      {status === "saving" ? "Saving…" : "Saved"}
    </span>
  );
}

function dedupe(peers: Peer[]) {
  const seen = new Map<string, Peer>();
  for (const p of peers) if (!seen.has(p.userId)) seen.set(p.userId, p);
  return [...seen.values()];
}

function EditorSkeleton() {
  return (
    <div className="animate-pulse space-y-3 px-[54px]">
      <div className="h-4 w-3/4 rounded bg-line" />
      <div className="h-4 w-2/3 rounded bg-line" />
      <div className="h-4 w-1/2 rounded bg-line" />
    </div>
  );
}

export function DocSkeleton() {
  return (
    <div className="paper-light h-full animate-pulse bg-paper">
      <div className="border-b border-line px-8 py-3">
        <div className="h-3 w-48 rounded bg-line" />
      </div>
      <div className="mx-auto max-w-4xl px-[54px] pt-12">
        <div className="h-10 w-80 rounded bg-line" />
        <div className="mt-8 space-y-3">
          <div className="h-4 w-3/4 rounded bg-line" />
          <div className="h-4 w-2/3 rounded bg-line" />
        </div>
      </div>
    </div>
  );
}
