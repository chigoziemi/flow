"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ChevronDown, CircleUserRound, Copy, FolderInput, MoreHorizontal, Plus, Search, Table2, Trash2, UserPlus, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteBoard } from "@/app/(app)/actions";
import { colorVar } from "@/lib/colors";
import type { BoardData } from "@/lib/data";
import { positionBetween } from "@/lib/position";
import type { Item, Member, Role } from "@/lib/types";
import { MembersDialog } from "../members-dialog";
import { Avatar } from "../ui/avatar";
import { EditableText } from "../ui/editable-text";
import { MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";
import { DragPreview, GroupSection } from "./group-section";
import { ItemPanel } from "./item-panel";
import { useBoard } from "./use-board";

export function BoardView({ initial }: { initial: BoardData }) {
  const api = useBoard(initial);
  const { board, groups, columns, items, itemsByGroup } = api;
  const members = initial.members;
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newGroupId, setNewGroupId] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${board.name} · Flow`;
  }, [board.name]);

  // The open item lives in the URL (?item=...), so notifications can link straight to it.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openItemId = searchParams.get("item");
  const openItem = openItemId ? items.find((i) => i.id === openItemId) : undefined;
  const openItemPanel = useCallback(
    (id: string | null) => router.replace(id ? `${pathname}?item=${id}` : pathname, { scroll: false }),
    [router, pathname],
  );
  const closeItemPanel = useCallback(() => openItemPanel(null), [openItemPanel]);

  // ---------- Filtering ----------
  const filtering = query.trim() !== "" || person !== null;
  const visibleByGroup = useMemo(() => {
    if (!filtering) return itemsByGroup;
    const q = query.trim().toLowerCase();
    const personCols = columns.filter((c) => c.type === "person").map((c) => c.id);
    const textCols = columns.filter((c) => c.type === "text").map((c) => c.id);
    const match = (it: Item) => {
      if (person && !personCols.some((id) => Array.isArray(it.data[id]) && (it.data[id] as string[]).includes(person)))
        return false;
      if (!q) return true;
      if (it.name.toLowerCase().includes(q)) return true;
      return textCols.some((id) => String(it.data[id] ?? "").toLowerCase().includes(q));
    };
    const map = new Map<string, Item[]>();
    for (const [gid, list] of itemsByGroup) map.set(gid, list.filter(match));
    return map;
  }, [filtering, itemsByGroup, query, person, columns]);

  const visibleGroups = filtering ? groups.filter((g) => (visibleByGroup.get(g.id)?.length ?? 0) > 0) : groups;
  const matchCount = filtering ? [...visibleByGroup.values()].reduce((n, l) => n + l.length, 0) : items.length;

  // ---------- Selection ----------
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleMany = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });
  // Drop ids of items that no longer exist (deleted elsewhere in the UI).
  const liveSelected = useMemo(() => new Set([...selected].filter((id) => items.some((i) => i.id === id))), [selected, items]);

  // ---------- Drag and drop ----------
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const origin = useRef<{ group_id: string; position: number } | null>(null);
  const activeItem = activeId ? items.find((i) => i.id === activeId) : undefined;

  function targetGroupOf(e: DragOverEvent | DragEndEvent) {
    const data = e.over?.data.current as { type?: string; groupId?: string } | undefined;
    return data?.groupId;
  }

  function onDragStart(e: DragStartEvent) {
    const it = items.find((i) => i.id === e.active.id);
    if (!it) return;
    setActiveId(it.id);
    origin.current = { group_id: it.group_id, position: it.position };
  }

  // Crossing into another group: move the item there right away so the list makes room.
  function onDragOver(e: DragOverEvent) {
    const it = items.find((i) => i.id === e.active.id);
    const target = targetGroupOf(e);
    if (!it || !target || target === it.group_id) return;
    const list = (itemsByGroup.get(target) ?? []).filter((x) => x.id !== it.id);
    const overIsItem = (e.over?.data.current as { type?: string })?.type === "item";
    const idx = overIsItem ? list.findIndex((x) => x.id === e.over!.id) : -1;
    const position =
      idx >= 0 ? positionBetween(list[idx - 1]?.position, list[idx].position) : positionBetween(list.at(-1)?.position, undefined);
    api.placeItemLocally(it.id, target, position);
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const it = items.find((i) => i.id === e.active.id);
    const from = origin.current;
    origin.current = null;
    if (!it || !from) return;

    let final = { group_id: it.group_id, position: it.position };
    const overIsItem = (e.over?.data.current as { type?: string })?.type === "item";
    if (e.over && overIsItem && e.over.id !== it.id) {
      const list = itemsByGroup.get(it.group_id) ?? [];
      const oldIndex = list.findIndex((x) => x.id === it.id);
      const newIndex = list.findIndex((x) => x.id === e.over!.id);
      if (oldIndex >= 0 && newIndex >= 0) {
        const moved = arrayMove(list, oldIndex, newIndex);
        final = {
          group_id: it.group_id,
          position: positionBetween(moved[newIndex - 1]?.position, moved[newIndex + 1]?.position),
        };
      }
    }
    api.persistItemPosition(it.id, from, final);
  }

  function onDragCancel() {
    if (activeId && origin.current) api.placeItemLocally(activeId, origin.current.group_id, origin.current.position);
    setActiveId(null);
    origin.current = null;
  }

  // ---------- Actions ----------
  function newItem() {
    const first = groups[0];
    if (!first) return;
    if (first.collapsed) api.updateGroup(first.id, { collapsed: false });
    api.addItem(first.id, `New ${board.item_label.toLowerCase()}`, "top");
  }

  function newGroup(atTop: boolean) {
    setNewGroupId(api.addGroup(atTop));
  }

  function deleteSelected() {
    const ids = [...liveSelected];
    const removed = items.filter((i) => liveSelected.has(i.id));
    void api.deleteItems(ids).then((ok) => {
      if (ok)
        toast(`Deleted ${ids.length} ${ids.length === 1 ? "item" : "items"}`, {
          label: "Undo",
          run: () => void api.restoreItems(removed),
        });
    });
    setSelected(new Set());
  }

  return (
    <div className="flex h-full flex-col">
      <BoardHeader
        name={board.name}
        description={board.description}
        workspaceName={initial.workspace.name}
        boardId={board.id}
        onRename={(name) => api.updateBoard({ name })}
        onDescribe={(description) => api.updateBoard({ description: description || null })}
        workspace={initial.workspace}
        me={initial.me}
        myRole={initial.myRole}
        viewers={api.viewers}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-8 py-2.5">
        <NewItemButton label={board.item_label} onNewItem={newItem} onNewGroup={() => newGroup(true)} />
        <label className="ml-2 flex items-center gap-2 rounded-md border border-transparent px-2 py-1 text-sm hover:border-line focus-within:border-ink">
          <Search size={15} className="text-grey" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-48 bg-transparent outline-none placeholder:text-grey"
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={14} className="text-grey" />
            </button>
          )}
        </label>
        <PersonFilter members={members} value={person} onChange={setPerson} />
        {filtering && (
          <span className="text-sm text-grey">
            {matchCount} {matchCount === 1 ? "result" : "results"}
            {" · "}
            <button
              type="button"
              className="text-link underline-offset-2 hover:underline"
              onClick={() => {
                setQuery("");
                setPerson(null);
              }}
            >
              Clear filters
            </button>
          </span>
        )}
      </div>

      {/* Table */}
      <div className="scroll-quiet min-h-0 flex-1 overflow-auto px-8 pb-28 pt-6">
        <DndContext
          id={`board-${board.id}`} // fixed id: the generated one differs between server and client
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          {visibleGroups.map((g, i) => (
            <GroupSection
              key={g.id}
              api={api}
              group={g}
              items={visibleByGroup.get(g.id) ?? []}
              members={members}
              selected={liveSelected}
              onToggle={toggle}
              onToggleMany={toggleMany}
              dragDisabled={filtering}
              isFirst={i === 0}
              isLast={i === visibleGroups.length - 1}
              newGroupId={newGroupId}
              onOpenItem={openItemPanel}
            />
          ))}
          <DragOverlay dropAnimation={null}>
            {activeItem ? (
              <DragPreview
                item={activeItem}
                color={colorVar(groups.find((g) => g.id === activeItem.group_id)?.color)}
              />
            ) : null}
          </DragOverlay>
        </DndContext>

        {filtering && visibleGroups.length === 0 && (
          <p className="py-16 text-center text-grey">Nothing on this board matches your filters.</p>
        )}

        {!filtering && (
          <button
            type="button"
            onClick={() => newGroup(false)}
            className="sticky left-0 flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-1.5 text-sm hover:bg-wash"
          >
            <Plus size={15} /> Add new group
          </button>
        )}
      </div>

      {liveSelected.size > 0 && (
        <SelectionBar
          count={liveSelected.size}
          groups={groups}
          onClear={() => setSelected(new Set())}
          onDuplicate={() => {
            void api.duplicateItems([...liveSelected]);
            setSelected(new Set());
          }}
          onMove={(gid) => {
            void api.moveItemsToGroup([...liveSelected], gid);
            setSelected(new Set());
          }}
          onDelete={deleteSelected}
        />
      )}

      {openItem && (
        <ItemPanel
          key={openItem.id}
          api={api}
          item={openItem}
          groupColor={groups.find((g) => g.id === openItem.group_id)?.color}
          members={members}
          me={initial.me}
          myRole={initial.myRole}
          onClose={closeItemPanel}
        />
      )}
    </div>
  );
}

// ---------------- Header ----------------

function BoardHeader({
  name,
  description,
  workspaceName,
  boardId,
  onRename,
  onDescribe,
  workspace,
  me,
  myRole,
  viewers,
}: {
  name: string;
  description: string | null;
  workspaceName: string;
  boardId: string;
  onRename: (name: string) => void;
  onDescribe: (d: string) => void;
  workspace: { id: string; name: string };
  me: Member;
  myRole: Role;
  viewers: Member[];
}) {
  const [menu, setMenu] = useState(false);
  const [members, setMembers] = useState(false);
  const [pending, startTransition] = useTransition();
  const anchor = useRef<HTMLButtonElement>(null);
  const toast = useToast();

  return (
    <header className="relative bg-paper px-8 pt-5">
      <div className="absolute right-8 top-5 flex items-center gap-3">
        {viewers.length > 0 && (
          <div className="flex items-center" aria-label={`Also viewing: ${viewers.map((v) => v.full_name || v.email).join(", ")}`}>
            {viewers.slice(0, 4).map((v, i) => (
              <span key={v.id} className={i ? "-ml-2" : ""}>
                <Avatar member={v} size={28} />
              </span>
            ))}
            {viewers.length > 4 && <span className="ml-1.5 text-xs text-grey">+{viewers.length - 4}</span>}
            <span className="ml-2 text-xs text-grey">viewing now</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setMembers(true)}
          className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash"
        >
          <UserPlus size={15} /> {myRole === "member" ? "Members" : "Invite"}
        </button>
      </div>
      {members && <MembersDialog workspace={workspace} myRole={myRole} meId={me.id} onClose={() => setMembers(false)} />}
      <p className="text-sm text-grey">{workspaceName}</p>
      <div className="-ml-1.5 mt-0.5 flex items-center gap-2">
        <EditableText
          value={name}
          onSave={onRename}
          maxLength={120}
          className="font-serif text-[30px] leading-tight"
          inputClassName="font-serif text-[30px] leading-tight w-[28rem]"
        />
        <button
          ref={anchor}
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-label="Board options"
          className="rounded-md p-1 text-grey hover:bg-wash"
        >
          <MoreHorizontal size={18} />
        </button>
        <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} className="w-48 p-1.5">
          <MenuItem
            danger
            icon={<Trash2 size={14} />}
            onClick={() => {
              setMenu(false);
              if (!confirm(`Delete "${name}"? Everything on it will be removed.`)) return;
              startTransition(async () => {
                const res = await deleteBoard(boardId);
                if (res?.error) toast(res.error);
              });
            }}
          >
            {pending ? "Deleting…" : "Delete board"}
          </MenuItem>
        </Popover>
      </div>
      <div className="-ml-1.5 mt-1 max-w-2xl">
        <EditableText
          value={description ?? ""}
          onSave={onDescribe}
          allowEmpty
          maxLength={500}
          placeholder="Add a board description"
          className="text-sm text-grey"
          inputClassName="w-full text-sm"
        />
      </div>

      <nav className="mt-4 flex gap-1 text-sm" aria-label="Board views">
        <span className="flex items-center gap-1.5 border-b-2 border-ink px-2 pb-2 font-medium">
          <Table2 size={15} /> Main table
        </span>
        {["Kanban", "Calendar", "Timeline"].map((v) => (
          <span key={v} title="Coming soon" className="cursor-not-allowed px-2 pb-2 text-soft">
            {v}
          </span>
        ))}
      </nav>
    </header>
  );
}

function NewItemButton({ label, onNewItem, onNewGroup }: { label: string; onNewItem: () => void; onNewGroup: () => void }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex">
      <button
        type="button"
        onClick={onNewItem}
        className="rounded-l-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90"
      >
        New {label.toLowerCase()}
      </button>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="More ways to add"
        className="rounded-r-md border-l border-cream/25 bg-black px-1.5 text-cream hover:opacity-90"
      >
        <ChevronDown size={15} />
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-48 p-1.5">
        <MenuItem
          icon={<Plus size={14} />}
          onClick={() => {
            onNewGroup();
            setOpen(false);
          }}
        >
          New group of {label.toLowerCase()}s
        </MenuItem>
      </Popover>
    </div>
  );
}

function PersonFilter({
  members,
  value,
  onChange,
}: {
  members: BoardData["members"];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const current = members.find((m) => m.id === value);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm ${
          current ? "border-ink bg-wash" : "border-transparent hover:border-line"
        }`}
      >
        {current ? <Avatar member={current} size={20} /> : <CircleUserRound size={16} className="text-grey" />}
        Person
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-60 p-1.5">
        <p className="px-2.5 pb-1 pt-1.5 text-xs text-grey">Show items assigned to</p>
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              onChange(m.id === value ? null : m.id);
              setOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-wash ${
              m.id === value ? "bg-wash font-medium" : ""
            }`}
          >
            <Avatar member={m} size={22} />
            <span className="truncate">{m.full_name || m.email}</span>
          </button>
        ))}
      </Popover>
    </>
  );
}

// ---------------- Selection bar ----------------

function SelectionBar({
  count,
  groups,
  onClear,
  onDuplicate,
  onMove,
  onDelete,
}: {
  count: number;
  groups: BoardData["groups"];
  onClear: () => void;
  onDuplicate: () => void;
  onMove: (groupId: string) => void;
  onDelete: () => void;
}) {
  const [moveOpen, setMoveOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);

  return (
    <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-stretch overflow-hidden rounded-lg border border-line bg-paper shadow-[0_12px_40px_rgba(0,0,0,0.18)]">
      <div className="flex items-center gap-3 bg-black px-4 text-cream">
        <span className="font-serif text-2xl">{count}</span>
      </div>
      <div className="flex items-center gap-1 px-3 py-2">
        <span className="mr-3 text-sm font-medium">{count === 1 ? "Item selected" : "Items selected"}</span>
        <BarButton icon={<Copy size={17} />} label="Duplicate" onClick={onDuplicate} />
        <BarButton ref={anchor} icon={<FolderInput size={17} />} label="Move to" onClick={() => setMoveOpen((o) => !o)} />
        <BarButton icon={<Trash2 size={17} />} label="Delete" onClick={onDelete} danger />
      </div>
      <button type="button" onClick={onClear} aria-label="Clear selection" className="border-l border-line px-3 hover:bg-wash">
        <X size={17} />
      </button>
      <Popover anchorRef={anchor} open={moveOpen} onClose={() => setMoveOpen(false)} align="center" className="w-56 p-1.5">
        <p className="px-2.5 pb-1 pt-1.5 text-xs text-grey">Move to group</p>
        {groups.map((g) => (
          <MenuItem
            key={g.id}
            icon={<span className="block h-3 w-3 rounded-sm" style={{ background: colorVar(g.color) }} />}
            onClick={() => {
              onMove(g.id);
              setMoveOpen(false);
            }}
          >
            {g.title}
          </MenuItem>
        ))}
      </Popover>
    </div>
  );
}

function BarButton({
  icon,
  label,
  onClick,
  danger,
  ref,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`flex w-[72px] flex-col items-center gap-0.5 rounded-md py-1 text-xs hover:bg-wash ${danger ? "text-oxblood" : ""}`}
    >
      {icon}
      {label}
    </button>
  );
}
