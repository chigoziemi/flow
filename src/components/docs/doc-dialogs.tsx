"use client";

import { LayoutGrid, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { positionBetween } from "@/lib/position";
import { createClient } from "@/lib/supabase/client";
import { refreshBoardSnapshot } from "@/lib/docs/embeds";

function Shell({
  title,
  onClose,
  children,
  busy,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  busy?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);
  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/30 px-4 pt-3 sm:pt-[12vh] overflow-y-auto"
      onMouseDown={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-paper text-ink shadow-[0_24px_60px_rgba(0,0,0,0.3)]"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-serif text-xl">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-md p-1 text-grey hover:bg-wash">
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export type PickedItem = { itemId: string; boardId: string; name: string };

/** Search the workspace's boards for an item to link in the doc. */
export function ItemPickerDialog({
  boards,
  onPick,
  onClose,
}: {
  boards: { id: string; name: string }[];
  onPick: (item: PickedItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; board_id: string }[] | null>(null);
  const [active, setActive] = useState(0);
  const latest = useRef("");
  const boardName = new Map(boards.map((b) => [b.id, b.name]));

  useEffect(() => {
    latest.current = q;
    const ids = boards.map((b) => b.id);
    if (!ids.length) return;
    const t = setTimeout(async () => {
      let query = createClient().from("items").select("id, name, board_id").in("board_id", ids).order("updated_at", { ascending: false }).limit(20);
      if (q.trim()) query = query.ilike("name", `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const { data } = await query;
      if (latest.current === q) {
        setResults(data ?? []);
        setActive(0);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [q, boards]);

  const list = results ?? [];
  return (
    <Shell title="Link an item" onClose={onClose}>
      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search size={16} className="text-grey" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, list.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && list[active]) {
              e.preventDefault();
              const r = list[active];
              onPick({ itemId: r.id, boardId: r.board_id, name: r.name });
            }
          }}
          placeholder="Search items"
          aria-label="Search items"
          className="h-11 w-full bg-transparent outline-none placeholder:text-soft"
        />
      </div>
      <ul className="scroll-quiet max-h-[50dvh] overflow-y-auto p-2" role="listbox" aria-label="Items">
        {boards.length === 0 && <li className="px-3 py-6 text-center text-sm text-grey">This workspace has no boards yet.</li>}
        {results && list.length === 0 && boards.length > 0 && (
          <li className="px-3 py-6 text-center text-sm text-grey">No items match.</li>
        )}
        {list.map((r, i) => (
          <li
            key={r.id}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => setActive(i)}
            onClick={() => onPick({ itemId: r.id, boardId: r.board_id, name: r.name })}
            className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${i === active ? "bg-wash" : ""}`}
          >
            <LayoutGrid size={14} className="shrink-0 text-grey" />
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="max-w-[40%] truncate text-xs text-grey">{boardName.get(r.board_id)}</span>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

/** Turns lines of a doc into items on a board; returns the new items in line order. */
export function CreateItemsDialog({
  lines,
  boards,
  onCreated,
  onClose,
}: {
  lines: string[];
  boards: { id: string; name: string }[];
  onCreated: (boardId: string, boardName: string, items: PickedItem[]) => void;
  onClose: () => void;
}) {
  const [boardId, setBoardId] = useState(boards[0]?.id ?? "");
  const [groups, setGroups] = useState<{ id: string; title: string }[] | null>(null);
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!boardId) return;
    let alive = true;
    void createClient()
      .from("groups")
      .select("id, title")
      .eq("board_id", boardId)
      .order("position")
      .then(({ data }) => {
        if (!alive) return;
        setGroups(data ?? []);
        setGroupId(data?.[0]?.id ?? "");
      });
    return () => {
      alive = false;
    };
  }, [boardId]);

  async function create() {
    if (!boardId || !groupId) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data: last } = await supabase
      .from("items")
      .select("position")
      .eq("group_id", groupId)
      .is("parent_id", null)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    let pos = last?.position;
    const rows = lines.map((name) => {
      pos = positionBetween(pos, undefined);
      return { id: crypto.randomUUID(), board_id: boardId, group_id: groupId, name: name.slice(0, 255), position: pos, data: {} };
    });
    const { error: err } = await supabase.from("items").insert(rows);
    setBusy(false);
    if (err) {
      setError(err.message.includes("row-level security") ? "You can't add items to this board." : err.message);
      return;
    }
    refreshBoardSnapshot(boardId);
    onCreated(
      boardId,
      boards.find((b) => b.id === boardId)?.name ?? "the board",
      rows.map((r) => ({ itemId: r.id, boardId, name: r.name })),
    );
  }

  return (
    <Shell title={lines.length === 1 ? "Create an item" : `Create ${lines.length} items`} onClose={onClose} busy={busy}>
      <div className="space-y-4 px-5 py-4">
        <ul className="scroll-quiet max-h-40 space-y-1 overflow-y-auto rounded-md bg-wash/60 px-3 py-2 text-sm">
          {lines.map((l, i) => (
            <li key={i} className="truncate">
              {l}
            </li>
          ))}
        </ul>
        {boards.length === 0 ? (
          <p className="text-sm text-grey">This workspace has no boards yet. Make one first.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-grey">Board</span>
              <select
                value={boardId}
                onChange={(e) => {
                  setGroups(null);
                  setBoardId(e.target.value);
                }}
                className="w-full rounded-md border border-line bg-paper px-2 py-1.5"
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-grey">Group</span>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                disabled={!groups}
                className="w-full rounded-md border border-line bg-paper px-2 py-1.5"
              >
                {(groups ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <p className="text-xs text-grey">Each line becomes an item, and the line turns into a live link to it.</p>
        {error && (
          <p className="text-sm text-oxblood" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">
        <button type="button" onClick={onClose} disabled={busy} className="rounded-md px-3 py-1.5 text-sm hover:bg-wash">
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy || !groupId}
          className="rounded-md bg-black px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Creating…" : lines.length === 1 ? "Create item" : `Create ${lines.length} items`}
        </button>
      </footer>
    </Shell>
  );
}
