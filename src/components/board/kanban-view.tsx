"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import { formatDate, formatRange, isIsoDate } from "@/lib/dates";
import type { Column, Item, Member } from "@/lib/types";
import { asTimeline } from "./cells";
import type { BoardApi } from "./use-board";
import { assignees, AvatarStack, ColumnPicker, NeedsColumn, UpdateCount, viewColumn, type ViewProps } from "./view-common";

const EMPTY = "__empty";

/** Cards in lanes, one lane per label of a Status column. Drag a card to change its status. */
export function KanbanView({ api, items, members, onOpenItem }: ViewProps) {
  const { column, candidates, choose } = viewColumn(api, "kanban", ["status"]);
  // Mouse drags after a small move; touch needs a press-and-hold so swiping still scrolls the lanes.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const [dragging, setDragging] = useState<Item | null>(null);

  if (!column) {
    return (
      <NeedsColumn
        title="Kanban needs a Status column"
        body="Cards are sorted into lanes by status. Add a Status column to this board to use Kanban."
        action="Add a Status column"
        onAdd={() => choose(api.addColumn("status", "Status"))}
      />
    );
  }

  const labels = column.settings.labels ?? [];
  const lanes = [
    ...labels.map((l) => ({ id: l.id, title: l.text || "(no name)", color: l.color })),
    { id: EMPTY, title: "No status", color: "sand" },
  ];
  const laneOf = (item: Item) => {
    const v = item.data[column.id];
    return typeof v === "string" && labels.some((l) => l.id === v) ? v : EMPTY;
  };

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const item = items.find((i) => i.id === e.active.id);
    const lane = e.over?.id as string | undefined;
    if (!item || !lane || lane === laneOf(item)) return;
    void api.setValue(item.id, column.id, lane === EMPTY ? null : lane);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4 px-4 md:px-8 pt-4">
        <ColumnPicker label="Lanes from" value={column.id} columns={candidates} onChange={choose} />
      </div>
      <DndContext
        id={`kanban-${api.board.id}`}
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => setDragging(items.find((i) => i.id === e.active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="scroll-quiet flex min-h-0 flex-1 gap-4 overflow-x-auto px-4 md:px-8 pb-10 pt-4">
          {lanes.map((lane) => (
            <Lane
              key={lane.id}
              api={api}
              lane={lane}
              statusColumn={column}
              items={items.filter((i) => laneOf(i) === lane.id)}
              members={members}
              onOpenItem={onOpenItem}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? <Card api={api} item={dragging} members={members} overlay /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function Lane({
  api,
  lane,
  statusColumn,
  items,
  members,
  onOpenItem,
}: {
  api: BoardApi;
  lane: { id: string; title: string; color: string };
  statusColumn: Column;
  items: Item[];
  members: Member[];
  onOpenItem: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: lane.id });
  const [adding, setAdding] = useState(false);
  const label = api.board.item_label.toLowerCase();

  function add(name: string) {
    setAdding(false);
    const group = api.groups[0];
    if (!name.trim() || !group) return;
    api.addItem(group.id, name.trim().slice(0, 255), "bottom", lane.id === EMPTY ? {} : { [statusColumn.id]: lane.id });
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={`${lane.title}: ${items.length}`}
      className={`flex w-[280px] shrink-0 flex-col rounded-lg border transition-colors ${
        isOver ? "border-ink bg-wash" : "border-line bg-paper/60"
      }`}
    >
      <header
        className="flex items-center justify-between rounded-t-lg px-3 py-2 text-sm font-medium"
        style={{ background: colorVar(lane.color), color: onColor(lane.color) }}
      >
        <span className="truncate">{lane.title}</span>
        <span className="opacity-80">{items.length}</span>
      </header>
      <div className="scroll-quiet flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto p-2">
        {items.map((item) => (
          <DraggableCard key={item.id} api={api} item={item} members={members} onOpen={() => onOpenItem(item.id)} />
        ))}
        {adding ? (
          <input
            autoFocus
            placeholder={`${api.board.item_label} name`}
            onBlur={(e) => add(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add(e.currentTarget.value);
              if (e.key === "Escape") setAdding(false);
            }}
            className="rounded-md border border-ink bg-paper px-2.5 py-2 text-sm outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-grey hover:bg-wash hover:text-ink"
          >
            <Plus size={14} /> Add {label}
          </button>
        )}
      </div>
    </section>
  );
}

function DraggableCard({ api, item, members, onOpen }: { api: BoardApi; item: Item; members: Member[]; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`select-none [-webkit-touch-callout:none] ${isDragging ? "opacity-40" : ""}`}
    >
      <Card api={api} item={item} members={members} onOpen={onOpen} />
    </div>
  );
}

function Card({
  api,
  item,
  members,
  onOpen,
  overlay,
}: {
  api: BoardApi;
  item: Item;
  members: Member[];
  onOpen?: () => void;
  overlay?: boolean;
}) {
  const group = api.groups.find((g) => g.id === item.group_id);
  const people = assignees(item, api.columns, members);
  const when = cardDate(item, api.columns);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`block w-full cursor-grab rounded-md border border-line bg-paper p-3 text-left text-sm hover:border-soft ${
        overlay ? "rotate-1 shadow-[0_12px_30px_rgba(0,0,0,0.2)]" : ""
      }`}
      style={{ boxShadow: `inset 3px 0 0 ${colorVar(group?.color)}` }}
    >
      <span className="block font-medium leading-snug">{item.name}</span>
      <span className="mt-2 flex items-center gap-2 text-xs text-grey">
        <span className="truncate">{group?.title}</span>
        {when && <span className="shrink-0">· {when}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <UpdateCount count={api.updateCounts.get(item.id) ?? 0} />
          <AvatarStack people={people} size={22} />
        </span>
      </span>
    </button>
  );
}

function cardDate(item: Item, columns: Column[]) {
  for (const c of columns) {
    const v = item.data[c.id];
    if (c.type === "date" && isIsoDate(v)) return formatDate(v);
    if (c.type === "timeline") {
      const r = asTimeline(v);
      if (r) return formatRange(r.from, r.to);
    }
  }
  return null;
}
