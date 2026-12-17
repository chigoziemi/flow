"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import { addDays, daysBetween, fromIso, isIsoDate, startOfWeek, todayIso, toIso } from "@/lib/dates";
import type { Column, Item } from "@/lib/types";
import { useNarrow } from "@/lib/use-media";
import { Popover } from "../ui/popover";
import { asTimeline } from "./cells";
import type { BoardApi } from "./use-board";
import { ColumnPicker, NeedsColumn, viewColumn, type ViewProps } from "./view-common";

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PER_DAY = 3;

/** Item dates for the chosen column: a single day, or every day of a timeline range. */
function rangeOf(item: Item, column: Column): { from: string; to: string } | null {
  const v = item.data[column.id];
  if (column.type === "date") return isIsoDate(v) ? { from: v, to: v } : null;
  return asTimeline(v);
}

/** Month grid. Items sit on their date (or across their timeline range); drag one to another day to move it. */
export function CalendarView({ api, items, onOpenItem }: ViewProps) {
  const { column, candidates, choose } = viewColumn(api, "calendar", ["date", "timeline"]);
  const [month, setMonth] = useState(() => todayIso().slice(0, 7) + "-01");
  const [dragging, setDragging] = useState<{ item: Item; day: string } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const today = todayIso();
  const narrow = useNarrow();
  const [picked, setPicked] = useState<string | null>(null);

  const days = useMemo(() => {
    const first = startOfWeek(month);
    const m = fromIso(month);
    const lastOfMonth = toIso(new Date(m.getFullYear(), m.getMonth() + 1, 0));
    const weeks = Math.ceil((daysBetween(first, lastOfMonth) + 1) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
  }, [month]);

  const byDay = useMemo(() => {
    const map = new Map<string, Item[]>();
    if (!column) return map;
    const start = days[0];
    const end = days.at(-1)!;
    for (const item of items) {
      const r = rangeOf(item, column);
      if (!r || r.to < start || r.from > end) continue;
      for (let d = r.from < start ? start : r.from; d <= r.to && d <= end; d = addDays(d, 1)) {
        map.set(d, [...(map.get(d) ?? []), item]);
      }
    }
    return map;
  }, [items, column, days]);

  if (!column) {
    return (
      <NeedsColumn
        title="Calendar needs a Date column"
        body="Items are placed on the calendar by date. Add a Date or Timeline column to this board to use it."
        action="Add a Date column"
        onAdd={() => choose(api.addColumn("date", "Date"))}
      />
    );
  }

  const undated = items.filter((i) => !rangeOf(i, column)).length;
  const shiftMonth = (n: number) => {
    const m = fromIso(month);
    setMonth(toIso(new Date(m.getFullYear(), m.getMonth() + n, 1)));
    setPicked(null);
  };

  function onDragEnd(e: DragEndEvent) {
    const from = dragging;
    setDragging(null);
    const day = e.over?.id as string | undefined;
    if (!from || !day || !column || day === from.day) return;
    const r = rangeOf(from.item, column);
    if (!r) return;
    const shift = daysBetween(from.day, day);
    if (column.type === "date") void api.setValue(from.item.id, column.id, day);
    else void api.setValue(from.item.id, column.id, { from: addDays(r.from, shift), to: addDays(r.to, shift) });
  }

  function addOn(day: string) {
    const group = api.groups[0];
    if (!group || !column) return;
    const value = column.type === "date" ? day : { from: day, to: day };
    const id = api.addItem(group.id, `New ${api.board.item_label.toLowerCase()}`, "bottom", { [column.id]: value });
    onOpenItem(id);
  }

  return (
    <div className="flex h-full flex-col px-4 md:px-8 pb-8 pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)} className="rounded-md p-1.5 hover:bg-wash">
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label="Next month" onClick={() => shiftMonth(1)} className="rounded-md p-1.5 hover:bg-wash">
            <ChevronRight size={18} />
          </button>
        </div>
        <h2 className="font-serif text-xl md:min-w-44 md:text-2xl">{MONTH.format(fromIso(month))}</h2>
        <button
          type="button"
          onClick={() => {
            setMonth(today.slice(0, 7) + "-01");
            setPicked(null);
          }}
          className="rounded-md border border-line px-3 py-1 text-sm hover:bg-wash"
        >
          Today
        </button>
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 md:ml-auto md:w-auto">
          {undated > 0 && (
            <span className="text-sm text-grey">
              {undated} {undated === 1 ? "item has" : "items have"} no date
            </span>
          )}
          <ColumnPicker label="Dates from" value={column.id} columns={candidates} onChange={choose} />
        </div>
      </div>

      {narrow ? (
        <PhoneMonth
          api={api}
          days={days}
          month={month}
          today={today}
          byDay={byDay}
          selected={picked ?? (today.slice(0, 7) === month.slice(0, 7) ? today : month)}
          onSelect={setPicked}
          onOpenItem={onOpenItem}
          onAdd={addOn}
        />
      ) : (
      <DndContext
        id={`calendar-${api.board.id}`}
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => {
          const [itemId, day] = String(e.active.id).split("|");
          const item = items.find((i) => i.id === itemId);
          if (item) setDragging({ item, day });
        }}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="grid grid-cols-7 border-l border-t border-line text-xs text-grey">
          {WEEKDAYS.map((d) => (
            <div key={d} className="border-b border-r border-line bg-paper px-2 py-1.5 font-medium">
              {d}
            </div>
          ))}
        </div>
        <div
          className="grid min-h-0 flex-1 grid-cols-7 border-l border-line"
          style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(110px, 1fr))` }}
        >
          {days.map((day) => (
            <Day
              key={day}
              api={api}
              day={day}
              inMonth={day.slice(0, 7) === month.slice(0, 7)}
              isToday={day === today}
              items={byDay.get(day) ?? []}
              onOpenItem={onOpenItem}
              onAdd={() => addOn(day)}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? <Chip api={api} item={dragging.item} overlay /> : null}
        </DragOverlay>
      </DndContext>
      )}
    </div>
  );
}

const DAY_HEADING = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** Phones: a compact month with a dot per item, and the chosen day's items listed underneath. */
function PhoneMonth({
  api,
  days,
  month,
  today,
  byDay,
  selected,
  onSelect,
  onOpenItem,
  onAdd,
}: {
  api: BoardApi;
  days: string[];
  month: string;
  today: string;
  byDay: Map<string, Item[]>;
  selected: string;
  onSelect: (day: string) => void;
  onOpenItem: (id: string) => void;
  onAdd: (day: string) => void;
}) {
  const items = byDay.get(selected) ?? [];
  return (
    <div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-grey">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {d.slice(0, 1)}
            <span className="sr-only">{d.slice(1)}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1" role="grid" aria-label={MONTH.format(fromIso(month))}>
        {days.map((day) => {
          const list = byDay.get(day) ?? [];
          const inMonth = day.slice(0, 7) === month.slice(0, 7);
          const isSelected = day === selected;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelect(day)}
              aria-pressed={isSelected}
              aria-label={`${DAY_HEADING.format(fromIso(day))}: ${list.length} ${list.length === 1 ? "item" : "items"}`}
              className={`flex h-12 flex-col items-center justify-start gap-1 rounded-md pt-1 ${isSelected ? "bg-wash" : ""}`}
            >
              <span
                className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm ${
                  day === today ? "bg-oxblood font-semibold text-white" : isSelected ? "font-semibold" : inMonth ? "" : "text-soft"
                }`}
              >
                {fromIso(day).getDate()}
              </span>
              <span className="flex gap-0.5" aria-hidden>
                {list.slice(0, 3).map((item) => (
                  <span
                    key={item.id}
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: colorVar(api.groups.find((g) => g.id === item.group_id)?.color) }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <section className="mt-4 border-t border-line pt-3" aria-live="polite">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{DAY_HEADING.format(fromIso(selected))}</h3>
          {!api.readOnly && (
            <button
              type="button"
              onClick={() => onAdd(selected)}
              className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-sm hover:bg-wash"
            >
              <Plus size={14} /> Add {api.board.item_label.toLowerCase()}
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="py-4 text-sm text-grey">Nothing on this day.</p>
        ) : (
          <ul className="space-y-1.5">
            {items.map((item) => {
              const group = api.groups.find((g) => g.id === item.group_id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className="flex w-full items-center gap-2.5 rounded-md border border-line bg-paper px-3 py-2.5 text-left text-sm hover:bg-wash"
                    style={{ boxShadow: `inset 4px 0 0 ${colorVar(group?.color)}` }}
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                    {group && <span className="shrink-0 text-xs text-grey">{group.title}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Day({
  api,
  day,
  inMonth,
  isToday,
  items,
  onOpenItem,
  onAdd,
}: {
  api: BoardApi;
  day: string;
  inMonth: boolean;
  isToday: boolean;
  items: Item[];
  onOpenItem: (id: string) => void;
  onAdd: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const label = fromIso(day).getDate();

  return (
    <div
      ref={setNodeRef}
      className={`group/day flex min-w-0 flex-col gap-1 border-b border-r border-line p-1.5 ${
        isOver ? "bg-ochre-tint" : inMonth ? "bg-paper" : "bg-cream"
      }`}
    >
      <div className="flex items-center justify-between">
        <span
          className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${
            isToday ? "bg-oxblood font-semibold text-white" : inMonth ? "" : "text-soft"
          }`}
        >
          {label}
        </span>
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add item on ${day}`}
          className="rounded p-0.5 text-grey opacity-0 hover:bg-wash group-hover/day:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Plus size={14} />
        </button>
      </div>
      {items.slice(0, PER_DAY).map((item) => (
        <DraggableChip key={item.id} api={api} item={item} day={day} onOpen={() => onOpenItem(item.id)} />
      ))}
      {items.length > PER_DAY && (
        <>
          <button
            ref={moreRef}
            type="button"
            onClick={() => setMore((m) => !m)}
            className="rounded px-1 text-left text-xs text-grey hover:bg-wash hover:text-ink"
          >
            +{items.length - PER_DAY} more
          </button>
          <Popover anchorRef={moreRef} open={more} onClose={() => setMore(false)} className="w-64 space-y-1 p-2">
            {items.map((item) => (
              <Chip
                key={item.id}
                api={api}
                item={item}
                onOpen={() => {
                  setMore(false);
                  onOpenItem(item.id);
                }}
              />
            ))}
          </Popover>
        </>
      )}
    </div>
  );
}

function DraggableChip({ api, item, day, onOpen }: { api: BoardApi; item: Item; day: string; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `${item.id}|${day}` });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={isDragging ? "opacity-40" : ""}>
      <Chip api={api} item={item} onOpen={onOpen} />
    </div>
  );
}

function Chip({ api, item, onOpen, overlay }: { api: BoardApi; item: Item; onOpen?: () => void; overlay?: boolean }) {
  const group = api.groups.find((g) => g.id === item.group_id);
  return (
    <button
      type="button"
      onClick={onOpen}
      title={item.name}
      className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-xs font-medium hover:brightness-95 ${
        overlay ? "w-40 shadow-lg" : ""
      }`}
      style={{ background: colorVar(group?.color), color: onColor(group?.color ?? "slate") }}
    >
      {item.name}
    </button>
  );
}
