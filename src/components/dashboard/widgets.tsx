"use client";

import { AlertTriangle, CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import type { DashboardData } from "@/lib/data";
import { addDays, formatDate, isIsoDate, todayIso } from "@/lib/dates";
import { BY_GROUP, type Column, type Item, type Widget } from "@/lib/types";
import { asPeople } from "@/lib/values";
import { asTimeline, formatNumber } from "../board/cells";

type Source = DashboardData["boards"][number] & { column?: Column; byGroup: boolean };

/** The boards a widget reads, each with the column chosen for it. */
export function sourcesOf(widget: Widget, data: DashboardData): Source[] {
  return data.boards
    .filter((b) => widget.boards.includes(b.board.id))
    .map((b) => {
      const id = widget.columns[b.board.id];
      return { ...b, column: b.columns.find((c) => c.id === id), byGroup: id === BY_GROUP };
    });
}

// ---------------- Calculations ----------------

/** color: the mark's fill; ink: text that reads on top of that fill. */
export type Slice = { key: string; name: string; color: string; ink: string; count: number };

const EMPTY_COLOR = "var(--soft)";

/** Items counted per status label, person or group, across the widget's boards. */
export function breakdown(widget: Widget, data: DashboardData): Slice[] {
  const slices = new Map<string, Slice>();
  const order: string[] = [];
  const add = (key: string, name: string, colorKey: string | null, n = 1) => {
    const s = slices.get(key);
    if (s) s.count += n;
    else {
      slices.set(key, {
        key,
        name,
        color: colorKey ? colorVar(colorKey) : EMPTY_COLOR,
        ink: colorKey ? onColor(colorKey) : "var(--ink)",
        count: n,
      });
      order.push(key);
    }
  };
  let kind: "status" | "person" | "group" | null = null;

  for (const src of sourcesOf(widget, data)) {
    if (src.byGroup) {
      kind ??= "group";
      for (const g of src.groups) add(`g:${g.title.toLowerCase()}`, g.title, g.color, 0);
      for (const it of src.items) {
        const g = src.groups.find((x) => x.id === it.group_id);
        if (g) add(`g:${g.title.toLowerCase()}`, g.title, g.color);
      }
      continue;
    }
    const col = src.column;
    if (!col) continue;
    if (col.type === "status") {
      kind ??= "status";
      const labels = col.settings.labels ?? [];
      for (const l of labels) add(`s:${l.text.toLowerCase()}`, l.text || "(blank)", l.color, 0);
      for (const it of src.items) {
        const l = labels.find((x) => x.id === it.data[col.id]);
        if (l) add(`s:${l.text.toLowerCase()}`, l.text || "(blank)", l.color);
        else add("empty", "No status", null);
      }
    } else if (col.type === "person") {
      kind ??= "person";
      for (const it of src.items) {
        const ids = asPeople(it.data[col.id]);
        if (!ids.length) add("empty", "Unassigned", null);
        for (const id of ids) {
          const m = data.members.find((x) => x.id === id);
          add(`p:${id}`, m?.full_name || m?.email || "Former member", "slate");
        }
      }
    }
  }

  const list = order.map((k) => slices.get(k)!).filter((s) => s.count > 0);
  // Status labels keep the board's own order; people and groups read best largest first.
  if (kind === "person") list.sort((a, b) => (a.key === "empty" ? 1 : b.key === "empty" ? -1 : b.count - a.count));
  else list.sort((a, b) => (a.key === "empty" ? 1 : 0) - (b.key === "empty" ? 1 : 0));
  return list;
}

export function numberValue(widget: Widget, data: DashboardData): number | null {
  const sources = sourcesOf(widget, data);
  if (!widget.agg || widget.agg === "count") return sources.reduce((n, s) => n + s.items.length, 0);
  const values = sources.flatMap((s) =>
    s.column?.type === "number" ? s.items.map((i) => i.data[s.column!.id]).filter((v): v is number => typeof v === "number") : [],
  );
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return widget.agg === "sum" ? sum : sum / values.length;
}

const DONE = /\b(done|complete|completed|closed|finished|shipped|resolved)\b/i;

/** Is the item finished, judging by any status column's label? */
function isDone(item: Item, columns: Column[]) {
  return columns.some((c) => {
    if (c.type !== "status") return false;
    const l = c.settings.labels?.find((x) => x.id === item.data[c.id]);
    return Boolean(l && DONE.test(l.text));
  });
}

export type Deadline = { item: Item; boardId: string; boardName: string; due: string; overdue: boolean };

/** Unfinished items that are overdue or due in the next 7 days, soonest first. */
export function deadlines(widget: Widget, data: DashboardData): Deadline[] {
  const today = todayIso();
  const horizon = addDays(today, 7);
  const out: Deadline[] = [];
  for (const src of sourcesOf(widget, data)) {
    const col = src.column;
    if (!col || (col.type !== "date" && col.type !== "timeline")) continue;
    for (const it of src.items) {
      const raw = it.data[col.id];
      const due = col.type === "date" ? (isIsoDate(raw) ? raw : null) : (asTimeline(raw)?.to ?? null);
      if (!due || due > horizon || isDone(it, src.columns)) continue;
      out.push({ item: it, boardId: src.board.id, boardName: src.board.name, due, overdue: due < today });
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

// ---------------- Renderers ----------------

const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

export function StatTile({ widget, data }: { widget: Widget; data: DashboardData }) {
  const value = numberValue(widget, data);
  const unit = sourcesOf(widget, data).find((s) => s.column?.settings.unit)?.column?.settings.unit;
  const sources = sourcesOf(widget, data);
  const label =
    !widget.agg || widget.agg === "count"
      ? "items"
      : `${widget.agg === "sum" ? "total" : "average"} ${sources.find((s) => s.column)?.column?.title ?? ""}`.trim();
  return (
    <div className="flex h-full flex-col justify-center py-2">
      <p className="text-5xl font-semibold leading-none tracking-tight" title={value === null ? undefined : full.format(value)}>
        {value === null ? "–" : `${unit ?? ""}${Math.abs(value) >= 10000 ? compact.format(value) : full.format(value)}`}
      </p>
      <p className="mt-2 text-sm text-grey">{value === null ? "No numbers to add up yet" : label}</p>
    </div>
  );
}

/** One horizontal bar per category, value at the tip; hover or focus for the share. */
export function BarList({ slices, empty }: { slices: Slice[]; empty: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((n, s) => n + s.count, 0);
  const max = Math.max(1, ...slices.map((s) => s.count));
  if (!slices.length) return <p className="py-6 text-center text-sm text-grey">{empty}</p>;
  return (
    <ul className="space-y-2.5" role="list">
      {slices.map((s) => {
        const share = Math.round((s.count / total) * 100);
        return (
          <li
            key={s.key}
            tabIndex={0}
            onPointerEnter={() => setHover(s.key)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(s.key)}
            onBlur={() => setHover(null)}
            aria-label={`${s.name}: ${s.count} (${share}%)`}
            className="relative grid grid-cols-[minmax(6rem,9rem)_1fr] items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden />
              <span className="truncate" title={s.name}>
                {s.name}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span
                className="h-4 rounded-r-[4px] transition-[filter]"
                style={{
                  width: `${Math.max(2, (s.count / max) * 85)}%`,
                  background: s.color,
                  filter: hover === s.key ? "brightness(1.08)" : undefined,
                }}
                aria-hidden
              />
              <span className="text-sm tabular-nums">{s.count}</span>
            </span>
            {hover === s.key && (
              <span className="pointer-events-none absolute -top-9 left-36 z-10 rounded-md bg-black px-2.5 py-1 text-xs text-cream shadow-lg">
                <strong className="font-semibold">{s.count}</strong> · {share}% · {s.name}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One whole split into its parts: a tall segmented bar with a legend. */
export function Battery({ slices }: { slices: Slice[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((n, s) => n + s.count, 0);
  if (!total) return <p className="py-6 text-center text-sm text-grey">No items to measure yet.</p>;
  const done = slices.filter((s) => DONE.test(s.name)).reduce((n, s) => n + s.count, 0);
  const hovered = slices.find((s) => s.key === hover);
  return (
    <div>
      <p className="mb-3 text-sm text-grey">
        <span className="text-2xl font-semibold text-ink">{Math.round((done / total) * 100)}%</span> done · {total} items
      </p>
      <div
        className="flex h-7 gap-[2px]"
        role="img"
        aria-label={slices.map((s) => `${s.name}: ${s.count} (${Math.round((s.count / total) * 100)}%)`).join(", ")}
      >
        {slices.map((s) => {
          const share = (s.count / total) * 100;
          return (
            <span
              key={s.key}
              tabIndex={0}
              onPointerEnter={() => setHover(s.key)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(s.key)}
              onBlur={() => setHover(null)}
              aria-label={`${s.name}: ${s.count}, ${Math.round(share)}%`}
              className="flex items-center overflow-hidden rounded-[4px] px-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ink"
              style={{
                flexGrow: s.count,
                flexBasis: 0,
                background: s.color,
                color: s.ink,
              }}
            >
              {/* Only print the share where it fits comfortably. */}
              {share >= 12 ? `${Math.round(share)}%` : ""}
            </span>
          );
        })}
      </div>
      <p className="mt-2 h-4 text-xs text-grey" aria-live="polite">
        {hovered ? (
          <>
            <strong className="font-semibold text-ink">{hovered.count}</strong> · {Math.round((hovered.count / total) * 100)}% ·{" "}
            {hovered.name}
          </>
        ) : null}
      </p>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SliceTable({ slices, label }: { slices: Slice[]; label: string }) {
  const total = slices.reduce((n, s) => n + s.count, 0);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line text-left text-xs text-grey">
          <th className="py-1.5 font-medium">{label}</th>
          <th className="py-1.5 text-right font-medium">Items</th>
          <th className="py-1.5 text-right font-medium">Share</th>
        </tr>
      </thead>
      <tbody>
        {slices.map((s) => (
          <tr key={s.key} className="border-b border-line/60">
            <td className="py-1.5">{s.name}</td>
            <td className="py-1.5 text-right tabular-nums">{s.count}</td>
            <td className="py-1.5 text-right tabular-nums">{total ? Math.round((s.count / total) * 100) : 0}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DeadlineList({ widget, data }: { widget: Widget; data: DashboardData }) {
  const list = deadlines(widget, data);
  if (!list.length)
    return <p className="py-6 text-center text-sm text-grey">Nothing overdue or due in the next 7 days.</p>;
  return (
    <ul className="divide-y divide-line">
      {list.slice(0, 30).map((d) => (
        <li key={d.item.id}>
          <Link
            href={`/boards/${d.boardId}?item=${d.item.id}`}
            className="flex items-center gap-3 rounded-md px-1 py-2 text-sm hover:bg-wash"
          >
            {d.overdue ? (
              <AlertTriangle size={15} className="shrink-0 text-oxblood" aria-hidden />
            ) : (
              <CalendarClock size={15} className="shrink-0 text-grey" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate">{d.item.name}</span>
            <span className="hidden shrink-0 truncate text-xs text-grey sm:block">{d.boardName}</span>
            <span className={`w-28 shrink-0 text-right text-xs ${d.overdue ? "font-medium text-oxblood" : "text-grey"}`}>
              {d.overdue ? `Overdue · ${formatDate(d.due)}` : formatDate(d.due)}
            </span>
          </Link>
        </li>
      ))}
      {list.length > 30 && <li className="pt-2 text-xs text-grey">and {list.length - 30} more</li>}
    </ul>
  );
}

export { formatNumber };
