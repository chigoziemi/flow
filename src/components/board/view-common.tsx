"use client";

import { MessageCircle } from "lucide-react";
import type { Column, ColumnType, Item, Member, ViewKind } from "@/lib/types";
import { Avatar } from "../ui/avatar";
import type { BoardApi } from "./use-board";
import { asPeople } from "@/lib/values";

/** Props every non-table view gets from BoardView. */
export type ViewProps = {
  api: BoardApi;
  /** Items after search, filters and sort, in group order. */
  items: Item[];
  members: Member[];
  onOpenItem: (id: string) => void;
};

/** The column a view is built from: the saved choice if it still exists, else the first of the right type. */
export function viewColumn(api: BoardApi, view: Exclude<ViewKind, "table" | "form">, types: ColumnType[]) {
  const saved = api.board.view_settings[view]?.column;
  const candidates = api.columns.filter((c) => types.includes(c.type));
  return {
    column: candidates.find((c) => c.id === saved) ?? candidates[0],
    candidates,
    choose: (id: string) =>
      api.updateBoard({ view_settings: { ...api.board.view_settings, [view]: { column: id } } }),
  };
}

export function ColumnPicker({
  label,
  value,
  columns,
  onChange,
}: {
  label: string;
  value: string | undefined;
  columns: Column[];
  onChange: (id: string) => void;
}) {
  if (columns.length < 2) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-grey">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-md border border-line bg-paper px-2 text-sm text-ink outline-none focus:border-ink"
      >
        {columns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Shown when a board has no column the view can use. */
export function NeedsColumn({
  title,
  body,
  action,
  onAdd,
}: {
  title: string;
  body: string;
  action: string;
  onAdd: () => void;
}) {
  return (
    <div className="mx-auto mt-20 max-w-md rounded-xl border border-dashed border-line bg-paper px-8 py-10 text-center">
      <p className="font-serif text-2xl">{title}</p>
      <p className="mt-2 text-sm text-grey">{body}</p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-5 rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
      >
        {action}
      </button>
    </div>
  );
}

/** Assignees from the first People column, for cards and bars. */
export function assignees(item: Item, columns: Column[], members: Member[]) {
  const col = columns.find((c) => c.type === "person");
  const ids = col ? asPeople(item.data[col.id]) : [];
  return ids.map((id) => members.find((m) => m.id === id)).filter((m): m is Member => Boolean(m));
}

export function AvatarStack({ people, size = 22 }: { people: Member[]; size?: number }) {
  if (!people.length) return null;
  return (
    <span className="flex -space-x-1.5">
      {people.slice(0, 3).map((m) => (
        <Avatar key={m.id} member={m} size={size} />
      ))}
      {people.length > 3 && (
        <span
          className="inline-flex items-center justify-center rounded-full bg-ink text-[10px] font-medium text-paper ring-2 ring-paper"
          style={{ width: size, height: size }}
        >
          +{people.length - 3}
        </span>
      )}
    </span>
  );
}

export function UpdateCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="flex items-center gap-0.5 text-xs text-link" title={`${count} ${count === 1 ? "update" : "updates"}`}>
      <MessageCircle size={13} /> {count}
    </span>
  );
}
