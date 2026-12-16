import { addDays, isIsoDate, startOfWeek, todayIso } from "./dates";
import { supabase } from "./supabase";
import { DONE_RE, type Column, type Item, type StatusLabel } from "./types";

export type MyWork = {
  items: Item[];
  boards: Map<string, { name: string; workspaceName: string }>;
  /** The first Status column of each board. */
  status: Map<string, Column>;
  /** The first Date (or Timeline) column of each board. */
  date: Map<string, Column>;
};

/** Items the signed-in person is assigned to, with the columns needed to show status and due dates. */
export async function loadMyWork(): Promise<MyWork> {
  const { data: rows, error } = await supabase.rpc("my_work");
  if (error) throw new Error(error.message);
  const items = (rows ?? []) as Item[];
  const boardIds = [...new Set(items.map((i) => i.board_id))];
  const empty = { items, boards: new Map(), status: new Map(), date: new Map() };
  if (boardIds.length === 0) return empty;

  const [boards, columns] = await Promise.all([
    supabase.from("boards").select("id, name, workspaces(name)").in("id", boardIds),
    supabase
      .from("board_columns")
      .select("id, board_id, title, type, position, settings")
      .in("board_id", boardIds)
      .in("type", ["status", "date", "timeline"])
      .order("position"),
  ]);
  if (boards.error) throw new Error(boards.error.message);
  if (columns.error) throw new Error(columns.error.message);

  const result: MyWork = { ...empty };
  for (const b of boards.data ?? []) {
    const ws = b.workspaces as unknown as { name: string } | { name: string }[] | null;
    const workspaceName = Array.isArray(ws) ? (ws[0]?.name ?? "") : (ws?.name ?? "");
    result.boards.set(b.id, { name: b.name, workspaceName });
  }
  for (const c of (columns.data ?? []) as Column[]) {
    if (c.type === "status" && !result.status.has(c.board_id)) result.status.set(c.board_id, c);
    if ((c.type === "date" || c.type === "timeline") && !result.date.has(c.board_id)) result.date.set(c.board_id, c);
  }
  return result;
}

export function dueOf(work: MyWork, item: Item): string | null {
  const col = work.date.get(item.board_id);
  if (!col) return null;
  const v = item.data[col.id];
  if (col.type === "timeline") {
    const to = v && typeof v === "object" && !Array.isArray(v) ? (v as { to?: unknown }).to : null;
    return isIsoDate(to) ? to : null;
  }
  return isIsoDate(v) ? v : null;
}

export function statusOf(work: MyWork, item: Item): StatusLabel | undefined {
  const col = work.status.get(item.board_id);
  if (!col) return undefined;
  return col.settings.labels?.find((l) => l.id === item.data[col.id]);
}

export const BUCKETS = [
  { id: "overdue", title: "Overdue", tone: "oxblood" },
  { id: "today", title: "Today", tone: "ochre" },
  { id: "week", title: "This week" },
  { id: "next", title: "Next week" },
  { id: "later", title: "Later" },
  { id: "none", title: "No date" },
  { id: "done", title: "Done", tone: "sage" },
] as const;

export type BucketId = (typeof BUCKETS)[number]["id"];

/** When something is due, in the same buckets as the web's My work. */
export function bucketOf(work: MyWork, item: Item, today = todayIso()): BucketId {
  const label = statusOf(work, item);
  if (label && DONE_RE.test(label.text)) return "done";
  const due = dueOf(work, item);
  if (!due) return "none";
  const weekEnd = addDays(startOfWeek(today), 6);
  if (due < today) return "overdue";
  if (due === today) return "today";
  if (due <= weekEnd) return "week";
  if (due <= addDays(weekEnd, 7)) return "next";
  return "later";
}
