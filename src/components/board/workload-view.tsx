"use client";

import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { addDays, daysBetween, formatDate, formatRange, fromIso, isIsoDate, startOfWeek, todayIso } from "@/lib/dates";
import type { Column, Item, Member, WorkloadSettings } from "@/lib/types";
import { asPeople, DONE_RE } from "@/lib/values";
import { Avatar } from "../ui/avatar";
import { asTimeline } from "./cells";
import { ColumnPicker, NeedsColumn, type ViewProps } from "./view-common";
import { HelpLink } from "@/components/help/help-link";

const WEEKS = 8;
const UNASSIGNED = "__nobody";

type Range = { from: string; to: string };
type Share = { item: Item; amount: number };
type Cell = { load: number; shares: Share[] };

function rangeOf(item: Item, column: Column): Range | null {
  const v = item.data[column.id];
  if (column.type === "date") return isIsoDate(v) ? { from: v, to: v } : null;
  return asTimeline(v);
}

/** Working days (Mon–Fri) in a range; a range that only covers a weekend counts every day. */
function workDays(r: Range) {
  const days: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) days.push(d);
  const weekdays = days.filter((d) => {
    const dow = fromIso(d).getDay();
    return dow !== 0 && dow !== 6;
  });
  return weekdays.length ? weekdays : days;
}

function isDone(item: Item, columns: Column[]) {
  return columns.some((c) => {
    if (c.type !== "status") return false;
    const label = c.settings.labels?.find((l) => l.id === item.data[c.id]);
    return label ? DONE_RE.test(label.text) : false;
  });
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * Who has how much on, week by week. Each item's weight (1, or a Numbers column such as hours)
 * is spread over its working days, and every assignee carries all of it.
 */
export function WorkloadView({ api, items, members, onOpenItem }: ViewProps) {
  const settings: WorkloadSettings = api.board.view_settings.workload ?? {};
  const dateColumns = api.columns.filter((c) => c.type === "date" || c.type === "timeline");
  const personColumns = api.columns.filter((c) => c.type === "person");
  const numberColumns = api.columns.filter((c) => c.type === "number");
  const dateColumn = dateColumns.find((c) => c.id === settings.column) ?? dateColumns[0];
  const personColumn = personColumns.find((c) => c.id === settings.person) ?? personColumns[0];
  const effortColumn = numberColumns.find((c) => c.id === settings.effort);
  const capacity = settings.capacity ?? (effortColumn ? 40 : 5);
  const unit = effortColumn ? effortColumn.settings.unit?.trim() || effortColumn.title.toLowerCase() : "items";

  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<{ person: string; week: number } | null>(null);
  const firstWeek = addDays(startOfWeek(todayIso()), offset * 7);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(firstWeek, i * 7));
  const thisWeek = startOfWeek(todayIso());

  function save(patch: Partial<WorkloadSettings>) {
    api.updateBoard({ view_settings: { ...api.board.view_settings, workload: { ...settings, ...patch } } });
  }

  const { rows, skipped } = computeLoad(items, api.columns, dateColumn, personColumn, effortColumn, firstWeek);


  if (!dateColumn) {
    return (
      <NeedsColumn
        title="Workload needs dates"
        body="Each item's work is spread over its dates. Add a Timeline column to give items a start and an end."
        action="Add a Timeline column"
        onAdd={() => save({ column: api.addColumn("timeline", "Timeline") })}
      />
    );
  }
  if (!personColumn) {
    return (
      <NeedsColumn
        title="Workload needs people"
        body="Workload shows each person's load week by week. Add a People column to assign items."
        action="Add a People column"
        onAdd={() => save({ person: api.addColumn("person", "Owner") })}
      />
    );
  }

  // Everyone with work in these weeks, by name; anything unassigned last.
  const people = [...rows.keys()]
    .filter((id) => id !== UNASSIGNED)
    .map((id) => members.find((m) => m.id === id) ?? ({ id, full_name: "Former member", email: "", avatar_color: "slate" } as Member))
    .sort((a, b) => (a.full_name || a.email || "").localeCompare(b.full_name || b.email || ""));
  const order: { id: string; member: Member | null }[] = [
    ...people.map((m) => ({ id: m.id, member: m })),
    ...(rows.has(UNASSIGNED) ? [{ id: UNASSIGNED, member: null }] : []),
  ];
  const selected = open ? rows.get(open.person)?.[open.week] : undefined;
  const selectedName = open
    ? open.person === UNASSIGNED
      ? "Unassigned"
      : (members.find((m) => m.id === open.person)?.full_name ?? "Someone")
    : "";

  const field = "h-8 rounded-md border border-line bg-paper px-2 text-sm text-ink outline-none focus:border-ink disabled:opacity-60";

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-8 py-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setOffset((o) => o - WEEKS)} aria-label="Earlier weeks" className="rounded-md border border-line p-1 hover:bg-wash">
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={() => setOffset(0)} className="rounded-md border border-line px-3 py-1 text-sm hover:bg-wash">
            This week
          </button>
          <button type="button" onClick={() => setOffset((o) => o + WEEKS)} aria-label="Later weeks" className="rounded-md border border-line p-1 hover:bg-wash">
            <ChevronRight size={16} />
          </button>
        </div>
        <ColumnPicker label="Dates from" value={dateColumn.id} columns={dateColumns} onChange={(id) => save({ column: id })} />
        <ColumnPicker label="People from" value={personColumn.id} columns={personColumns} onChange={(id) => save({ person: id })} />
        <label className="flex items-center gap-2 text-sm text-grey">
          Measure
          <select
            value={effortColumn?.id ?? ""}
            disabled={api.readOnly}
            onChange={(e) => save({ effort: e.target.value || undefined, capacity: undefined })}
            className={field}
          >
            <option value="">Number of items</option>
            {numberColumns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-grey">
          Capacity
          <input
            key={capacity}
            type="number"
            min={1}
            max={10000}
            defaultValue={capacity}
            disabled={api.readOnly}
            onBlur={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n > 0 && n !== capacity) save({ capacity: Math.min(10000, n) });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${field} w-20`}
            aria-label={`Capacity: ${unit} per person per week`}
          />
          <span>{unit} a week</span>
        </label>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-auto border-t border-line px-4 md:px-8 pb-10 pt-4">
        {order.length === 0 ? (
          <div className="mx-auto mt-16 max-w-md text-center">
            <p className="font-serif text-2xl">Nothing planned in these weeks</p>
            <p className="mt-2 text-sm text-grey">
              Give items dates in {dateColumn.title} and assign them in {personColumn.title} to see who has what on.
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
            <caption className="sr-only">
              Workload in {unit} per person per week, against a capacity of {capacity}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-52 bg-cream pb-2 text-left font-medium text-grey">
                  Person
                </th>
                {weeks.map((w) => (
                  <th key={w} scope="col" className={`pb-2 text-left font-medium ${w === thisWeek ? "text-oxblood" : "text-grey"}`}>
                    {w === thisWeek ? "This week" : `w/c ${formatDate(w)}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {order.map(({ id, member }) => (
                <tr key={id}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-line bg-cream py-2 pr-3 text-left font-normal">
                    <span className="flex items-center gap-2">
                      {member ? <Avatar member={member} size={26} /> : <span className="h-[26px] w-[26px] rounded-full border border-dashed border-grey" />}
                      <span className="truncate">{member ? member.full_name || member.email : "Unassigned"}</span>
                    </span>
                  </th>
                  {rows.get(id)!.map((cell, w) => {
                    const over = id !== UNASSIGNED && cell.load > capacity + 1e-9;
                    const ratio = Math.min(cell.load / capacity, 1);
                    const isOpen = open?.person === id && open.week === w;
                    return (
                      <td key={w} className="border-t border-line p-1">
                        {cell.shares.length === 0 ? (
                          <span className="block h-11 rounded-md" aria-hidden />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setOpen(isOpen ? null : { person: id, week: w })}
                            aria-expanded={isOpen}
                            aria-label={`${member ? member.full_name || member.email : "Unassigned"}, week of ${formatDate(weeks[w])}: ${fmt(cell.load)} of ${capacity} ${unit}${over ? ", over capacity" : ""}`}
                            className={`flex h-11 w-full flex-col justify-between rounded-md border px-2 py-1.5 text-left ${
                              isOpen ? "border-ink" : "border-line hover:border-ink"
                            } bg-paper`}
                          >
                            <span className="flex items-center gap-1 text-xs">
                              {over && <TriangleAlert size={12} className="text-oxblood" aria-hidden />}
                              <span className="font-medium tabular-nums">{fmt(cell.load)}</span>
                              <span className="text-grey">/ {capacity}</span>
                              {over && <span className="ml-auto text-oxblood">Over</span>}
                            </span>
                            <span className="block h-1 w-full overflow-hidden rounded-full bg-wash" aria-hidden>
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: `${Math.max(ratio * 100, 4)}%`,
                                  background: over ? "var(--label-oxblood)" : id === UNASSIGNED ? "var(--grey)" : "var(--label-sage)",
                                }}
                              />
                            </span>
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {open && selected && (
          <section aria-label="Items in this week" className="mt-5 max-w-xl rounded-lg border border-line bg-paper p-4">
            <h3 className="font-medium">
              {selectedName} · week of {formatDate(weeks[open.week])}
            </h3>
            <ul className="mt-2 divide-y divide-line">
              {selected.shares
                .slice()
                .sort((a, b) => b.amount - a.amount)
                .map(({ item, amount }) => {
                  const r = rangeOf(item, dateColumn);
                  return (
                    <li key={item.id}>
                      <button type="button" onClick={() => onOpenItem(item.id)} className="flex w-full items-center gap-3 py-2 text-left text-sm hover:underline hover:underline-offset-2">
                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                        {r && <span className="shrink-0 text-grey">{formatRange(r.from, r.to)}</span>}
                        <span className="w-14 shrink-0 text-right tabular-nums">{fmt(amount)}</span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        <p className="mt-4 text-xs text-grey">
          Work is spread over each item&apos;s weekdays; everyone assigned carries all of it.{" "}
          <HelpLink article="workload" className="text-xs" />
          {skipped > 0 && ` ${skipped} done ${skipped === 1 ? "item is" : "items are"} left out.`}
        </p>
      </div>
    </div>
  );
}

function computeLoad(
  items: Item[],
  columns: Column[],
  dateColumn: Column | undefined,
  personColumn: Column | undefined,
  effortColumn: Column | undefined,
  firstWeek: string,
) {
  const grid = new Map<string, Cell[]>();
  let skipped = 0;
  if (!dateColumn || !personColumn) return { rows: grid, skipped };
  const end = addDays(firstWeek, WEEKS * 7 - 1);
  for (const item of items) {
    const r = rangeOf(item, dateColumn);
    if (!r || r.to < firstWeek || r.from > end || daysBetween(r.from, r.to) > 3660) continue;
    if (isDone(item, columns)) {
      skipped++;
      continue;
    }
    const raw = effortColumn ? Number(item.data[effortColumn.id]) : 1;
    const weight = Number.isFinite(raw) ? raw : 0;
    if (weight <= 0) continue;
    const days = workDays(r);
    const perDay = weight / days.length;
    const byWeek = new Map<number, number>();
    for (const d of days) {
      const w = Math.floor(daysBetween(firstWeek, d) / 7); // whole days, so clock changes don't shift weeks
      if (w >= 0 && w < WEEKS) byWeek.set(w, (byWeek.get(w) ?? 0) + perDay);
    }
    const people = asPeople(item.data[personColumn.id]);
    for (const person of people.length ? people : [UNASSIGNED]) {
      if (!grid.has(person)) grid.set(person, Array.from({ length: WEEKS }, () => ({ load: 0, shares: [] })));
      const cells = grid.get(person)!;
      for (const [w, amount] of byWeek) {
        cells[w].load += amount;
        cells[w].shares.push({ item, amount });
      }
    }
  }
  return { rows: grid, skipped };
}
