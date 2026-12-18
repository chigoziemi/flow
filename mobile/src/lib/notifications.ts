import { supabase } from "./supabase";

export type NotificationKind = "mention" | "assigned" | "invited" | "automation" | "reminder" | "doc_mention" | "doc_comment";

export type FlowNotification = {
  id: string;
  kind: NotificationKind;
  message: string | null;
  created_at: string;
  read_at: string | null;
  board_id: string | null;
  item_id: string | null;
  actor: { id: string; full_name: string | null; email: string | null; avatar_color: string } | null;
  board: { name: string } | null;
  item: { name: string } | null;
  update: { body: string } | null;
  workspace: { name: string } | null;
};

/** The same fields the web app's notification bell reads. */
const SELECT =
  "id, kind, message, created_at, read_at, board_id, item_id, actor:profiles(id, full_name, email, avatar_color), board:boards(name), item:items(name), update:item_updates(body), workspace:workspaces(name)";

export async function loadNotifications(): Promise<FlowNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(SELECT)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data as unknown as FlowNotification[] | null) ?? [];
}

export async function markRead(ids: string[]) {
  if (ids.length === 0) return;
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
}

/** The bold part (who or what) and the rest of the sentence, worded as on the web. */
export function describe(n: FlowNotification): { lead: string; rest: string } {
  const item = n.item?.name ? `“${n.item.name}”` : "an item";
  if (n.kind === "automation" || n.kind === "reminder") {
    return {
      lead: n.message || (n.kind === "reminder" ? "Reminder" : "An automation ran"),
      rest: n.item?.name ? ` · “${n.item.name}”` : "",
    };
  }
  const who = n.actor?.full_name || n.actor?.email || "Someone";
  switch (n.kind) {
    case "mention":
      return { lead: who, rest: ` mentioned you on ${item}` };
    case "assigned":
      return { lead: who, rest: ` assigned you to ${item}` };
    case "doc_mention":
      return { lead: who, rest: ` mentioned you in “${n.message || "a doc"}”` };
    case "doc_comment":
      return { lead: who, rest: ` commented in a doc: “${n.message || "…"}”` };
    case "invited":
      if (n.board_id) return { lead: who, rest: ` added you to ${n.board?.name ? `the “${n.board.name}” board` : "a board"}` };
      return { lead: who, rest: ` added you to ${n.workspace?.name ? `“${n.workspace.name}”` : "a workspace"}` };
    default:
      return { lead: who, rest: "" };
  }
}

export { plain } from "./mentions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "just now", "5m", "3h", "yesterday", "4 days ago", then a date. */
export function timeAgo(iso: string, now = Date.now()) {
  const secs = Math.round((now - new Date(iso).getTime()) / 1000);
  if (secs < 45) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "yesterday" : `${days} days ago`;
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${days > 300 ? ` ${d.getFullYear()}` : ""}`;
}
