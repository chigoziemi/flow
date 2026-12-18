"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  ListTree,
  MessageCircle,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { colorVar, LABEL_COLORS, onColor } from "@/lib/colors";
import { COLUMN_TYPES, type Column, type ColumnType, type Group, type Item, type Member } from "@/lib/types";
import { EditableText } from "../ui/editable-text";
import { MenuDivider, MenuItem, Popover } from "../ui/popover";
import { asTimeline, Cell, formatDate, formatNumber } from "./cells";
import type { BoardApi } from "./use-board";
import { asFiles, asPeople } from "@/lib/values";
import { useConfirm } from "../ui/confirm";
import { ColumnSettingsDialog, CONFIGURABLE } from "./column-settings";
import { useComputed } from "./computed-context";
import { formatDuration, formatFormula, timeSeconds } from "@/lib/computed";

export const LEAD_WIDTH = 380;
export const ADD_COL_WIDTH = 44;

export function gridTemplate(columns: Column[]) {
  // --lead is set on the table's scroller: narrower on phones so other columns show
  return `var(--lead, ${LEAD_WIDTH}px) ${columns.map((c) => `${c.width}px`).join(" ")} ${ADD_COL_WIDTH}px`;
}

type Props = {
  api: BoardApi;
  group: Group;
  items: Item[];
  members: Member[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleMany: (ids: string[], on: boolean) => void;
  dragDisabled: boolean;
  isFirst: boolean;
  isLast: boolean;
  newGroupId: string | null;
  onOpenItem: (id: string) => void;
};

export function GroupSection(props: Props) {
  const { api, group, items, isFirst, isLast, newGroupId } = props;
  const template = gridTemplate(api.columns);
  const color = colorVar(group.color);
  // Items whose subitems are showing.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="mb-9">
      <GroupHeader
        api={api}
        group={group}
        count={items.length}
        isFirst={isFirst}
        isLast={isLast}
        autoEdit={newGroupId === group.id}
      />

      {group.collapsed ? (
        <CollapsedBar {...props} template={template} color={color} />
      ) : (
        <div role="table" aria-label={group.title}>
          <HeaderRow {...props} template={template} color={color} />
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            {items.map((item) => {
              const subitems = api.subitemsByParent.get(item.id) ?? [];
              const expanded = open.has(item.id);
              return (
                <Fragment key={item.id}>
                  <ItemRow
                    {...props}
                    item={item}
                    template={template}
                    color={color}
                    subitemCount={subitems.length}
                    expanded={expanded}
                    onToggleSubitems={() => toggleOpen(item.id)}
                  />
                  {expanded && (
                    <>
                      {subitems.map((sub) => (
                        <ItemRow key={sub.id} {...props} item={sub} template={template} color={color} isSubitem />
                      ))}
                      {!api.readOnly && <AddSubitemRow api={api} parent={item} template={template} color={color} />}
                    </>
                  )}
                </Fragment>
              );
            })}
          </SortableContext>
          {!api.readOnly && <AddItemRow api={api} group={group} template={template} color={color} />}
          <SummaryRow columns={api.columns} items={items} template={template} />
        </div>
      )}
    </section>
  );
}

// ---------------- Group header ----------------

function GroupHeader({
  api,
  group,
  count,
  isFirst,
  isLast,
  autoEdit,
}: {
  api: BoardApi;
  group: Group;
  count: number;
  isFirst: boolean;
  isLast: boolean;
  autoEdit: boolean;
}) {
  const ask = useConfirm();
  const [menu, setMenu] = useState(false);
  const [colors, setColors] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const label = api.board.item_label.toLowerCase();

  return (
    <div className="group/gh sticky left-0 mb-1.5 flex w-fit items-center gap-1.5 pl-1">
      <button
        ref={anchor}
        type="button"
        onClick={() => setMenu((m) => !m)}
        aria-label={`${group.title} options`}
        hidden={api.readOnly}
        className="-ml-8 rounded p-1 text-grey opacity-0 hover:bg-wash group-hover/gh:opacity-100 focus:opacity-100 [@media(hover:none)]:order-last [@media(hover:none)]:ml-0 [@media(hover:none)]:opacity-100"
      >
        <MoreHorizontal size={16} />
      </button>
      <button
        type="button"
        onClick={() => api.updateGroup(group.id, { collapsed: !group.collapsed })}
        aria-label={group.collapsed ? "Expand group" : "Collapse group"}
        aria-expanded={!group.collapsed}
        className="rounded p-0.5 hover:bg-wash"
        style={{ color: colorVar(group.color) }}
      >
        {group.collapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
      </button>
      <span style={{ color: colorVar(group.color) }}>
        <EditableText
          value={group.title}
          autoEdit={autoEdit}
          maxLength={120}
          onSave={(title) => api.updateGroup(group.id, { title })}
          className="text-[17px] font-medium"
          inputClassName="text-[17px] font-medium"
        />
      </span>
      <span className="text-sm text-grey">
        {count} {count === 1 ? label : `${label}s`}
      </span>

      <Popover
        anchorRef={anchor}
        open={menu}
        onClose={() => {
          setMenu(false);
          setColors(false);
        }}
        className="w-56 p-1.5"
      >
        {colors ? (
          <div className="grid grid-cols-6 gap-1.5 p-1.5">
            {LABEL_COLORS.filter((c) => c !== "sand").map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => {
                  api.updateGroup(group.id, { color: c });
                  setMenu(false);
                  setColors(false);
                }}
                className="flex h-7 items-center justify-center rounded-md"
                style={{ background: colorVar(c) }}
              >
                {group.color === c && <Check size={14} color={onColor(c)} />}
              </button>
            ))}
          </div>
        ) : (
          <>
            <MenuItem icon={<Palette size={14} />} onClick={() => setColors(true)}>
              Change group colour
            </MenuItem>
            <MenuItem
              icon={group.collapsed ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              onClick={() => {
                api.updateGroup(group.id, { collapsed: !group.collapsed });
                setMenu(false);
              }}
            >
              {group.collapsed ? "Expand group" : "Collapse group"}
            </MenuItem>
            {!isFirst && (
              <MenuItem
                icon={<ArrowUp size={14} />}
                onClick={() => {
                  api.moveGroup(group.id, -1);
                  setMenu(false);
                }}
              >
                Move up
              </MenuItem>
            )}
            {!isLast && (
              <MenuItem
                icon={<ArrowDown size={14} />}
                onClick={() => {
                  api.moveGroup(group.id, 1);
                  setMenu(false);
                }}
              >
                Move down
              </MenuItem>
            )}
            <MenuDivider />
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              onClick={async () => {
                setMenu(false);
                if (api.groups.length === 1) {
                  void ask({ title: "A board needs at least one group", message: "Add another group first, then delete this one.", notice: true });
                  return;
                }
                if (count === 0 || (await ask({ title: `Move "${group.title}" to the trash?`, message: `Its ${count} ${label.toLowerCase()}${count === 1 ? "" : "s"} go with it. You can restore them from Trash for 30 days.`, confirmLabel: "Move to trash" }))) {
                  api.deleteGroup(group.id);
                }
              }}
            >
              Delete group
            </MenuItem>
          </>
        )}
      </Popover>
    </div>
  );
}

// ---------------- Header row ----------------

function HeaderRow({
  api,
  items,
  selected,
  onToggleMany,
  template,
  color,
}: Props & { template: string; color: string }) {
  const ids = items.map((i) => i.id);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  const some = !all && ids.some((id) => selected.has(id));

  return (
    <div role="row" className="grid w-max text-[13px] text-grey" style={{ gridTemplateColumns: template }}>
      <div
        role="columnheader"
        className="sticky left-0 z-10 flex h-9 items-center rounded-tl-md border-y border-r border-line bg-paper"
        style={{ boxShadow: `inset 6px 0 0 ${color}` }}
      >
        <span className="flex w-[42px] shrink-0 justify-center pl-1.5">
          {!api.readOnly && <RowCheckbox
            checked={all}
            indeterminate={some}
            label="Select all in group"
            onChange={() => onToggleMany(ids, !all)}
          />}
        </span>
        <EditableText
          value={api.board.item_label}
          maxLength={30}
          onSave={(item_label) => api.updateBoard({ item_label })}
          className="flex-1 text-center"
          inputClassName="flex-1 text-center"
        />
      </div>
      {api.columns.map((c, i) => (
        <ColumnHeader key={c.id} api={api} column={c} isFirst={i === 0} isLast={i === api.columns.length - 1} />
      ))}
      <AddColumnButton api={api} />
    </div>
  );
}

function ColumnHeader({ api, column, isFirst, isLast }: { api: BoardApi; column: Column; isFirst: boolean; isLast: boolean }) {
  const ask = useConfirm();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const configurable = (CONFIGURABLE as readonly string[]).includes(column.type);

  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = column.width;
    let width = startW;
    const onMove = (ev: PointerEvent) => {
      width = Math.max(60, Math.min(600, startW + ev.clientX - startX));
      api.resizeColumnLocally(column.id, width);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      if (width !== startW) api.updateColumn(column.id, { width });
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <div role="columnheader" className="group/ch relative flex h-9 items-center border-y border-r border-line bg-paper">
      <div className="flex min-w-0 flex-1 justify-center px-6">
        <EditableText
          key={renaming ? "renaming" : "idle"}
          value={column.title}
          autoEdit={renaming}
          maxLength={80}
          onSave={(title) => {
            setRenaming(false);
            api.updateColumn(column.id, { title });
          }}
          onCancel={() => setRenaming(false)}
          className="text-center"
          inputClassName="w-full text-center"
        />
      </div>
      <button
        ref={anchor}
        type="button"
        onClick={() => setMenu((m) => !m)}
        aria-label={`${column.title} column options`}
        hidden={api.readOnly}
        className="absolute right-1 rounded p-0.5 opacity-0 hover:bg-wash group-hover/ch:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <MoreHorizontal size={15} />
      </button>
      <span
        hidden={api.readOnly}
        onPointerDown={startResize}
        className="absolute -right-[3px] top-0 z-10 h-full w-[6px] cursor-col-resize hover:bg-ochre/50"
        aria-hidden
      />
      <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} align="end" className="w-52 p-1.5">
        <MenuItem
          icon={<Pencil size={14} />}
          onClick={() => {
            setMenu(false);
            setRenaming(true);
          }}
        >
          Rename column
        </MenuItem>
        {configurable && (
          <MenuItem
            icon={<Settings2 size={14} />}
            onClick={() => {
              setMenu(false);
              setConfiguring(true);
            }}
          >
            Column settings
          </MenuItem>
        )}
        {!isFirst && (
          <MenuItem
            icon={<ArrowLeft size={14} />}
            onClick={() => {
              api.moveColumn(column.id, -1);
              setMenu(false);
            }}
          >
            Move left
          </MenuItem>
        )}
        {!isLast && (
          <MenuItem
            icon={<ArrowRight size={14} />}
            onClick={() => {
              api.moveColumn(column.id, 1);
              setMenu(false);
            }}
          >
            Move right
          </MenuItem>
        )}
        <MenuDivider />
        <MenuItem
          danger
          icon={<Trash2 size={14} />}
          onClick={async () => {
            setMenu(false);
            if (await ask({ title: `Delete the "${column.title}" column?`, message: "All of its values will be removed.", confirmLabel: "Delete column" })) api.deleteColumn(column.id);
          }}
        >
          Delete column
        </MenuItem>
      </Popover>
      {configuring && <ColumnSettingsDialog api={api} column={column} onClose={() => setConfiguring(false)} />}
    </div>
  );
}

function AddColumnButton({ api }: { api: BoardApi }) {
  const [open, setOpen] = useState(false);
  const [configuring, setConfiguring] = useState<string | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const newColumn = configuring ? api.columns.find((c) => c.id === configuring) : undefined;

  function add(type: ColumnType, label: string) {
    const taken = new Set(api.columns.map((c) => c.title));
    let title = label;
    for (let n = 2; taken.has(title); n++) title = `${label} ${n}`;
    const id = api.addColumn(type, title);
    setOpen(false);
    // Formulas, links and mirrors show nothing until they're set up, so ask straight away.
    if ((CONFIGURABLE as readonly string[]).includes(type)) setConfiguring(id);
  }

  if (api.readOnly) {
    return <div role="columnheader" className="h-9 rounded-tr-md border-y border-r border-line bg-paper" />;
  }

  return (
    <div role="columnheader" className="flex h-9 items-center justify-center rounded-tr-md border-y border-r border-line bg-paper">
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Add column"
        className="rounded p-1 hover:bg-wash"
      >
        <Plus size={16} />
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="end" className="max-h-[min(32rem,calc(100dvh-8rem))] w-72 overflow-y-auto p-1.5">
        <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wide text-grey">Add column</p>
        {COLUMN_TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => add(t.type, t.label)}
            className="flex w-full flex-col rounded-md px-2.5 py-1.5 text-left hover:bg-wash"
          >
            <span className="text-sm font-medium">{t.label}</span>
            <span className="text-xs text-grey">{t.hint}</span>
          </button>
        ))}
      </Popover>
      {newColumn && (
        <ColumnSettingsDialog
          api={api}
          column={newColumn}
          onClose={() => setConfiguring(null)}
          onCancel={() => {
            // Backing out of setting up a brand-new column shouldn't leave an empty one behind.
            setConfiguring(null);
            api.deleteColumn(newColumn.id);
          }}
        />
      )}
    </div>
  );
}

// ---------------- Rows ----------------

function ItemRow({
  api,
  item,
  members,
  selected,
  onToggle,
  dragDisabled,
  onOpenItem,
  template,
  color,
  isSubitem = false,
  subitemCount = 0,
  expanded = false,
  onToggleSubitems,
}: Props & {
  item: Item;
  template: string;
  color: string;
  isSubitem?: boolean;
  subitemCount?: number;
  expanded?: boolean;
  onToggleSubitems?: () => void;
}) {
  const updates = api.updateCounts.get(item.id) ?? 0;
  // Subitems aren't dragged: they stay with their parent.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    data: { type: "item", groupId: item.group_id },
    disabled: dragDisabled || isSubitem || api.readOnly,
  });
  const isSelected = selected.has(item.id);
  const bg = isSelected ? "bg-select" : isSubitem ? "bg-cream" : "bg-paper";

  return (
    <div
      ref={isSubitem ? undefined : setNodeRef}
      role="row"
      className={`group/row grid w-max text-sm ${isDragging ? "opacity-40" : ""}`}
      style={{
        gridTemplateColumns: template,
        transform: isSubitem ? undefined : CSS.Translate.toString(transform),
        transition: isSubitem ? undefined : transition,
      }}
    >
      <div
        role="cell"
        className={`sticky left-0 z-10 flex h-9 items-center border-b border-r border-line ${bg} group-hover/row:bg-wash`}
        style={{ boxShadow: `inset 6px 0 0 ${isSubitem ? `color-mix(in srgb, ${color} 45%, transparent)` : color}` }}
      >
        {isSubitem && <span className="w-7 shrink-0 self-stretch border-r border-line" aria-hidden />}
        <span className="flex w-[42px] shrink-0 items-center justify-center pl-1.5">
          {!api.readOnly && (
            <RowCheckbox checked={isSelected} label={`Select ${item.name}`} onChange={() => onToggle(item.id)} />
          )}
        </span>
        {!isSubitem && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${item.name}`}
            disabled={dragDisabled}
            className="-ml-1 cursor-grab touch-none rounded p-0.5 text-soft opacity-0 hover:text-ink group-hover/row:opacity-100 focus:opacity-100 disabled:cursor-default disabled:opacity-0"
          >
            <GripVertical size={14} />
          </button>
        )}
        {!isSubitem && (subitemCount > 0 || !api.readOnly) && (
          <button
            type="button"
            onClick={onToggleSubitems}
            aria-expanded={expanded}
            aria-label={
              subitemCount
                ? `${expanded ? "Hide" : "Show"} ${subitemCount} ${subitemCount === 1 ? "subitem" : "subitems"} of ${item.name}`
                : `Add a subitem to ${item.name}`
            }
            title={subitemCount ? undefined : "Add subitem"}
            className={`flex h-6 shrink-0 items-center gap-0.5 rounded px-0.5 text-xs hover:bg-wash ${
              subitemCount || expanded
                ? "text-grey"
                : "text-soft opacity-0 group-hover/row:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
            }`}
          >
            {subitemCount ? (
              <>
                {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {subitemCount}
              </>
            ) : (
              <ListTree size={14} />
            )}
          </button>
        )}
        <EditableText
          value={item.name}
          onSave={(name) => api.renameItem(item.id, name)}
          className={`min-w-0 flex-1 ${isSubitem ? "pl-1 text-[13px]" : ""}`}
          inputClassName="mr-2 flex-1"
        />
        <button
          type="button"
          onClick={() => onOpenItem(item.id)}
          aria-label={updates ? `Open ${item.name}: ${updates} updates` : `Open ${item.name} and add an update`}
          title={updates ? `${updates} ${updates === 1 ? "update" : "updates"}` : "Add an update"}
          className={`relative mr-2 flex h-7 w-8 shrink-0 items-center justify-center rounded-md hover:bg-wash ${
            updates ? "text-link" : "text-soft opacity-0 group-hover/row:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
          }`}
        >
          <MessageCircle size={18} strokeWidth={1.75} />
          {updates > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-link px-1 text-center text-[10px] font-semibold leading-4 text-paper">
              {updates > 99 ? "99+" : updates}
            </span>
          )}
        </button>
      </div>
      {api.columns.map((c) => (
        <div key={c.id} role="cell" className={`h-9 border-b border-r border-line ${bg}`}>
          <Cell
            column={c}
            value={item.data[c.id]}
            members={members}
            onChange={(v) => api.setValue(item.id, c.id, v)}
            onUpdateSettings={(settings) => api.updateColumn(c.id, { settings })}
            boardId={item.board_id}
            itemId={item.id}
          />
        </div>
      ))}
      <div className={`h-9 border-b border-r border-line ${bg}`} />
    </div>
  );
}

/** Same look as a row, used under the cursor while dragging. */
export function DragPreview({ item, color }: { item: Item; color: string }) {
  return (
    <div
      className="flex h-9 w-[var(--lead,380px)] cursor-grabbing items-center rounded-sm bg-paper pl-12 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
      style={{ boxShadow: `inset 6px 0 0 ${color}, 0 8px 24px rgba(0,0,0,0.18)` }}
    >
      <span className="truncate">{item.name}</span>
    </div>
  );
}

function AddSubitemRow({ api, parent, template, color }: { api: BoardApi; parent: Item; template: string; color: string }) {
  const [value, setValue] = useState("");

  function submit() {
    const name = value.trim();
    if (!name) return;
    api.addSubitem(parent.id, name.slice(0, 255));
    setValue("");
  }

  return (
    <div className="grid w-max" style={{ gridTemplateColumns: template }}>
      <div
        className="sticky left-0 z-10 flex h-9 items-center border-b border-r border-line bg-cream"
        style={{ boxShadow: `inset 6px 0 0 color-mix(in srgb, ${color} 45%, transparent)` }}
      >
        <span className="w-7 shrink-0 self-stretch border-r border-line" aria-hidden />
        <span className="w-[42px] shrink-0" />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") setValue("");
          }}
          onBlur={submit}
          autoFocus={!api.subitemsByParent.get(parent.id)?.length}
          placeholder="+ Add subitem"
          aria-label={`Add a subitem to ${parent.name}`}
          className="mr-2 h-7 flex-1 rounded border border-transparent bg-transparent px-1.5 text-[13px] outline-none placeholder:text-soft hover:border-line focus:border-ink"
        />
      </div>
      <div style={{ gridColumn: "2 / -1" }} />
    </div>
  );
}

function AddItemRow({ api, group, template, color }: { api: BoardApi; group: Group; template: string; color: string }) {
  const [value, setValue] = useState("");
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}`, data: { type: "group", groupId: group.id } });

  function submit() {
    const name = value.trim();
    if (!name) return;
    api.addItem(group.id, name.slice(0, 255));
    setValue("");
  }

  return (
    <div ref={setNodeRef} className="grid w-max" style={{ gridTemplateColumns: template }}>
      <div
        className={`sticky left-0 z-10 flex h-9 items-center rounded-bl-md border-b border-r border-line ${isOver ? "bg-ochre-tint" : "bg-paper"}`}
        style={{ boxShadow: `inset 6px 0 0 color-mix(in srgb, ${color} 45%, transparent)` }}
      >
        <span className="w-[42px] shrink-0" />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") setValue("");
          }}
          onBlur={submit}
          placeholder={`+ Add ${api.board.item_label.toLowerCase()}`}
          aria-label={`Add ${api.board.item_label.toLowerCase()} to ${group.title}`}
          className="mr-2 h-7 flex-1 rounded border border-transparent bg-transparent px-1.5 text-sm outline-none placeholder:text-soft hover:border-line focus:border-ink"
        />
      </div>
      <div style={{ gridColumn: "2 / -1" }} />
    </div>
  );
}

// ---------------- Summary ----------------

function SummaryRow({ columns, items, template }: { columns: Column[]; items: Item[]; template: string }) {
  return (
    <div className="grid w-max" style={{ gridTemplateColumns: template }}>
      <div className="sticky left-0 z-10 bg-cream" />
      {columns.map((c) => (
        <div key={c.id} className="flex h-9 items-center justify-center border-b border-r border-line bg-paper px-2 first:border-l">
          <Summary column={c} items={items} />
        </div>
      ))}
    </div>
  );
}

function Summary({ column, items }: { column: Column; items: Item[] }) {
  const ctx = useComputed();
  if (items.length === 0) return null;

  if (column.type === "time") {
    const total = items.reduce((s, i) => s + timeSeconds(i.data[column.id]), 0);
    return total ? <span className="font-mono text-[13px]">{formatDuration(total)}</span> : null;
  }

  if (column.type === "formula" && ctx) {
    const nums = items.map((i) => ctx.computed.formula(i, column).value).filter((v): v is number => typeof v === "number");
    if (!nums.length) return null;
    return (
      <span className="font-mono text-[13px]">
        {formatFormula(nums.reduce((a, b) => a + b, 0), column.settings.unit)}
        <span className="ml-1 font-sans text-xs text-grey">sum</span>
      </span>
    );
  }

  if (column.type === "status") {
    const labels = column.settings.labels ?? [];
    const counts = new Map<string, number>();
    for (const it of items) {
      const v = it.data[column.id];
      const key = typeof v === "string" && labels.some((l) => l.id === v) ? v : "__empty";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const parts = [...labels.map((l) => ({ id: l.id, color: l.color, text: l.text })), { id: "__empty", color: "sand", text: "Empty" }]
      .map((p) => ({ ...p, n: counts.get(p.id) ?? 0 }))
      .filter((p) => p.n > 0);
    return (
      <div className="flex h-5 w-full overflow-hidden rounded-sm">
        {parts.map((p) => (
          <span
            key={p.id}
            title={`${p.text}: ${p.n} of ${items.length}`}
            style={{ width: `${(p.n / items.length) * 100}%`, background: colorVar(p.color) }}
          />
        ))}
      </div>
    );
  }

  if (column.type === "number") {
    const nums = items.map((i) => i.data[column.id]).filter((v): v is number => typeof v === "number");
    if (!nums.length) return null;
    return (
      <span className="font-mono text-[13px]">
        {formatNumber(nums.reduce((a, b) => a + b, 0), column.settings.unit)}
        <span className="ml-1 font-sans text-xs text-grey">sum</span>
      </span>
    );
  }

  if (column.type === "date") {
    const dates = items.map((i) => i.data[column.id]).filter((v): v is string => typeof v === "string").sort();
    if (!dates.length) return null;
    const first = dates[0];
    const last = dates.at(-1)!;
    return (
      <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs text-paper">
        {first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`}
      </span>
    );
  }

  if (column.type === "timeline") {
    const ranges = items.map((i) => asTimeline(i.data[column.id])).filter((r) => r !== null);
    if (!ranges.length) return null;
    const first = ranges.map((r) => r.from).sort()[0];
    const last = ranges.map((r) => r.to).sort().at(-1)!;
    return (
      <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs text-paper">
        {first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`}
      </span>
    );
  }

  if (column.type === "checkbox") {
    const done = items.filter((i) => i.data[column.id] === true).length;
    return (
      <span className="text-xs text-grey">
        {done} / {items.length}
      </span>
    );
  }

  if (column.type === "file") {
    const n = items.reduce((sum, i) => sum + asFiles(i.data[column.id]).length, 0);
    return n ? <span className="text-xs text-grey">{n} {n === 1 ? "file" : "files"}</span> : null;
  }

  if (column.type === "person") {
    const people = new Set(items.flatMap((i) => asPeople(i.data[column.id])));
    return people.size ? <span className="text-xs text-grey">{people.size} assigned</span> : null;
  }

  return null;
}

// ---------------- Collapsed ----------------

function CollapsedBar({ api, group, items, template, color }: Props & { template: string; color: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}`, data: { type: "group", groupId: group.id } });
  const label = api.board.item_label.toLowerCase();
  return (
    <div ref={setNodeRef} className="grid w-max" style={{ gridTemplateColumns: template }}>
      <button
        type="button"
        onClick={() => api.updateGroup(group.id, { collapsed: false })}
        className={`sticky left-0 z-10 flex h-11 items-center gap-2 rounded-l-md border-y border-r border-line pl-5 text-left ${isOver ? "bg-ochre-tint" : "bg-paper"}`}
        style={{ boxShadow: `inset 6px 0 0 ${color}` }}
      >
        <span className="font-medium" style={{ color }}>
          {group.title}
        </span>
        <span className="text-sm text-grey">
          {items.length} {items.length === 1 ? label : `${label}s`}
        </span>
      </button>
      {api.columns.map((c) => (
        <div key={c.id} className="flex h-11 items-center justify-center border-y border-r border-line bg-paper px-2">
          <Summary column={c} items={items} />
        </div>
      ))}
      <div className="rounded-r-md border-y border-r border-line bg-paper" />
    </div>
  );
}

// ---------------- Bits ----------------

function RowCheckbox({
  checked,
  indeterminate,
  label,
  onChange,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = Boolean(indeterminate);
      }}
      onChange={onChange}
      className="h-4 w-4 cursor-pointer accent-[var(--ink)]"
    />
  );
}
