"use client";

import { ChevronDown, ChevronRight, Flag, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import { addDays, daysBetween, formatDate, formatRange, fromIso, isIsoDate, startOfWeek, todayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import type { Baseline, Column, Group, Item, Member } from "@/lib/types";
import { useConfirm } from "../ui/confirm";
import { Popover } from "../ui/popover";
import { useToast } from "../ui/toast";
import { asTimeline } from "./cells";
import type { BoardApi } from "./use-board";
import { assignees, AvatarStack, ColumnPicker, NeedsColumn, viewColumn, type ViewProps } from "./view-common";

const ZOOMS = [
  { id: "days", label: "Days", width: 36 },
  { id: "weeks", label: "Weeks", width: 14 },
  { id: "months", label: "Months", width: 5 },
] as const;
type Zoom = (typeof ZOOMS)[number]["id"];

// Width of the name column, set as --tl-name on the scroller: narrower on phones.
const NAME_WIDTH = "var(--tl-name, 280px)";
const ROW = 40;
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
const DOW = new Intl.DateTimeFormat("en-GB", { weekday: "narrow" });

type Range = { from: string; to: string };

function rangeOf(item: Item, column: Column): Range | null {
  const v = item.data[column.id];
  if (column.type === "date") return isIsoDate(v) ? { from: v, to: v } : null;
  return asTimeline(v);
}

/** Gantt-style view: a bar per item across its dates. Drag a bar to move it, its ends to resize. */
export function TimelineView({ api, items, members, onOpenItem }: ViewProps) {
  const { column, candidates, choose } = viewColumn(api, "timeline", ["timeline", "date"]);
  const [zoom, setZoom] = useState<Zoom>("days");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const scroller = useRef<HTMLDivElement>(null);
  const dayWidth = ZOOMS.find((z) => z.id === zoom)!.width;
  const today = todayIso();
  const baselines = useBaselines(api.board.id);
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const baseline = baselines.list.find((b) => b.id === baselineId) ?? null;

  // Visible span: everything with dates, plus room around today.
  const span = useMemo(() => {
    let from = addDays(today, -14);
    let to = addDays(today, 60);
    if (column) {
      for (const item of items) {
        const r = rangeOf(item, column);
        if (!r) continue;
        if (r.from < from) from = r.from;
        if (r.to > to) to = r.to;
      }
    }
    const start = startOfWeek(addDays(from, -7));
    const minDays = zoom === "months" ? 365 : zoom === "weeks" ? 140 : 70;
    const end = addDays(to, 14) > addDays(start, minDays) ? addDays(to, 14) : addDays(start, minDays);
    return { start, days: daysBetween(start, end) + 1 };
  }, [items, column, today, zoom]);

  // Open centred near today, and keep today in view when zoom changes.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, daysBetween(span.start, today) * dayWidth - 120);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!column) {
    return (
      <NeedsColumn
        title="Timeline needs dates"
        body="Each item becomes a bar from its start to its end date. Add a Timeline column to plan with ranges."
        action="Add a Timeline column"
        onAdd={() => choose(api.addColumn("timeline", "Timeline"))}
      />
    );
  }

  const width = span.days * dayWidth;
  const groups = api.groups.filter((g) => items.some((i) => i.group_id === g.id));
  const x = (iso: string) => daysBetween(span.start, iso) * dayWidth;

  // Where each visible item's row starts (below the scale), for the dependency arrows.
  const rowTops = new Map<string, number>();
  let y = 0;
  for (const g of groups) {
    y += ROW; // group header
    if (collapsed.has(g.id)) continue;
    for (const i of items) {
      if (i.group_id !== g.id) continue;
      rowTops.set(i.id, y);
      y += ROW;
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-4 px-4 md:px-8 py-3">
        <div className="flex rounded-md border border-line p-0.5 text-sm" role="group" aria-label="Zoom">
          {ZOOMS.map((z) => (
            <button
              key={z.id}
              type="button"
              aria-pressed={zoom === z.id}
              onClick={() => setZoom(z.id)}
              className={`rounded px-2.5 py-0.5 ${zoom === z.id ? "bg-ink text-paper" : "hover:bg-wash"}`}
            >
              {z.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            if (scroller.current) scroller.current.scrollLeft = Math.max(0, x(today) - 120);
          }}
          className="rounded-md border border-line px-3 py-1 text-sm hover:bg-wash"
        >
          Today
        </button>
        <BaselineControls
          api={api}
          column={column}
          baselines={baselines}
          selected={baseline}
          onSelect={setBaselineId}
          items={items}
        />
        <div className="ml-auto">
          <ColumnPicker label="Dates from" value={column.id} columns={candidates} onChange={choose} />
        </div>
      </div>

      <div ref={scroller} className="scroll-quiet relative min-h-0 flex-1 overflow-auto border-t border-line [--tl-name:150px] md:[--tl-name:220px] xl:[--tl-name:280px]">
        <div className="relative" style={{ width: `calc(${NAME_WIDTH} + ${width}px)` }}>
          <Scale start={span.start} days={span.days} dayWidth={dayWidth} zoom={zoom} today={today} />

          {/* today line */}
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-oxblood"
            style={{ left: `calc(${NAME_WIDTH} + ${x(today) + dayWidth / 2}px)` }}
            aria-hidden
          />

          {groups.map((g) => (
            <GroupRows
              key={g.id}
              api={api}
              group={g}
              items={items.filter((i) => i.group_id === g.id)}
              column={column}
              members={members}
              collapsed={collapsed.has(g.id)}
              onToggle={() =>
                setCollapsed((s) => {
                  const n = new Set(s);
                  if (n.has(g.id)) n.delete(g.id);
                  else n.add(g.id);
                  return n;
                })
              }
              spanStart={span.start}
              dayWidth={dayWidth}
              width={width}
              onOpenItem={onOpenItem}
              baseline={baseline}
            />
          ))}
          {groups.length === 0 && <p className="sticky left-0 px-8 py-12 text-grey">No items to show.</p>}
          <DependencyArrows
            api={api}
            column={column}
            rows={rowTops}
            top={zoom === "months" ? 29 : 51}
            x={x}
            dayWidth={dayWidth}
            width={width}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * An arrow from the end of each item to the start of each item waiting on it.
 * Red when the waiting item is planned to start before the other one ends.
 */
function DependencyArrows({
  api,
  column,
  rows,
  top,
  x,
  dayWidth,
  width,
}: {
  api: BoardApi;
  column: Column;
  rows: Map<string, number>;
  top: number;
  x: (iso: string) => number;
  dayWidth: number;
  width: number;
}) {
  const byId = new Map(api.items.map((i) => [i.id, i]));
  const arrows = api.dependencies.flatMap((d) => {
    const before = byId.get(d.depends_on);
    const after = byId.get(d.item_id);
    const y1 = rows.get(d.depends_on);
    const y2 = rows.get(d.item_id);
    if (!before || !after || y1 === undefined || y2 === undefined) return [];
    const a = rangeOf(before, column);
    const b = rangeOf(after, column);
    if (!a || !b) return [];
    const x1 = x(a.to) + dayWidth;
    const x2 = x(b.from);
    const mid = ROW / 2;
    const turn = Math.max(x1 + 8, Math.min(x2 - 8, x1 + 16));
    // Forwards: across, down, across. Backwards (a clash): loop round between the rows.
    const path =
      x2 - 8 >= x1 + 8
        ? `M${x1},${y1 + mid} H${turn} V${y2 + mid} H${x2 - 2}`
        : `M${x1},${y1 + mid} h8 V${y2 > y1 ? y2 : y2 + ROW} H${x2 - 10} V${y2 + mid} H${x2 - 2}`;
    return [{ key: `${d.item_id}:${d.depends_on}`, path, clash: b.from <= a.to, label: `${after.name} waits on ${before.name}` }];
  });
  if (arrows.length === 0) return null;

  return (
    <svg
      className="pointer-events-none absolute z-[5] overflow-visible"
      style={{ left: NAME_WIDTH, top }}
      width={width}
      height={1}
      aria-hidden
    >
      <defs>
        <marker id="dep-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" fill="var(--grey)" />
        </marker>
        <marker id="dep-arrow-clash" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" fill="var(--label-oxblood)" />
        </marker>
      </defs>
      {arrows.map((a) => (
        <path
          key={a.key}
          d={a.path}
          fill="none"
          stroke={a.clash ? "var(--label-oxblood)" : "var(--grey)"}
          strokeWidth={1.5}
          strokeDasharray={a.clash ? "4 3" : undefined}
          markerEnd={`url(#${a.clash ? "dep-arrow-clash" : "dep-arrow"})`}
        >
          <title>{a.label}</title>
        </path>
      ))}
    </svg>
  );
}

function Scale({ start, days, dayWidth, zoom, today }: { start: string; days: number; dayWidth: number; zoom: Zoom; today: string }) {
  const months: { label: string; left: number; width: number }[] = [];
  for (let i = 0; i < days; ) {
    const d = fromIso(addDays(start, i));
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const len = Math.min(daysInMonth - d.getDate() + 1, days - i);
    months.push({ label: MONTH.format(d), left: i * dayWidth, width: len * dayWidth });
    i += len;
  }
  const ticks = Array.from({ length: days }, (_, i) => addDays(start, i)).filter((iso, i) =>
    zoom === "days" ? true : zoom === "weeks" ? i % 7 === 0 : false,
  );

  return (
    <div className="sticky top-0 z-20 flex border-b border-line bg-paper text-xs text-grey">
      <div className="sticky left-0 z-10 shrink-0 border-r border-line bg-paper" style={{ width: NAME_WIDTH }} />
      <div className="relative" style={{ width: days * dayWidth, height: zoom === "months" ? 28 : 50 }}>
        {months.map((m) => (
          <div
            key={m.left}
            className="absolute top-0 h-7 truncate border-l border-line px-2 py-1.5 font-medium text-ink"
            style={{ left: m.left, width: m.width }}
          >
            {m.label}
          </div>
        ))}
        {ticks.map((iso) => {
          const d = fromIso(iso);
          const weekend = d.getDay() === 0 || d.getDay() === 6;
          return (
            <div
              key={iso}
              className={`absolute top-7 flex h-[22px] items-center justify-center border-l border-line ${
                iso === today ? "font-semibold text-oxblood" : weekend ? "text-soft" : ""
              }`}
              style={{ left: daysBetween(start, iso) * dayWidth, width: zoom === "days" ? dayWidth : dayWidth * 7 }}
            >
              {zoom === "days" ? `${DOW.format(d)} ${d.getDate()}` : d.getDate()}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GroupRows({
  api,
  group,
  items,
  column,
  members,
  collapsed,
  onToggle,
  spanStart,
  dayWidth,
  width,
  onOpenItem,
  baseline,
}: {
  api: BoardApi;
  group: Group;
  items: Item[];
  column: Column;
  members: Member[];
  collapsed: boolean;
  onToggle: () => void;
  spanStart: string;
  dayWidth: number;
  width: number;
  onOpenItem: (id: string) => void;
  baseline: Baseline | null;
}) {
  const color = colorVar(group.color);
  return (
    <div role="rowgroup" aria-label={group.title}>
      <div className="flex border-b border-line bg-cream" style={{ height: ROW }}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-line bg-cream px-3 text-left font-medium"
          style={{ width: NAME_WIDTH, color }}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
          <span className="truncate">{group.title}</span>
          <span className="ml-1 text-xs font-normal text-grey">{items.length}</span>
        </button>
        <div style={{ width }} />
      </div>
      {!collapsed &&
        items.map((item) => (
          <Row
            key={item.id}
            api={api}
            item={item}
            column={column}
            members={members}
            color={group.color}
            spanStart={spanStart}
            dayWidth={dayWidth}
            width={width}
            onOpen={() => onOpenItem(item.id)}
            planned={baseline ? (baseline.ranges[item.id] ?? null) : undefined}
          />
        ))}
    </div>
  );
}

type DragState = { mode: "move" | "start" | "end"; startX: number; original: Range; preview: Range; moved: boolean };

function Row({
  api,
  item,
  column,
  members,
  color,
  spanStart,
  dayWidth,
  width,
  onOpen,
  planned,
}: {
  api: BoardApi;
  item: Item;
  column: Column;
  members: Member[];
  color: string;
  spanStart: string;
  dayWidth: number;
  width: number;
  onOpen: () => void;
  /** The baseline's dates: undefined with no baseline shown, null if the item wasn't in it. */
  planned?: Range | null;
}) {
  const saved = rangeOf(item, column);
  const [drag, setDrag] = useState<DragState | null>(null);
  const range = drag?.preview ?? saved;
  const canResize = column.type === "timeline";
  const people = assignees(item, api.columns, members);

  function begin(e: React.PointerEvent, mode: DragState["mode"]) {
    if (!saved || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const state: DragState = { mode, startX: e.clientX, original: saved, preview: saved, moved: false };
    setDrag(state);
    let latest = state;
    const onMove = (ev: PointerEvent) => {
      const delta = Math.round((ev.clientX - state.startX) / dayWidth);
      const o = state.original;
      let preview: Range;
      if (mode === "move") preview = { from: addDays(o.from, delta), to: addDays(o.to, delta) };
      else if (mode === "start") preview = { from: addDays(o.from, Math.min(delta, daysBetween(o.from, o.to))), to: o.to };
      else preview = { from: o.from, to: addDays(o.to, Math.max(delta, -daysBetween(o.from, o.to))) };
      latest = { ...state, preview, moved: latest.moved || Math.abs(ev.clientX - state.startX) > 3 };
      setDrag(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDrag(null);
      if (!latest.moved) {
        onOpen();
        return;
      }
      const p = latest.preview;
      if (p.from === state.original.from && p.to === state.original.to) return;
      void api.setValue(item.id, column.id, column.type === "date" ? p.from : p);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // Click on an empty row to give the item dates there.
  function place(e: React.MouseEvent<HTMLDivElement>) {
    if (saved) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const day = addDays(spanStart, Math.floor((e.clientX - rect.left) / dayWidth));
    void api.setValue(item.id, column.id, column.type === "date" ? day : { from: day, to: addDays(day, 2) });
  }

  const left = range ? daysBetween(spanStart, range.from) * dayWidth : 0;
  const barWidth = range ? (daysBetween(range.from, range.to) + 1) * dayWidth : 0;
  const labelInside = barWidth > 120;
  const slip = planned && saved ? daysBetween(planned.to, saved.to) : 0;
  const slipText = slip > 0 ? `${slip} ${slip === 1 ? "day" : "days"} later than the baseline` : slip < 0 ? `${-slip} ${slip === -1 ? "day" : "days"} earlier than the baseline` : "";

  return (
    <div className="group/tr flex border-b border-line bg-paper hover:bg-wash/60" style={{ height: ROW }}>
      <button
        type="button"
        onClick={onOpen}
        className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-line bg-paper pl-4 pr-2 text-left text-sm group-hover/tr:bg-wash md:pl-8 md:pr-3"
        style={{ width: NAME_WIDTH, boxShadow: `inset 4px 0 0 ${colorVar(color)}` }}
      >
        <span className="min-w-0 flex-1 truncate">{item.name}</span>
        {slip !== 0 && (
          <span
            className={`shrink-0 rounded px-1 text-[11px] font-medium tabular-nums ${slip > 0 ? "bg-oxblood/10 text-oxblood" : "bg-wash text-grey"}`}
            title={slipText}
          >
            {slip > 0 ? `+${slip}d` : `${slip}d`}
            <span className="sr-only">: {slipText}</span>
          </span>
        )}
        {planned === null && saved && <span className="shrink-0 rounded bg-wash px-1 text-[11px] text-grey" title="Not in the baseline">New</span>}
        <span className="hidden md:contents">
          <AvatarStack people={people} size={22} />
        </span>
      </button>
      <div
        className={`relative ${saved ? "" : "cursor-copy"}`}
        style={{ width }}
        onClick={place}
        title={saved ? undefined : "Click to set dates"}
      >
        {planned && (
          <div
            className="pointer-events-none absolute h-1.5 rounded-full border border-ink/40 bg-ink/15"
            style={{
              top: 31,
              left: daysBetween(spanStart, planned.from) * dayWidth,
              width: Math.max((daysBetween(planned.from, planned.to) + 1) * dayWidth, 6),
            }}
            title={`Baseline: ${formatRange(planned.from, planned.to)}`}
            aria-hidden
          />
        )}
        {range && (
          <div
            role="button"
            tabIndex={0}
            aria-label={`${item.name}: ${formatRange(range.from, range.to)}${slipText ? `, ${slipText}` : ""}`}
            onPointerDown={(e) => begin(e, "move")}
            onKeyDown={(e) => e.key === "Enter" && onOpen()}
            className={`absolute ${planned ? "top-1 h-6" : "top-1.5 h-7"} flex cursor-grab items-center rounded-full text-xs font-medium ${
              drag ? "cursor-grabbing shadow-lg ring-2 ring-ink/30" : ""
            }`}
            style={{ left, width: Math.max(barWidth, 8), background: colorVar(color), color: onColor(color) }}
          >
            {canResize && (
              <span
                onPointerDown={(e) => begin(e, "start")}
                className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-full hover:bg-black/15"
                aria-hidden
              />
            )}
            {labelInside && <span className="truncate px-3">{item.name}</span>}
            {canResize && (
              <span
                onPointerDown={(e) => begin(e, "end")}
                className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-full hover:bg-black/15"
                aria-hidden
              />
            )}
            {!labelInside && (
              <span className="pointer-events-none absolute left-full ml-2 whitespace-nowrap text-ink">
                {item.name} <span className="font-normal text-grey">{formatRange(range.from, range.to)}</span>
              </span>
            )}
          </div>
        )}
        {drag && range && (
          <span
            className="pointer-events-none absolute -top-0.5 z-20 -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[11px] text-paper"
            style={{ left: left + barWidth / 2 }}
          >
            {formatRange(range.from, range.to)}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------- Baselines ----------------

function useBaselines(boardId: string) {
  const [list, setList] = useState<Baseline[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void createClient()
      .from("board_baselines")
      .select("*")
      .eq("board_id", boardId)
      .order("created_at", { ascending: false })
      .then(({ data }) => live && setList((data as Baseline[] | null) ?? []));
    return () => {
      live = false;
    };
  }, [boardId, version]);
  return { list, setList, reload: () => setVersion((v) => v + 1) };
}

/** Save the board's dates as a baseline, and pick one to compare against. */
function BaselineControls({
  api,
  column,
  baselines,
  selected,
  onSelect,
  items,
}: {
  api: BoardApi;
  column: Column;
  baselines: ReturnType<typeof useBaselines>;
  selected: Baseline | null;
  onSelect: (id: string | null) => void;
  items: Item[];
}) {
  const toast = useToast();
  const ask = useConfirm();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  // How many of the shown items now finish later than planned.
  const late = selected
    ? items.filter((i) => {
        const p = selected.ranges[i.id];
        const r = rangeOf(i, column);
        return p && r && r.to > p.to;
      }).length
    : 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ranges: Record<string, Range> = {};
    for (const item of api.items) {
      const r = rangeOf(item, column);
      if (r) ranges[item.id] = r;
    }
    if (Object.keys(ranges).length === 0) {
      toast(`Give some items dates in ${column.title} first.`);
      return;
    }
    setSaving(true);
    const { data, error } = await createClient()
      .from("board_baselines")
      .insert({ board_id: api.board.id, column_id: column.id, name: name.trim() || `Baseline ${formatDate(todayIso())}`, ranges })
      .select("*")
      .single();
    setSaving(false);
    if (error) {
      toast(error.message.includes("row-level security") ? "A board can keep up to 20 baselines. Delete one first." : `Couldn't save: ${error.message}`);
      return;
    }
    baselines.setList((l) => [data as Baseline, ...l]);
    onSelect(data.id);
    setOpen(false);
    setName("");
  }

  async function remove() {
    if (!selected) return;
    if (!(await ask({ title: `Delete “${selected.name}”?`, message: "The board's dates stay as they are." }))) return;
    const { error } = await createClient().from("board_baselines").delete().eq("id", selected.id);
    if (error) {
      toast(`Couldn't delete: ${error.message}`);
      return;
    }
    onSelect(null);
    baselines.reload();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {baselines.list.length > 0 && (
        <label className="flex items-center gap-2 text-grey">
          Compare with
          <select
            value={selected?.id ?? ""}
            onChange={(e) => onSelect(e.target.value || null)}
            className="h-8 rounded-md border border-line bg-paper px-2 text-sm text-ink outline-none focus:border-ink"
          >
            <option value="">No baseline</option>
            {baselines.list.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && (
        <>
          <span className={late ? "text-oxblood" : "text-grey"} role="status">
            {late ? `${late} running late` : "On plan"}
          </span>
          {!api.readOnly && (
            <button type="button" onClick={() => void remove()} aria-label="Delete this baseline" className="rounded p-1 text-grey hover:bg-wash hover:text-ink">
              <Trash2 size={14} />
            </button>
          )}
        </>
      )}
      {!api.readOnly && (
        <>
          <button
            ref={anchor}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1 hover:bg-wash"
          >
            <Flag size={14} /> Save baseline
          </button>
          <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-72 p-3">
            <form onSubmit={(e) => void save(e)}>
              <p className="text-sm text-grey">Keep today&apos;s dates so you can see later how the plan moved.</p>
              <label className="mt-2 block text-sm">
                Name
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder={`Baseline ${formatDate(todayIso())}`}
                  className="mt-1 h-9 w-full rounded-md border border-line bg-paper px-2 outline-none focus:border-ink"
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="mt-3 w-full rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
              >
                Save baseline
              </button>
            </form>
          </Popover>
        </>
      )}
    </div>
  );
}
