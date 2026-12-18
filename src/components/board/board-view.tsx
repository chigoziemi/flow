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
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChartGantt,
  UsersRound,
  ChevronDown,
  CircleUserRound,
  FileInput,
  Copy,
  CopyPlus,
  Download,
  FolderInput,
  Lock,
  LockOpen,
  MoreHorizontal,
  Plug,
  Plus,
  Search,
  SquareKanban,
  Table2,
  Trash2,
  Upload,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteBoard, duplicateBoard, setBoardArchived, setBoardPrivate } from "@/app/(app)/actions";
import { colorVar } from "@/lib/colors";
import type { BoardData } from "@/lib/data";
import { positionBetween } from "@/lib/position";
import type { Item, Member, Role, ViewKind } from "@/lib/types";
import { MembersDialog } from "../members-dialog";
import { ignoreShortcut } from "../shortcuts";
import { Avatar } from "../ui/avatar";
import { EditableText } from "../ui/editable-text";
import { MenuDivider, MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";
import { CalendarView } from "./calendar-view";
import { FilterButton, SortButton } from "./filter-controls";
import { fieldsFor, isActive, makeComparator, matches, type FilterRule, type SortRule } from "./filters";
import { DragPreview, GroupSection } from "./group-section";
import { KanbanView } from "./kanban-view";
import { TimelineView } from "./timeline-view";
import { WorkloadView } from "./workload-view";
import { FormView } from "./form-view";
import { AutomationsDialog } from "./automations-dialog";
import { IntegrationsDialog } from "./integrations-dialog";
import { ItemPanel } from "./item-panel";
import { exportCsv } from "./export-csv";
import { ImportDialog } from "./import-dialog";
import { useBoard } from "./use-board";
import { asPeople } from "@/lib/values";
import { useConfirm } from "../ui/confirm";
import { ReadOnlyContext } from "../ui/read-only";
import { makeComputed } from "@/lib/computed";
import { ComputedContext } from "./computed-context";
import { useLinked } from "./use-linked";

const VIEWS: { id: ViewKind; label: string; icon: typeof Table2 }[] = [
  { id: "table", label: "Main table", icon: Table2 },
  { id: "kanban", label: "Kanban", icon: SquareKanban },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "timeline", label: "Timeline", icon: ChartGantt },
  { id: "workload", label: "Workload", icon: UsersRound },
  { id: "form", label: "Form", icon: FileInput },
];

export function BoardView({ initial }: { initial: BoardData }) {
  const api = useBoard(initial);
  const { board, groups, columns, items, itemsByGroup } = api;
  const members = initial.members;
  const toast = useToast();

  // Formula, connect and mirror columns: values worked out from this board and the boards it links to.
  const linked = useLinked(columns.flatMap((c) => (c.type === "connect" && c.settings.board_id ? [c.settings.board_id] : [])));
  const computedData = useMemo(() => {
    const computed = makeComputed(columns, items, linked, members);
    return { computed, linked, items: new Map([...linked.items, ...items].map((i) => [i.id, i])) };
  }, [columns, items, linked, members]);
  const { computed } = computedData;

  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<string | null>(null);
  const [rules, setRules] = useState<FilterRule[]>([]);
  const [sorts, setSorts] = useState<SortRule[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newGroupId, setNewGroupId] = useState<string | null>(null);
  const [automating, setAutomating] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    document.title = `${board.name} · Flow`;
  }, [board.name]);

  // The view (?view=) and the open item (?item=) live in the URL, so they can be linked to.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const view = (VIEWS.some((v) => v.id === searchParams.get("view")) ? searchParams.get("view") : "table") as ViewKind;
  const openItemId = searchParams.get("item");
  const openItem = openItemId ? items.find((i) => i.id === openItemId) : undefined;
  const setParam = useCallback(
    (key: "view" | "item", value: string | null) => {
      const params = new URLSearchParams(window.location.search);
      if (value) params.set(key, value);
      else params.delete(key);
      const qs = params.toString();
      // Native history keeps useSearchParams in sync without a server round trip.
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname],
  );
  const openItemPanel = useCallback((id: string | null) => setParam("item", id), [setParam]);
  const closeItemPanel = useCallback(() => openItemPanel(null), [openItemPanel]);
  const setView = useCallback((v: ViewKind) => setParam("view", v === "table" ? null : v), [setParam]);

  // ---------- Search, filters and sort ----------
  const fields = useMemo(() => fieldsFor(columns, board.item_label), [columns, board.item_label]);
  const activeRules = useMemo(() => rules.filter((r) => isActive(r, fields)), [rules, fields]);
  const filtering = query.trim() !== "" || person !== null || activeRules.length > 0;
  const comparator = useMemo(
    () => makeComparator(sorts, fields, members, groups, computed),
    [sorts, fields, members, groups, computed],
  );
  const visibleByGroup = useMemo(() => {
    if (!filtering && !comparator) return itemsByGroup;
    const q = query.trim().toLowerCase();
    const personCols = columns.filter((c) => c.type === "person").map((c) => c.id);
    const textCols = columns.filter((c) => c.type === "text" || c.type === "email" || c.type === "link").map((c) => c.id);
    const match = (it: Item) => {
      if (person && !personCols.some((id) => asPeople(it.data[id]).includes(person)))
        return false;
      if (!activeRules.every((r) => matches(it, r, fields.find((f) => f.id === r.field), computed))) return false;
      if (!q) return true;
      if (it.name.toLowerCase().includes(q)) return true;
      return textCols.some((id) => String(it.data[id] ?? "").toLowerCase().includes(q));
    };
    const map = new Map<string, Item[]>();
    for (const [gid, list] of itemsByGroup) {
      const kept = filtering ? list.filter(match) : [...list];
      map.set(gid, comparator ? kept.sort(comparator) : kept);
    }
    return map;
  }, [filtering, comparator, itemsByGroup, query, person, activeRules, fields, columns, computed]);

  const visibleGroups = filtering ? groups.filter((g) => (visibleByGroup.get(g.id)?.length ?? 0) > 0) : groups;
  const visibleItems = useMemo(() => groups.flatMap((g) => visibleByGroup.get(g.id) ?? []), [groups, visibleByGroup]);
  const matchCount = filtering ? visibleItems.length : items.length;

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

  // Board shortcuts: N adds an item, / searches the board.
  const searchRef = useRef<HTMLInputElement>(null);
  const canAdd = !api.readOnly && view !== "form";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreShortcut(e) || e.shiftKey) return;
      if (e.key === "/" && view !== "form") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key.toLowerCase() === "n" && canAdd) {
        e.preventDefault();
        newItem();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  function newGroup(atTop: boolean) {
    setNewGroupId(api.addGroup(atTop));
  }

  function deleteSelected() {
    const ids = [...liveSelected];
    const removed = api.withSubitems(ids);
    const gone = new Set(removed.map((i) => i.id));
    const links = api.dependencies.filter((d) => gone.has(d.item_id) || gone.has(d.depends_on));
    void api.deleteItems(ids).then((trashId) => {
      if (trashId)
        toast(`Moved ${ids.length} ${ids.length === 1 ? "item" : "items"} to the trash`, {
          label: "Undo",
          run: () => void api.restoreItems(trashId, removed, links),
        });
    });
    setSelected(new Set());
  }

  return (
    <ComputedContext.Provider value={computedData}>
    <ReadOnlyContext.Provider value={api.readOnly}>
    <div className="flex h-full flex-col">
      {board.archived_at && <ArchivedBanner boardId={board.id} canManage={initial.canManage} />}
      <BoardHeader
        name={board.name}
        description={board.description}
        workspaceName={initial.workspace?.name ?? "Shared with you"}
        boardId={board.id}
        onRename={(name) => api.updateBoard({ name })}
        onDescribe={(description) => api.updateBoard({ description: description || null })}
        view={view}
        onView={setView}
        workspace={initial.workspace}
        me={initial.me}
        myRole={initial.myRole}
        readOnly={api.readOnly}
        canManage={initial.canManage}
        isPrivate={board.private}
        archived={Boolean(board.archived_at)}
        viewers={api.viewers}
        onAutomate={() => setAutomating(true)}
        onImport={() => setImporting(true)}
        onExport={() =>
          exportCsv({ name: board.name, itemLabel: board.item_label, columns, groups, itemsByGroup, members, computed })
        }
      />
      {automating && <AutomationsDialog api={api} members={members} onClose={() => setAutomating(false)} />}
      {importing && <ImportDialog api={api} members={members} onClose={() => setImporting(false)} />}

      {/* Toolbar */}
      {view !== "form" && (
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-paper px-4 py-2 sm:gap-2 md:px-8 md:py-2.5">
        {!api.readOnly && <NewItemButton label={board.item_label} onNewItem={newItem} onNewGroup={() => newGroup(true)} />}
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-line px-2 py-1.5 text-sm focus-within:border-ink max-[359px]:order-last max-[359px]:basis-full sm:ml-2 sm:flex-none sm:border-transparent sm:py-1 sm:hover:border-line">
          <Search size={15} className="text-grey" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search this board"
            aria-keyshortcuts="/"
            className="w-full min-w-0 bg-transparent outline-none placeholder:text-grey sm:w-48"
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={14} className="text-grey" />
            </button>
          )}
        </label>
        <PersonFilter members={members} value={person} onChange={setPerson} />
        <FilterButton fields={fields} rules={rules} onChange={setRules} members={members} groups={groups} />
        <SortButton fields={fields} sorts={sorts} onChange={setSorts} />
        {filtering && (
          <span className="basis-full text-sm text-grey sm:basis-auto">
            {matchCount} {matchCount === 1 ? "result" : "results"}
            {" · "}
            <button
              type="button"
              className="text-link underline-offset-2 hover:underline"
              onClick={() => {
                setQuery("");
                setPerson(null);
                setRules([]);
              }}
            >
              Clear filters
            </button>
          </span>
        )}
      </div>
      )}

      {/* Views */}
      {view === "form" && (
        <div className="min-h-0 flex-1">
          <FormView api={api} />
        </div>
      )}
      {view === "kanban" && (
        <div className="min-h-0 flex-1">
          <KanbanView api={api} items={visibleItems} members={members} onOpenItem={openItemPanel} />
        </div>
      )}
      {view === "calendar" && (
        <div className="min-h-0 flex-1 overflow-auto">
          <CalendarView api={api} items={visibleItems} members={members} onOpenItem={openItemPanel} />
        </div>
      )}
      {view === "timeline" && (
        <div className="min-h-0 flex-1">
          <TimelineView api={api} items={visibleItems} members={members} onOpenItem={openItemPanel} />
        </div>
      )}
      {view === "workload" && (
        <div className="min-h-0 flex-1">
          <WorkloadView api={api} items={visibleItems} members={members} onOpenItem={openItemPanel} />
        </div>
      )}
      {view === "table" && (
        <div className="scroll-quiet min-h-0 flex-1 overflow-auto px-4 pb-28 pt-4 [--lead:clamp(170px,46vw,240px)] md:px-8 md:pt-6 md:[--lead:280px] xl:[--lead:380px]">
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
                dragDisabled={filtering || comparator !== null || api.readOnly}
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

          {!filtering && !api.readOnly && (
            <button
              type="button"
              onClick={() => newGroup(false)}
              className="sticky left-0 flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-1.5 text-sm hover:bg-wash"
            >
              <Plus size={15} /> Add new group
            </button>
          )}
        </div>
      )}

      {view === "table" && liveSelected.size > 0 && !api.readOnly && (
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
          onOpenItem={openItemPanel}
        />
      )}
    </div>
    </ReadOnlyContext.Provider>
    </ComputedContext.Provider>
  );
}

function ArchivedBanner({ boardId, canManage }: { boardId: string; canManage: boolean }) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-line bg-ochre-tint px-4 py-2.5 text-sm md:px-8">
      <Archive size={16} className="shrink-0" />
      <span className="flex-1">This board is archived. It can be read but not changed.</span>
      {canManage && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await setBoardArchived(boardId, false);
              if (res.error) toast(res.error);
              else {
                toast("Board restored");
                router.refresh();
              }
            })
          }
          className="flex items-center gap-1.5 rounded-md border border-ink px-3 py-1 font-medium hover:bg-paper disabled:opacity-50"
        >
          <ArchiveRestore size={14} /> Restore board
        </button>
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
  view,
  onView,
  workspace,
  me,
  myRole,
  readOnly,
  canManage,
  isPrivate,
  archived,
  viewers,
  onAutomate,
  onImport,
  onExport,
}: {
  name: string;
  description: string | null;
  workspaceName: string;
  boardId: string;
  onRename: (name: string) => void;
  onDescribe: (d: string) => void;
  view: ViewKind;
  onView: (v: ViewKind) => void;
  workspace: { id: string; name: string } | null;
  me: Member;
  myRole: Role;
  readOnly: boolean;
  canManage: boolean;
  isPrivate: boolean;
  archived: boolean;
  viewers: Member[];
  onAutomate: () => void;
  onImport: () => void;
  onExport: () => void;
}) {
  const ask = useConfirm();
  const [duplicating, setDuplicating] = useState(false);
  const [integrations, setIntegrations] = useState(false);
  const [menu, setMenu] = useState(false);
  const [members, setMembers] = useState(false);
  const [pending, startTransition] = useTransition();
  const anchor = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const router = useRouter();
  const canInvite = myRole === "owner" || myRole === "admin" || (isPrivate && canManage);
  // Copying needs a seat in the workspace that can create boards.
  const canDuplicate = myRole === "owner" || myRole === "admin" || myRole === "member";

  function run(action: () => Promise<{ error?: string } | undefined>, done: string) {
    setMenu(false);
    startTransition(async () => {
      const res = await action();
      if (res?.error) toast(res.error);
      else {
        toast(done);
        router.refresh();
      }
    });
  }

  return (
    <header className="relative bg-paper px-4 pt-3 md:px-8 md:pt-5">
      <div className="absolute right-4 top-2.5 flex items-center justify-end gap-2 sm:gap-3 md:right-8 md:top-5">
        {viewers.length > 0 && (
          <div className="flex items-center" aria-label={`Also viewing: ${viewers.map((v) => v.full_name || v.email).join(", ")}`}>
            {viewers.slice(0, 4).map((v, i) => (
              <span key={v.id} className={i ? "-ml-2" : ""}>
                <Avatar member={v} size={28} />
              </span>
            ))}
            {viewers.length > 4 && <span className="ml-1.5 text-xs text-grey">+{viewers.length - 4}</span>}
            <span className="ml-2 hidden text-xs text-grey lg:inline">viewing now</span>
          </div>
        )}
        {!readOnly && (
          <button
            type="button"
            onClick={onAutomate}
            aria-label="Automate"
            className="tap flex items-center justify-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-sm hover:bg-wash sm:px-3"
          >
            <Zap size={15} /> <span className="hidden sm:inline">Automate</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setMembers(true)}
          aria-label={canInvite ? "Invite" : "People"}
          className="tap flex items-center justify-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-sm hover:bg-wash sm:px-3"
        >
          <UserPlus size={15} /> <span className="hidden sm:inline">{canInvite ? "Invite" : "People"}</span>
        </button>
      </div>
      {members && (
        <MembersDialog
          workspace={workspace}
          board={{ id: boardId, name, private: isPrivate, canManage }}
          myRole={myRole}
          meId={me.id}
          onClose={() => setMembers(false)}
        />
      )}
      {integrations && <IntegrationsDialog boardId={boardId} boardName={name} workspaceId={workspace?.id ?? null} onClose={() => setIntegrations(false)} />}
      {duplicating && <DuplicateBoardDialog boardId={boardId} name={name} onClose={() => setDuplicating(false)} />}
      <p className="truncate pr-36 text-sm text-grey md:pr-64">{workspaceName}</p>
      <div className="-ml-1.5 mt-0.5 flex min-w-0 items-center gap-2 pr-20 sm:pr-0">
        {isPrivate && (
          <span title="Private board: only the people on it can see it" className="pl-1.5 text-grey">
            <Lock size={18} aria-label="Private board" />
          </span>
        )}
        <EditableText
          value={name}
          onSave={onRename}
          maxLength={120}
          className="font-serif text-[24px] leading-tight md:text-[30px]"
          inputClassName="font-serif text-[24px] md:text-[30px] leading-tight w-full max-w-[28rem]"
        />
        <button
          ref={anchor}
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-label="Board options"
          className="tap flex items-center justify-center rounded-md p-1 text-grey hover:bg-wash"
        >
          <MoreHorizontal size={18} />
        </button>
        <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} className="w-52 p-1.5">
          {canDuplicate && (
            <MenuItem
              icon={<CopyPlus size={14} />}
              onClick={() => {
                setMenu(false);
                setDuplicating(true);
              }}
            >
              Duplicate board
            </MenuItem>
          )}
          {!readOnly && (
            <MenuItem
              icon={<Upload size={14} />}
              onClick={() => {
                setMenu(false);
                onImport();
              }}
            >
              Import from CSV or Excel
            </MenuItem>
          )}
          <MenuItem
            icon={<Download size={14} />}
            onClick={() => {
              setMenu(false);
              onExport();
            }}
          >
            Export to CSV
          </MenuItem>
          {canManage && (
            <MenuItem
              icon={<Plug size={14} />}
              onClick={() => {
                setMenu(false);
                setIntegrations(true);
              }}
            >
              Integrations
            </MenuItem>
          )}
          {canManage && <MenuDivider />}
          {canManage && (
            <MenuItem
              icon={isPrivate ? <LockOpen size={14} /> : <Lock size={14} />}
              onClick={async () => {
                setMenu(false);
                if (
                  !isPrivate &&
                  !(await ask({
                    title: `Make "${name}" private?`,
                    message:
                      "Only owners, admins, you and people you add from Invite will see it. Everyone else in the workspace loses access.",
                    confirmLabel: "Make private",
                  }))
                )
                  return;
                run(() => setBoardPrivate(boardId, !isPrivate), isPrivate ? "Everyone in the workspace can see this board" : "Board is now private");
              }}
            >
              {isPrivate ? "Make visible to workspace" : "Make private"}
            </MenuItem>
          )}
          {canManage && (
            <MenuItem
              icon={archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              onClick={() => run(() => setBoardArchived(boardId, !archived), archived ? "Board restored" : "Board archived")}
            >
              {archived ? "Restore from archive" : "Archive board"}
            </MenuItem>
          )}
          {canManage && (
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              onClick={async () => {
                setMenu(false);
                if (
                  !(await ask({
                    title: `Move "${name}" to the trash?`,
                    message: "You can restore it from Trash for 30 days. After that it's deleted for good, with its files.",
                    confirmLabel: "Move to trash",
                  }))
                )
                  return;
                startTransition(async () => {
                  const res = await deleteBoard(boardId);
                  if (res?.error) toast(res.error);
                });
              }}
            >
              {pending ? "Working…" : "Move to trash"}
            </MenuItem>
          )}
        </Popover>
      </div>
      <div className={`-ml-1.5 mt-1 max-w-2xl ${description ? "" : "hidden md:block"}`}>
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

      <nav className="scroll-quiet -mx-4 mt-3 flex gap-1 md:mt-4 overflow-x-auto px-4 text-sm md:mx-0 md:px-0" aria-label="Board views">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onView(v.id)}
            aria-current={view === v.id ? "page" : undefined}
            className={`tap flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-2 ${
              view === v.id ? "border-ink font-medium" : "border-transparent text-grey hover:text-ink"
            }`}
          >
            <v.icon size={15} /> {v.label}
          </button>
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
        aria-label="Filter by person"
        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm sm:py-1 ${
          current ? "border-ink bg-wash" : "border-transparent hover:border-line"
        }`}
      >
        {current ? <Avatar member={current} size={20} /> : <CircleUserRound size={16} className="text-grey" />}
        <span className="hidden sm:inline">Person</span>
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
    <div className="fixed bottom-float left-1/2 z-40 flex -translate-x-1/2 items-stretch overflow-hidden rounded-lg border border-line bg-paper shadow-[0_12px_40px_rgba(0,0,0,0.18)]">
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

function DuplicateBoardDialog({ boardId, name, onClose }: { boardId: string; name: string; onClose: () => void }) {
  const [withItems, setWithItems] = useState(true);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await duplicateBoard(boardId, withItems);
            if (res?.error) toast(res.error);
          });
        }}
        className="w-full max-w-md rounded-xl border border-line bg-paper p-6 shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <h2 id="duplicate-title" className="font-serif text-xl">
          Duplicate &ldquo;{name}&rdquo;
        </h2>
        <p className="mt-1 text-sm text-grey">The copy keeps the columns, groups, views and automations.</p>
        <fieldset className="mt-5 space-y-2">
          <legend className="sr-only">What to copy</legend>
          {[
            { value: true, title: "Structure and items", hint: "Every item and its values. Attached files aren't copied." },
            { value: false, title: "Structure only", hint: "An empty board with the same set-up." },
          ].map((o) => (
            <label
              key={o.title}
              className={`flex cursor-pointer gap-3 rounded-lg border px-4 py-3 ${withItems === o.value ? "border-ink bg-cream" : "border-line"}`}
            >
              <input
                type="radio"
                name="copy"
                checked={withItems === o.value}
                onChange={() => setWithItems(o.value)}
                className="mt-1 accent-black"
                autoFocus={o.value}
              />
              <span>
                <span className="block text-sm font-medium">{o.title}</span>
                <span className="block text-sm text-grey">{o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-line px-4 py-1.5 text-sm hover:bg-wash">
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-black px-4 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Duplicating…" : "Duplicate"}
          </button>
        </div>
      </form>
    </div>
  );
}
