"use client";

import { ListChecks } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { colorVar } from "@/lib/colors";
import type { MyWorkData } from "@/lib/data";
import { addDays, isIsoDate, startOfWeek, todayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import type { Column, ColumnSettings, Item, ItemData } from "@/lib/types";
import { DONE_RE } from "@/lib/values";
import { asTimeline, Cell } from "./board/cells";
import { useToast } from "./ui/toast";
import { useRefreshOnReturn } from "@/lib/use-refresh-on-return";

type Bucket = { id: string; title: string; tone?: string };

const BUCKETS: Bucket[] = [
  { id: "overdue", title: "Overdue", tone: "oxblood" },
  { id: "today", title: "Today", tone: "ochre" },
  { id: "week", title: "This week" },
  { id: "next", title: "Next week" },
  { id: "later", title: "Later" },
  { id: "none", title: "No date" },
  { id: "done", title: "Done", tone: "sage" },
];

/** Everything assigned to me across boards, sorted into when it's due. */
export function MyWorkView({ initial }: { initial: MyWorkData }) {
  const [items, setItems] = useState(initial.items);
  const [columns, setColumns] = useState(initial.columns);
  useRefreshOnReturn();
  // Fresh server data (after a refresh) replaces the local copy.
  const [loaded, setLoaded] = useState(initial);
  if (loaded !== initial) {
    setLoaded(initial);
    setItems(initial.items);
    setColumns(initial.columns);
  }
  const [showDone, setShowDone] = useState(false);
  const toast = useToast();

  const boards = useMemo(() => new Map(initial.boards.map((b) => [b.id, b])), [initial.boards]);
  const groups = useMemo(() => new Map(initial.groups.map((g) => [g.id, g])), [initial.groups]);
  // The first Status column and the first Date (or Timeline) column of each board.
  const firstOf = useMemo(() => {
    const status = new Map<string, Column>();
    const date = new Map<string, Column>();
    for (const c of columns) {
      if (c.type === "status" && !status.has(c.board_id)) status.set(c.board_id, c);
      if ((c.type === "date" || c.type === "timeline") && !date.has(c.board_id)) date.set(c.board_id, c);
    }
    return { status, date };
  }, [columns]);

  const today = todayIso();
  const weekEnd = addDays(startOfWeek(today), 6);
  const nextWeekEnd = addDays(weekEnd, 7);

  const dueOf = (it: Item) => {
    const col = firstOf.date.get(it.board_id);
    if (!col) return null;
    const v = it.data[col.id];
    if (col.type === "timeline") return asTimeline(v)?.to ?? null;
    return isIsoDate(v) ? v : null;
  };
  const isDone = (it: Item) => {
    const col = firstOf.status.get(it.board_id);
    const label = col?.settings.labels?.find((l) => l.id === it.data[col.id]);
    return Boolean(label && DONE_RE.test(label.text));
  };
  const bucketOf = (it: Item) => {
    if (isDone(it)) return "done";
    const due = dueOf(it);
    if (!due) return "none";
    if (due < today) return "overdue";
    if (due === today) return "today";
    if (due <= weekEnd) return "week";
    if (due <= nextWeekEnd) return "next";
    return "later";
  };

  const sorted = [...items].sort((a, b) => (dueOf(a) ?? "9999").localeCompare(dueOf(b) ?? "9999") || a.name.localeCompare(b.name));
  const byBucket = new Map<string, Item[]>();
  for (const it of sorted) {
    const k = bucketOf(it);
    byBucket.set(k, [...(byBucket.get(k) ?? []), it]);
  }
  const doneCount = byBucket.get("done")?.length ?? 0;
  const openCount = items.length - doneCount;

  async function setValue(it: Item, column: Column, value: ItemData[string]) {
    const before = it.data;
    const data = { ...it.data };
    if (value === null) delete data[column.id];
    else data[column.id] = value;
    setItems((list) => list.map((x) => (x.id === it.id ? { ...x, data } : x)));
    const { error } = await createClient().rpc("set_item_value", {
      p_item_id: it.id,
      p_column_id: column.id,
      p_value: value,
    });
    if (error) {
      setItems((list) => list.map((x) => (x.id === it.id ? { ...x, data: before } : x)));
      toast(`Couldn't save: ${error.message}`);
    }
  }

  async function updateSettings(column: Column, settings: ColumnSettings) {
    setColumns((list) => list.map((c) => (c.id === column.id ? { ...c, settings } : c)));
    const { error } = await createClient().from("board_columns").update({ settings }).eq("id", column.id);
    if (error) {
      setColumns((list) => list.map((c) => (c.id === column.id ? column : c)));
      toast(`Couldn't save: ${error.message}`);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl">My work</h1>
          <p className="mt-1 text-grey">
            {items.length === 0
              ? "Everything you're assigned to, across every board."
              : `${openCount} open ${openCount === 1 ? "item" : "items"} assigned to you, across every board.`}
          </p>
        </div>
        {doneCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-black" />
            Show done ({doneCount})
          </label>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <ListChecks size={28} className="mx-auto text-soft" />
          <p className="mt-3 font-serif text-xl">Nothing assigned to you yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-grey">
            When someone puts you in a People column on any board, the item shows up here, sorted by when it&apos;s due.
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {BUCKETS.filter((b) => (b.id !== "done" || showDone) && byBucket.get(b.id)?.length).map((b) => {
            const list = byBucket.get(b.id)!;
            return (
              <section key={b.id} aria-labelledby={`bucket-${b.id}`}>
                <h2 id={`bucket-${b.id}`} className="mb-2 flex items-baseline gap-2">
                  <span className="font-medium" style={b.tone ? { color: colorVar(b.tone) } : undefined}>
                    {b.title}
                  </span>
                  <span className="text-sm text-grey">{list.length}</span>
                </h2>
                <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-paper">
                  {list.map((it) => {
                    const board = boards.get(it.board_id);
                    const group = groups.get(it.group_id);
                    const status = firstOf.status.get(it.board_id);
                    const date = firstOf.date.get(it.board_id);
                    return (
                      <li key={it.id} className="flex flex-wrap items-stretch sm:flex-nowrap">
                        <div className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5" style={{ boxShadow: `inset 3px 0 0 ${colorVar(group?.color)}` }}>
                          <div className="min-w-0">
                            <Link
                              href={`/boards/${it.board_id}?item=${it.id}`}
                              className="block truncate font-medium hover:underline hover:underline-offset-2"
                            >
                              {it.name}
                            </Link>
                            <p className="truncate text-xs text-grey">
                              {board?.name}
                              {group && ` · ${group.title}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex w-full border-t border-line sm:w-auto sm:border-t-0">
                          <div className="h-11 w-1/2 border-line sm:w-40 sm:border-l">
                            {status && (
                              <Cell
                                column={status}
                                value={it.data[status.id] ?? null}
                                members={[]}
                                onChange={(v) => void setValue(it, status, v)}
                                onUpdateSettings={(s) => void updateSettings(status, s)}
                              />
                            )}
                          </div>
                          <div className="h-11 w-1/2 border-l border-line sm:w-40">
                            {date && (
                              <Cell
                                column={date}
                                value={it.data[date.id] ?? null}
                                members={[]}
                                onChange={(v) => void setValue(it, date, v)}
                                onUpdateSettings={(s) => void updateSettings(date, s)}
                              />
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {!showDone && openCount === 0 && (
            <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-grey">
              All done. Nice work.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
